package com.collab.ws;

import com.collab.document.Access;
import com.collab.live.LiveDocument;
import com.collab.live.LiveDocuments;
import com.collab.ot.InvalidOpException;
import com.collab.ot.Op;
import com.collab.ot.OtDocument;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/**
 * Asli kaam yahan: connect, message, disconnect.
 *
 * <p>Client -> Server: {"type":"op","data":{"baseRevision":N,"ops":[...]}} | {"type":"ping"} |
 * {"type":"cursor","data":{"anchor":N,"head":N}} | {"type":"mouse","data":{"x":0..1,"y":0..1}} |
 * {"type":"typing","data":{"typing":true|false}}
 *
 * <p>Server -> Client: joined, presence_join, presence_leave, presence_update, access_changed, op,
 * ack, cursor, mouse, typing, title_changed, saved, pong, error
 *
 * <p>Step 5: edits OT se merge hote hain. Step 6: document ki state {@link LiveDocuments} sambhalta
 * hai (pehla user aaye to DB se load, edits ke baad debounced save, aakhri user jaye to flush).
 *
 * <p>Step 7 (security): access hatne par connection band, role badalne par live update, token
 * expire hone par band, aur har connection par message rate limit.
 *
 * <p>Step 9 (scaling): kai servers hon to document ka ek hi server (owner) ye poora code chalata
 * hai. Doosre servers ke users yahan {@link RemoteWebSocketSession} bankar aate hain, to is class
 * ko pata hi nahi chalta ki koi user kahin aur se juda hai. Cluster band ho to {@code cluster} null
 * rehta hai aur kuch nahi badalta.
 */
