package com.collab.ws;

import com.collab.document.Access;
import com.collab.live.LiveDocuments;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

/**
 * Step 9: kai servers par scaling.
 *
 * <p>Idea: OT ke liye har document ka ek hi "owner" server hona chahiye, jo revision order tay
 * kare. Owner wahi hota hai jiske paas Redis mein us document ki lease ho.
 *
 * <ul>
 *   <li>Document par pehla user jis server par aaye, wo lease le kar owner ban jata hai (normal
 *       Step 5-8 wala raasta, kuch nahi badla).
 *   <li>Baad mein koi doosre server par aaye to wo "follower" hai: uska socket us server par rehta
 *       hai, lekin har message Redis se owner ko jata hai, aur owner ka jawab Redis se wapas. Owner
 *       ke liye wo ek {@link RemoteWebSocketSession} hai, to OT, presence, roles, rate limit sab
 *       owner ke purane code se hi chalte hain.
 *   <li>Owner mar jaye to lease expire hoti hai, followers apne users ko band karte hain (1012),
 *       browser auto-reconnect karke naya owner chunta hai, aur document DB se load hota hai.
 * </ul>
 *
 * <p>Redis pub/sub "ek baar bhejo, bhool jao" hai. Isliye har server-jodi ke raste par seq number
 * hai; gap dikhe to us raste ke sab sessions band ho kar dobara join karte hain (koi chupchap
 * diverge nahi hota).
 */
@Component
@ConditionalOnProperty(name = "collab.cluster.enabled", havingValue = "true")
public class ClusterCoordinator {

  private static final Logger log = LoggerFactory.getLogger(ClusterCoordinator.class);

  private static final int SEND_TIME_LIMIT_MS = 10_000;
  private static final int BUFFER_SIZE_LIMIT_BYTES = 512 * 1024;

  /** 1012: server restart/owner badla. Browser auto-reconnect karta hai. */
  static final int CLOSE_RESTART = 1012;

  /** 1013: abhi nahi, thodi der baad try karo. */
  static final int CLOSE_RETRY = 1013;

  /** Owner banne ke itni der tak khali document par bhi lease rakhte hain (join beech mein ho). */
  private static final long IDLE_GRACE_MS = 10_000;

  private final ClusterBus bus;
  private final LeaseStore leases;
  private final DocumentWebSocketHandler handler;
  private final LiveDocuments liveDocuments;
  private final String nodeId;
  private final Duration leaseTtl;
  private final long tickMs;

  private final Object ownerLock = new Object();
  private final Set<UUID> owned = ConcurrentHashMap.newKeySet();
  private final ConcurrentMap<UUID, Long> lastClaimed = new ConcurrentHashMap<>();

  /** Owner side: doosre servers ke users (key: "node:sessionId"). */
  private final ConcurrentMap<String, RemoteWebSocketSession> remotes = new ConcurrentHashMap<>();

  /** Follower side: yahan ke asli sockets jo kisi aur owner se jude hain (key: socket id). */
  private final ConcurrentMap<String, Follower> followers = new ConcurrentHashMap<>();

  private final ConcurrentMap<String, Counter> outCounters = new ConcurrentHashMap<>();
  private final ConcurrentMap<String, Long> lastSeqFrom = new ConcurrentHashMap<>();

  private ScheduledExecutorService scheduler;

  private record Follower(WebSocketSession session, UUID documentId, String ownerNode) {}

  private static final class Counter {
    long next = 1;
  }

  public ClusterCoordinator(
      ClusterBus bus,
      LeaseStore leases,
      DocumentWebSocketHandler handler,
      LiveDocuments liveDocuments,
      @Value("${collab.cluster.node-id:}") String configuredNodeId,
      @Value("${collab.cluster.lease-ttl:15s}") Duration leaseTtl,
      @Value("${collab.cluster.tick:5s}") Duration tick) {
    this.bus = bus;
    this.leases = leases;
    this.handler = handler;
    this.liveDocuments = liveDocuments;
    this.nodeId =
        configuredNodeId == null || configuredNodeId.isBlank()
            ? UUID.randomUUID().toString()
            : configuredNodeId;
    this.leaseTtl = leaseTtl;
    this.tickMs = tick.toMillis();
  }

  public String nodeId() {
    return nodeId;
  }

  @PostConstruct
  void start() {
    bus.start(nodeId, this::onNodeMessage, this::onAdminMessage);
    leases.heartbeat(nodeId, leaseTtl);
    handler.attachCluster(this);
    liveDocuments.setRestoreForwarder(this::forwardRestore);
    scheduler =
        Executors.newSingleThreadScheduledExecutor(
            r -> {
              Thread t = new Thread(r, "cluster-tick");
              t.setDaemon(true);
              return t;
            });
    scheduler.scheduleWithFixedDelay(this::tick, tickMs, tickMs, TimeUnit.MILLISECONDS);
    log.info("[cluster] node {} chalu (lease {}s)", nodeId, leaseTtl.toSeconds());
  }

  @PreDestroy
  void stop() {
    if (scheduler != null) {
      scheduler.shutdownNow();
    }
    // Lease chhodne se PEHLE save, warna naya owner purana DB text load kar lega
    try {
      liveDocuments.snapshotAll();
    } catch (RuntimeException e) {
      log.error("[cluster] shutdown save fail: {}", e.getMessage());
    }
    for (RemoteWebSocketSession r : List.copyOf(remotes.values())) {
      try {
        r.close(new CloseStatus(CLOSE_RESTART, "server band ho raha hai"));
      } catch (Exception e) {
        log.debug("[cluster] remote close fail: {}", e.getMessage());
      }
    }
    for (UUID doc : List.copyOf(owned)) {
      try {
        leases.release(doc, nodeId);
      } catch (RuntimeException e) {
        log.debug("[cluster] lease release fail {}: {}", doc, e.getMessage());
      }
    }
    owned.clear();
    handler.attachCluster(null);
    bus.stop();
  }

  // ---------- ownership ----------

  /** Is document ka owner main hoon (ya ban gaya)? False = koi aur owner hai. */
  boolean claim(UUID documentId) {
    synchronized (ownerLock) {
      if (!owned.contains(documentId)) {
        if (!leases.tryAcquire(documentId, nodeId, leaseTtl)) {
          return false;
        }
        owned.add(documentId);
      }
      lastClaimed.put(documentId, System.currentTimeMillis());
      return true;
    }
  }

  boolean owns(UUID documentId) {
    return owned.contains(documentId);
  }

  // ---------- follower side: asli socket yahan, owner kahin aur ----------

  /**
   * Naya asli socket aaya. True = ye document kisi aur server ka hai, hum sambhal rahe hain
   * (handler ko kuch nahi karna). False = owner main hoon, handler normal tareeke se join karaye.
   */
  boolean routeConnect(WebSocketSession session) {
    Map<String, Object> attrs = session.getAttributes();
    WsUser user = (WsUser) attrs.get(WsAttributes.USER);
    UUID documentId = (UUID) attrs.get(WsAttributes.DOCUMENT_ID);
    Access access = (Access) attrs.get(WsAttributes.ACCESS);
    if (user == null || documentId == null || access == null) {
      return false; // handler apne aap POLICY_VIOLATION se band kar dega
    }
    try {
      if (claim(documentId)) {
        return false;
      }
      String owner = leases.owner(documentId).orElse(null);
      if (owner == null || owner.equals(nodeId)) {
        // Lease abhi abhi khuli ya meri purani hai: ek baar aur try
        if (claim(documentId)) {
          return false;
        }
        closeQuietly(session, new CloseStatus(CLOSE_RETRY, "thodi der baad try karo"));
        return true;
      }
      if (!leases.nodeAlive(owner)) {
        closeQuietly(session, new CloseStatus(CLOSE_RETRY, "owner server abhi nahi mil raha"));
        return true;
      }
      WebSocketSession wrapped =
          new ConcurrentWebSocketSessionDecorator(
              session, SEND_TIME_LIMIT_MS, BUFFER_SIZE_LIMIT_BYTES);
      // Pehle table mein, phir bhejo: owner ka jawab turant aa sakta hai
      followers.put(session.getId(), new Follower(wrapped, documentId, owner));
      sendTo(owner, ClusterMessage.connect(session.getId(), documentId, user, access));
      log.info("[cluster] {} doc {} par follower, owner {}", user.displayName(), documentId, owner);
      return true;
    } catch (RuntimeException e) {
      log.warn("[cluster] connect route nahi hua doc {}: {}", documentId, e.getMessage());
      followers.remove(session.getId());
      closeQuietly(session, new CloseStatus(CLOSE_RETRY, "cluster abhi available nahi"));
      return true;
    }
  }