@Component
public class DocumentWebSocketHandler extends TextWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(DocumentWebSocketHandler.class);

  // Slow client ki wajah se server na atke: 10s send timeout, 512KB buffer limit
  private static final int SEND_TIME_LIMIT_MS = 10_000;
  private static final int BUFFER_SIZE_LIMIT_BYTES = 512 * 1024;

  // Step 7: close codes (4000-4999 apni application ke liye hote hain). Client inhe dekhkar
  // samajhta hai ki dobara connect karna hai ya nahi.
  /** Token expire: naya token lekar dobara connect kar sakte ho. */
  public static final CloseStatus TOKEN_EXPIRED = new CloseStatus(4401, "token expire ho gaya");

  /** Access hata diya gaya: dobara connect karne par bhi nahi chalega. */
  public static final CloseStatus ACCESS_REVOKED = new CloseStatus(4403, "access hata diya gaya");

  /** Document delete ho gaya. */
  public static final CloseStatus DOCUMENT_DELETED =
      new CloseStatus(4404, "document delete ho gaya");

  /** Bahut zyada messages bheje. */
  public static final CloseStatus RATE_LIMITED = new CloseStatus(4429, "bahut zyada messages");

  private final DocumentRoomRegistry rooms;
  private final ObjectMapper mapper;
  private final ConcurrentMap<String, Peer> peersBySessionId = new ConcurrentHashMap<>();
  private final LiveDocuments liveDocuments;
  private final WsLimits limits;

  /** Step 9: cluster mode mein coordinator khud ko yahan jod deta hai. */
  private volatile ClusterCoordinator cluster;

  public DocumentWebSocketHandler(
      DocumentRoomRegistry rooms,
      ObjectMapper mapper,
      LiveDocuments liveDocuments,
      WsLimits limits) {
    this.rooms = rooms;
    this.mapper = mapper;
    this.liveDocuments = liveDocuments;
    this.limits = limits;
  }

  void attachCluster(ClusterCoordinator coordinator) {
    this.cluster = coordinator;
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession session) throws Exception {
    ClusterCoordinator cl = cluster;
    if (cl != null && !(session instanceof RemoteWebSocketSession) && cl.routeConnect(session)) {
      return; // document kisi aur server ka hai, coordinator sambhal raha hai
    }
    Map<String, Object> attrs = session.getAttributes();
    WsUser user = (WsUser) attrs.get(WsAttributes.USER);
    UUID documentId = (UUID) attrs.get(WsAttributes.DOCUMENT_ID);
    Access access = (Access) attrs.get(WsAttributes.ACCESS);

    if (user == null || documentId == null || access == null) {
      session.close(CloseStatus.POLICY_VIOLATION);
      return;
    }

    // Ek session par ek saath do threads send na karein, isliye decorator
    WebSocketSession safeSession =
        new ConcurrentWebSocketSessionDecorator(
            session, SEND_TIME_LIMIT_MS, BUFFER_SIZE_LIMIT_BYTES);
    Peer me = new Peer(safeSession, user, documentId, access, limits.newLimiter());

    LiveDocument live;
    try {
      live = liveDocuments.acquire(documentId); // pehla user ho to DB se load
    } catch (RuntimeException e) {
      log.warn("[ws] doc {} load nahi hua: {}", documentId, e.getMessage());
      session.close(CloseStatus.SERVER_ERROR);
      return;
    }
    OtDocument doc = live.ot();
    try {
      // Snapshot lene aur room join karne ke beech koi edit na ghus jaye, warna naya user ek edit
      // miss kar dega. Isliye doc par lock (submit bhi isi lock par chalta hai).
      synchronized (doc) {
        OtDocument.Snapshot snap = doc.snapshot();
        List<PeerInfo> alreadyHere = rooms.peers(documentId).stream().map(Peer::info).toList();
        rooms.join(me);
        peersBySessionId.put(session.getId(), me);
        send(
            me,
            Envelope.of(
                "joined",
                Map.<String, Object>of(
                    "you", me.info(),
                    "peers", alreadyHere,
                    "text", snap.text(),
                    "revision", snap.revision(),
                    "epoch", live.epoch())));
      }
    } catch (RuntimeException e) {
      rooms.leave(me);
      peersBySessionId.remove(session.getId());
      liveDocuments.release(documentId); // acquire ki ginti wapas
      throw e;
    }
    broadcast(documentId, me, Envelope.of("presence_join", me.info()));
    log.info("[ws] {} joined doc {} as {}", user.displayName(), documentId, access);
  }

  @Override
  protected void handleTextMessage(WebSocketSession session, TextMessage message) {
    ClusterCoordinator cl = cluster;
    if (cl != null
        && !(session instanceof RemoteWebSocketSession)
        && cl.routeMessage(session, message)) {
      return; // owner ko bhej diya
    }
    Peer me = peersBySessionId.get(session.getId());
    if (me == null) {
      return;
    }

    // Rate limit sabse pehle, JSON parse se bhi pehle: flood par kaam sabse kam ho
    if (!me.limiter().tryAcquire()) {
      onRateLimited(me);
      return;
    }
    me.clearViolations();

    // Token expire ho chuka to sweeper ka intezaar mat karo, abhi band karo
    if (me.tokenExpired(Instant.now())) {
      closePeer(me, TOKEN_EXPIRED);
      return;
    }

    JsonNode root;
    try {
      root = mapper.readTree(message.getPayload());
    } catch (JsonProcessingException e) {
      sendError(me, "BAD_JSON", "Message valid JSON nahi hai");
      return;
    }

    String type = root.path("type").asText("");
    switch (type) {
      case "ping" -> send(me, Envelope.of("pong", null));
      case "op" -> handleOp(me, root.get("data"));
      case "cursor" -> handleCursor(me, root.get("data"));
      case "mouse" -> handleMouse(me, root.get("data"));
      case "typing" -> handleTyping(me, root.get("data"));
      default -> sendError(me, "UNKNOWN_TYPE", "Ye message type supported nahi hai: " + type);
    }
  }

  private void handleOp(Peer me, JsonNode data) {
    if (!me.access().canEdit()) {
      sendError(me, "FORBIDDEN", "VIEWER edit nahi kar sakta");
      return;
    }
    if (data == null || data.isNull()) {
      sendError(me, "BAD_MESSAGE", "op ke saath data chahiye");
      return;
    }
    JsonNode baseNode = data.get("baseRevision");
    if (baseNode == null || !baseNode.isInt()) {
      sendError(me, "BAD_MESSAGE", "data mein int baseRevision chahiye");
      return;
    }

    LiveDocument live = liveDocuments.get(me.documentId());
    if (live == null) {
      sendError(me, "INTERNAL", "Document abhi load nahi hai, dobara connect karo");
      return;
    }
    // Lock ke andar apply + ack + broadcast: sab ko edits wahi order mein milenge jis order mein
    // server ne unhe revision diye.
    synchronized (live.ot()) {
      OtDocument.Applied applied;
      try {
        List<Op> ops = OpCodec.parse(data.get("ops"));
        applied = live.ot().submit(baseNode.asInt(), ops);
      } catch (InvalidOpException e) {
        sendError(me, "BAD_OP", e.getMessage());
        return;
      }
      send(me, Envelope.of("ack", Map.of("revision", applied.revision())));
      broadcast(
          me.documentId(),
          me,
          Envelope.of(
              "op",
              new OpMessage(
                  me.user().id(), applied.revision(), OpCodec.toJson(mapper, applied.ops()))));
    }
    // Lock ke bahar: DB save schedule karo (debounced)
    liveDocuments.edited(live);
  }

  /**
   * Live cursor: validate karo aur baaki sab ko bhej do. OT ya DB se koi lena-dena nahi, aur VIEWER
   * bhi bhej sakta hai.
   */
  private void handleCursor(Peer me, JsonNode data) {
    if (data == null || !data.path("anchor").isInt() || !data.path("head").isInt()) {
      sendError(me, "BAD_MESSAGE", "cursor ko int anchor aur int head chahiye");
      return;
    }
    int anchor = data.get("anchor").asInt();
    int head = data.get("head").asInt();
    if (anchor < 0 || head < 0) {
      sendError(me, "BAD_MESSAGE", "cursor ki position negative nahi ho sakti");
      return;
    }
    broadcast(
        me.documentId(),
        me,
        Envelope.of(
            "cursor",
            Map.<String, Object>of("from", me.user().id(), "anchor", anchor, "head", head)));
  }

  /**
   * Live mouse pointer: x/y 0 se 1 ke beech (editor ke size ka fraction). OT ya DB se koi lena-dena
   * nahi, VIEWER bhi bhej sakta hai. Galat message chupchap drop hota hai (error ka flood na ho).
   */
  private void handleMouse(Peer me, JsonNode data) {
    if (data == null || !data.path("x").isNumber() || !data.path("y").isNumber()) {
      return;
    }
    double x = data.get("x").asDouble();
    double y = data.get("y").asDouble();
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) {
      return;
    }
    broadcast(
        me.documentId(),
        me,
        Envelope.of("mouse", Map.<String, Object>of("from", me.user().id(), "x", x, "y", y)));
  }

  /**
   * "X is typing": sirf wo bhej sakta hai jo edit kar sakta hai (VIEWER ka typing indicator jhootha
   * hota). Na OT, na DB. Galat message chupchap drop hota hai. Client {@code false} bhulaye to
   * receiver ka timeout use hata deta hai.
   */
  private void handleTyping(Peer me, JsonNode data) {
    if (!me.access().canEdit() || data == null || !data.path("typing").isBoolean()) {
      return;
    }
    broadcast(
        me.documentId(),
        me,
        Envelope.of(
            "typing",
            Map.<String, Object>of(
                "from", me.user().id(), "typing", data.get("typing").asBoolean())));
  }

  @Override
  public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
    ClusterCoordinator cl = cluster;
    if (cl != null && !(session instanceof RemoteWebSocketSession) && cl.routeClosed(session)) {
      return; // owner ko bata diya
    }
    Peer me = peersBySessionId.get(session.getId());
    if (me != null) {
      cleanup(me, status.toString());
    }
  }

  // ---------- Step 7: security ----------

  /**
   * Kisi user ka access badla ya hata (REST se share/unshare hua). {@code newAccess == null} ka
   * matlab hata diya gaya. Us user ke SAB sessions (ek se zyada tab) par lagu hota hai.
   */
  public void accessChanged(UUID documentId, UUID userId, Access newAccess) {
    for (Peer p : rooms.peers(documentId)) {
      if (!p.user().id().equals(userId) || p.access() == Access.OWNER) {
        continue; // owner ka access share/unshare se nahi badalta
      }
      if (newAccess == null) {
        log.info(
            "[ws] {} ka access doc {} se hata, connection band",
            p.user().displayName(),
            documentId);
        closePeer(p, ACCESS_REVOKED);
      } else if (p.access() != newAccess) {
        p.setAccess(newAccess);
        send(p, Envelope.of("access_changed", Map.of("access", newAccess)));
        broadcast(documentId, p, Envelope.of("presence_update", p.info()));
        log.info("[ws] {} ka role doc {} par ab {}", p.user().displayName(), documentId, newAccess);
      }
    }
  }

  /** Title badla (REST se): room ke sab logon ko live bhejo, badalne wale ko bhi. */
  public void documentRenamed(UUID documentId, String title) {
    if (title == null) {
      return;
    }
    broadcast(
        documentId, null, Envelope.of("title_changed", Map.<String, Object>of("title", title)));
  }

  /** Document delete hua: memory se bina save kiye hatao aur sab ko band karo. */
  public void documentDeleted(UUID documentId) {
    liveDocuments.discard(documentId);
    for (Peer p : rooms.peers(documentId)) {
      closePeer(p, DOCUMENT_DELETED);
    }
  }

  /**
   * Step 9: is server ne document ki ownership kho di. Memory ka text bina save kiye hatao (naya
   * owner DB se load karega) aur sab ko band karo, wo dobara connect karenge.
   */
  public void evictDocument(UUID documentId, CloseStatus status) {
    liveDocuments.discard(documentId);
    for (Peer p : rooms.peers(documentId)) {
      closePeer(p, status);
    }
  }

  /**
   * Jin sessions ka token {@code now} tak expire ho chuka unhe band karo. Kitne band hue, wo deta
   * hai.
   */
  public int closeExpired(Instant now) {
    int closed = 0;
    for (Peer p : List.copyOf(peersBySessionId.values())) {
      if (p.tokenExpired(now)) {
        closePeer(p, TOKEN_EXPIRED);
        closed++;
      }
    }
    return closed;
  }

  private void onRateLimited(Peer me) {
    int streak = me.recordViolation();
    if (streak == 1) {
      // Har rejected message par error bhejna khud ek flood hota, isliye streak mein sirf ek baar
      sendError(me, "RATE_LIMITED", "Bahut tez messages bhej rahe ho, thoda dheere");
    }
    if (streak >= limits.maxConsecutiveViolations()) {
      log.warn("[ws] {} rate limit todta raha, band", me.user().displayName());
      closePeer(me, RATE_LIMITED);
    }
  }

  /**
   * Pehle room se hatao (taaki band hote hote bhi koi edit us tak na pahunche), phir socket band.
   */
  private void closePeer(Peer peer, CloseStatus status) {
    cleanup(peer, status.toString());
    try {
      peer.session().close(status);
    } catch (Exception e) {
      log.debug("[ws] close fail {}: {}", peer.sessionId(), e.getMessage());
    }
  }

  /**
   * Ek peer ko ek hi baar hatata hai (closePeer aur afterConnectionClosed dono bulayein to bhi).
   */
  private void cleanup(Peer me, String why) {
    if (peersBySessionId.remove(me.sessionId()) == null) {
      return;
    }
    rooms.leave(me);
    broadcast(me.documentId(), me, Envelope.of("presence_leave", me.info()));
    liveDocuments.release(me.documentId()); // aakhri user tha to save + memory se hatao
    log.info("[ws] {} left doc {} ({})", me.user().displayName(), me.documentId(), why);
  }

  @Override
  public void handleTransportError(WebSocketSession session, Throwable exception) {
    log.debug("[ws] transport error {}: {}", session.getId(), exception.getMessage());
    try {
      session.close(CloseStatus.SERVER_ERROR);
    } catch (IOException ignored) {
      // pehle se band hai
    }
  }

  // ---------- helpers ----------

  private void sendError(Peer peer, String code, String message) {
    send(peer, Envelope.of("error", Map.of("code", code, "message", message)));
  }

  private void send(Peer peer, Envelope<?> envelope) {
    sendRaw(peer, toJson(envelope));
  }

  private void broadcast(UUID documentId, Peer except, Envelope<?> envelope) {
    String json = toJson(envelope);
    Collection<Peer> peers = rooms.peers(documentId);
    // Doosre servers ke users ko har server par ek hi Redis message jata hai
    PeerFanout.deliver(peers, except == null ? null : except.sessionId(), json, log);
  }

  private void sendRaw(Peer peer, String json) {
    try {
      peer.session().sendMessage(new TextMessage(json));
    } catch (Exception e) {
      log.warn("[ws] send fail {}: {}", peer.sessionId(), e.getMessage());
    }
  }

  private String toJson(Envelope<?> envelope) {
    try {
      return mapper.writeValueAsString(envelope);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("JSON banane mein error", e);
    }
  }
}