  /** Follower ka message owner ko bhejo. False = ye socket follower nahi hai, handler sambhale. */
  boolean routeMessage(WebSocketSession session, WebSocketMessage<?> message) {
    Follower f = followers.get(session.getId());
    if (f == null) {
      return false;
    }
    if (message instanceof TextMessage text) {
      try {
        sendTo(f.ownerNode(), ClusterMessage.message(session.getId(), text.getPayload()));
      } catch (RuntimeException e) {
        log.warn("[cluster] message owner tak nahi gaya: {}", e.getMessage());
        closeFollower(f, CLOSE_RETRY, "owner tak nahi pahunch pa raha");
      }
    }
    return true;
  }

  /** Follower ka socket band hua: owner ko batao. False = follower nahi tha. */
  boolean routeClosed(WebSocketSession session) {
    Follower f = followers.remove(session.getId());
    if (f == null) {
      return false;
    }
    try {
      sendTo(f.ownerNode(), ClusterMessage.disconnect(session.getId()));
    } catch (RuntimeException e) {
      log.warn("[cluster] disconnect owner ko nahi bataya: {}", e.getMessage());
    }
    return true;
  }

  private void closeFollower(Follower f, int code, String reason) {
    try {
      f.session().close(new CloseStatus(code, reason));
    } catch (Exception e) {
      log.debug("[cluster] follower close fail: {}", e.getMessage());
    }
  }

  private static void closeQuietly(WebSocketSession session, CloseStatus status) {
    try {
      session.close(status);
    } catch (Exception e) {
      log.debug("[cluster] close fail: {}", e.getMessage());
    }
  }

  // ---------- owner side: remote sessions ----------

  /** RemoteWebSocketSession se: follower ke user ko {@code payload} bhejo. */
  void sendToSessions(String node, List<String> sessionIds, String payload) {
    try {
      sendTo(node, ClusterMessage.send(sessionIds, payload));
    } catch (RuntimeException e) {
      // Message kho gaya: follower ko seq gap dikhega aur wo apne users ko dobara join karayega
      log.warn("[cluster] node {} ko send fail: {}", node, e.getMessage());
    }
  }

  /** Owner ne remote user ko band kiya (access hata, rate limit...). Follower ka socket band. */
  void closeRemote(RemoteWebSocketSession remote, CloseStatus status) {
    remotes.remove(remote.getId());
    try {
      sendTo(
          remote.originNode(),
          ClusterMessage.close(
              List.of(remote.originSessionId()), status.getCode(), status.getReason()));
    } catch (RuntimeException e) {
      log.warn("[cluster] close node ko nahi gaya: {}", e.getMessage());
    }
  }

  private void dropRemotesFrom(String node, int code, String reason) {
    for (RemoteWebSocketSession r : List.copyOf(remotes.values())) {
      if (!r.originNode().equals(node)) {
        continue;
      }
      CloseStatus status = new CloseStatus(code, reason);
      try {
        r.close(status);
        handler.afterConnectionClosed(r, status);
      } catch (Exception e) {
        log.debug("[cluster] remote drop fail: {}", e.getMessage());
      }
    }
  }

  // ---------- incoming messages (ek hi thread par, order mein) ----------

  void onNodeMessage(ClusterMessage m) {
    if (m.from() != null && m.seq() != null) {
      Long prev = lastSeqFrom.put(m.from(), m.seq());
      if (prev != null && m.seq() != prev + 1) {
        log.warn(
            "[cluster] node {} se message kho gaye (seq {} ke baad {}), sessions dobara sync",
            m.from(),
            prev,
            m.seq());
        onGap(m.from());
        return;
      }
    }
    try {
      switch (m.type()) {
        case CONNECT -> ownerConnect(m);
        case MESSAGE -> ownerMessage(m);
        case DISCONNECT -> ownerDisconnect(m);
        case SEND -> followerSend(m);
        case CLOSE -> followerClose(m);
        case RESTORE -> liveDocuments.restore(m.documentId(), m.userId(), m.payload());
        default -> log.debug("[cluster] node message ignore: {}", m.type());
      }
    } catch (RuntimeException e) {
      log.error("[cluster] {} sambhalne mein error: {}", m.type(), e.getMessage(), e);
    }
  }

  void onAdminMessage(ClusterMessage m) {
    try {
      switch (m.type()) {
        case ACCESS ->
            handler.accessChanged(
                m.documentId(), m.userId(), m.access() == null ? null : Access.valueOf(m.access()));
        case DELETED -> handler.documentDeleted(m.documentId());
        case RENAMED -> handler.documentRenamed(m.documentId(), m.payload());
        default -> log.debug("[cluster] admin message ignore: {}", m.type());
      }
    } catch (RuntimeException e) {
      log.error("[cluster] admin {} lagu nahi hua: {}", m.type(), e.getMessage());
    }
  }

  private void onGap(String fromNode) {
    for (Follower f : List.copyOf(followers.values())) {
      if (f.ownerNode().equals(fromNode)) {
        closeFollower(f, CLOSE_RESTART, "sync toota, dobara connect karo");
      }
    }
    dropRemotesFrom(fromNode, CLOSE_RESTART, "sync toota, dobara connect karo");
  }

  private void ownerConnect(ClusterMessage m) {
    UUID documentId = m.documentId();
    if (documentId == null || m.userId() == null || m.session() == null || m.access() == null) {
      return;
    }
    if (!owned.contains(documentId)) {
      sendTo(
          m.from(),
          ClusterMessage.close(List.of(m.session()), CLOSE_RETRY, "owner badal gaya, dobara try"));
      return;
    }
    Access access;
    try {
      access = Access.valueOf(m.access());
    } catch (IllegalArgumentException e) {
      return;
    }
    Map<String, Object> attrs = new ConcurrentHashMap<>();
    attrs.put(
        WsAttributes.USER,
        new WsUser(
            m.userId(),
            m.displayName(),
            m.tokenExpiresAtMillis() == null
                ? null
                : Instant.ofEpochMilli(m.tokenExpiresAtMillis())));
    attrs.put(WsAttributes.DOCUMENT_ID, documentId);
    attrs.put(WsAttributes.ACCESS, access);
    RemoteWebSocketSession remote = new RemoteWebSocketSession(this, m.from(), m.session(), attrs);
    remotes.put(remote.getId(), remote);
    lastClaimed.put(documentId, System.currentTimeMillis());
    try {
      handler.afterConnectionEstablished(remote);
    } catch (Exception e) {
      log.warn("[cluster] remote join fail doc {}: {}", documentId, e.getMessage());
      try {
        remote.close(CloseStatus.SERVER_ERROR);
      } catch (Exception ignored) {
        // pehle se band
      }
    }
  }

  private void ownerMessage(ClusterMessage m) {
    RemoteWebSocketSession remote = remotes.get(m.from() + ":" + m.session());
    if (remote == null) {
      sendTo(
          m.from(),
          ClusterMessage.close(List.of(m.session()), CLOSE_RETRY, "session owner par nahi mila"));
      return;
    }
    try {
      handler.handleMessage(remote, new TextMessage(m.payload()));
    } catch (Exception e) {
      log.warn("[cluster] remote message fail: {}", e.getMessage());
    }
  }

  private void ownerDisconnect(ClusterMessage m) {
    RemoteWebSocketSession remote = remotes.remove(m.from() + ":" + m.session());
    if (remote == null) {
      return;
    }
    remote.markClosed();
    handler.afterConnectionClosed(remote, CloseStatus.GOING_AWAY);
  }

  private void followerSend(ClusterMessage m) {
    if (m.sessions() == null || m.payload() == null) {
      return;
    }
    for (String sessionId : m.sessions()) {
      Follower f = followers.get(sessionId);
      if (f == null) {
        continue;
      }
      try {
        f.session().sendMessage(new TextMessage(m.payload()));
      } catch (Exception e) {
        log.warn("[cluster] follower send fail {}: {}", sessionId, e.getMessage());
      }
    }
  }

  private void followerClose(ClusterMessage m) {
    if (m.sessions() == null) {
      return;
    }
    int code = m.code() == null ? CLOSE_RESTART : m.code();
    for (String sessionId : m.sessions()) {
      Follower f = followers.get(sessionId);
      if (f != null) {
        closeFollower(f, code, m.reason());
      }
    }
  }

  // ---------- REST se aane wale events (kisi bhi server par aa sakte hain) ----------

  public void publishAccessChange(UUID documentId, UUID userId, Access newAccess) {
    bus.broadcastAdmin(ClusterMessage.accessChanged(documentId, userId, newAccess));
  }

  public void publishDocumentDeleted(UUID documentId) {
    bus.broadcastAdmin(ClusterMessage.documentDeleted(documentId));
  }

  public void publishDocumentRenamed(UUID documentId, String title) {
    bus.broadcastAdmin(ClusterMessage.documentRenamed(documentId, title));
  }

  /** Restore ka document kisi aur server par khula hai to wahan bhej do. True = bhej diya. */
  boolean forwardRestore(UUID documentId, UUID byUserId, String content) {
    try {
      if (owned.contains(documentId)) {
        return false;
      }
      Optional<String> owner = leases.owner(documentId);
      if (owner.isEmpty() || owner.get().equals(nodeId)) {
        return false;
      }
      sendTo(owner.get(), ClusterMessage.restore(documentId, byUserId, content));
      return true;
    } catch (RuntimeException e) {
      log.warn("[cluster] restore forward nahi hua: {}", e.getMessage());
      return false;
    }
  }

  // ---------- periodic kaam ----------

  /** Har tick: zinda hone ka nishan, lease renew, khali documents ki lease chhodo, mare servers. */
  void tick() {
    try {
      leases.heartbeat(nodeId, leaseTtl);
    } catch (RuntimeException e) {
      log.warn("[cluster] heartbeat fail: {}", e.getMessage());
    }

    long now = System.currentTimeMillis();
    for (UUID doc : List.copyOf(owned)) {
      try {
        Long claimed = lastClaimed.get(doc);
        boolean idle =
            liveDocuments.get(doc) == null && (claimed == null || now - claimed > IDLE_GRACE_MS);
        if (idle) {
          synchronized (ownerLock) {
            if (liveDocuments.get(doc) == null && owned.remove(doc)) {
              lastClaimed.remove(doc);
              leases.release(doc, nodeId);
            }
          }
          continue;
        }
        if (!leases.renew(doc, nodeId, leaseTtl)) {
          stepDown(doc);
        }
      } catch (RuntimeException e) {
        log.warn("[cluster] lease tick fail doc {}: {}", doc, e.getMessage());
      }
    }

    Set<String> remoteNodes =
        remotes.values().stream()
            .map(RemoteWebSocketSession::originNode)
            .collect(Collectors.toSet());
    for (String node : remoteNodes) {
      try {
        if (!leases.nodeAlive(node)) {
          log.warn("[cluster] node {} mar gaya, uske users hataye", node);
          dropRemotesFrom(node, CLOSE_RESTART, "server band ho gaya");
        }
      } catch (RuntimeException e) {
        log.warn("[cluster] node check fail {}: {}", node, e.getMessage());
      }
    }

    for (Follower f : List.copyOf(followers.values())) {
      try {
        Optional<String> owner = leases.owner(f.documentId());
        if (owner.isEmpty() || !owner.get().equals(f.ownerNode())) {
          closeFollower(f, CLOSE_RESTART, "document ka owner badal gaya, dobara connect karo");
        }
      } catch (RuntimeException e) {
        log.warn("[cluster] owner check fail doc {}: {}", f.documentId(), e.getMessage());
      }
    }
  }

  /**
   * Lease kisi aur ke paas chali gayi (jaise lamba pause ya Redis dikkat). Naya owner DB se load
   * karega, to meri memory ka text bina save kiye hata dete hain, warna purana text uske upar likh
   * dega.
   */
  private void stepDown(UUID documentId) {
    synchronized (ownerLock) {
      owned.remove(documentId);
      lastClaimed.remove(documentId);
    }
    log.warn("[cluster] doc {} ki lease chali gayi, owner nahi raha", documentId);
    handler.evictDocument(documentId, new CloseStatus(CLOSE_RESTART, "owner badal gaya"));
  }

  private void sendTo(String node, ClusterMessage message) {
    Counter counter = outCounters.computeIfAbsent(node, k -> new Counter());
    // seq lagana aur publish ek saath, taaki seq ka order hi publish ka order ho
    synchronized (counter) {
      bus.sendToNode(node, message.withSender(nodeId, counter.next++));
    }
  }
}
