package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.collab.document.Access;
import com.collab.live.InMemoryPersistence;
import com.collab.live.LiveDocuments;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * Step 9: do servers ek hi process mein, beech mein nakli Redis (memory). Messages JSON mein badal
 * kar jaate hain, to ClusterMessage ki serialization bhi test hoti hai.
 */
class ClusterTwoNodeTest {

  private final ObjectMapper mapper = new ObjectMapper();
  private final UUID doc = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private final Hub hub = new Hub();
  private final Map<WebSocketSession, UUID> userIds = new HashMap<>();
  private Node a;
  private Node b;

  @BeforeEach
  void setUp() {
    db.contents.put(doc, "");
    a = new Node("A");
    b = new Node("B");
  }

  @AfterEach
  void tearDown() {
    b.stop();
    a.stop();
  }

  // ---------- nakli Redis ----------

  static final class Hub {
    final Map<String, Consumer<ClusterMessage>> inboxes = new ConcurrentHashMap<>();
    final List<Consumer<ClusterMessage>> admins = new CopyOnWriteArrayList<>();
    final Map<UUID, String> owners = new ConcurrentHashMap<>();
    final Set<String> alive = ConcurrentHashMap.newKeySet();
  }

  private final class MemBus implements ClusterBus {
    @Override
    public void start(
        String nodeId, Consumer<ClusterMessage> onNodeMessage, Consumer<ClusterMessage> onAdmin) {
      hub.inboxes.put(nodeId, onNodeMessage);
      hub.admins.add(onAdmin);
    }

    @Override
    public void sendToNode(String nodeId, ClusterMessage message) {
      Consumer<ClusterMessage> inbox = hub.inboxes.get(nodeId);
      if (inbox != null) {
        inbox.accept(roundTrip(message));
      }
    }

    @Override
    public void broadcastAdmin(ClusterMessage message) {
      for (Consumer<ClusterMessage> admin : hub.admins) {
        admin.accept(roundTrip(message));
      }
    }

    @Override
    public void stop() {}
  }

  private ClusterMessage roundTrip(ClusterMessage m) {
    try {
      return mapper.readValue(mapper.writeValueAsString(m), ClusterMessage.class);
    } catch (Exception e) {
      throw new IllegalStateException(e);
    }
  }

  private final class MemLeases implements LeaseStore {
    @Override
    public Optional<String> owner(UUID d) {
      return Optional.ofNullable(hub.owners.get(d));
    }

    @Override
    public boolean tryAcquire(UUID d, String nodeId, Duration ttl) {
      return hub.owners.putIfAbsent(d, nodeId) == null;
    }

    @Override
    public boolean renew(UUID d, String nodeId, Duration ttl) {
      String now = hub.owners.putIfAbsent(d, nodeId);
      return now == null || now.equals(nodeId);
    }

    @Override
    public void release(UUID d, String nodeId) {
      hub.owners.remove(d, nodeId);
    }

    @Override
    public void heartbeat(String nodeId, Duration ttl) {
      hub.alive.add(nodeId);
    }

    @Override
    public boolean nodeAlive(String nodeId) {
      return hub.alive.contains(nodeId);
    }
  }

  private final class Node {
    final DocumentRoomRegistry rooms = new DocumentRoomRegistry();
    final LiveDocuments live;
    final DocumentWebSocketHandler handler;
    final ClusterCoordinator coordinator;

    Node(String id) {
      live =
          new LiveDocuments(db, new OpPublisher(rooms, mapper), LiveDocuments.Settings.defaults());
      handler = new DocumentWebSocketHandler(rooms, mapper, live, WsLimits.defaults());
      coordinator =
          new ClusterCoordinator(
              new MemBus(),
              new MemLeases(),
              handler,
              live,
              id,
              Duration.ofSeconds(15),
              Duration.ofSeconds(5));
      coordinator.start();
    }

    void stop() {
      coordinator.stop();
      live.shutdown();
    }
  }

  // ---------- helpers ----------

  private WebSocketSession session(String id, String name, Access access) {
    WebSocketSession s = mock(WebSocketSession.class);
    UUID userId = UUID.randomUUID();
    Map<String, Object> attrs = new HashMap<>();
    attrs.put(WsAttributes.USER, new WsUser(userId, name));
    attrs.put(WsAttributes.DOCUMENT_ID, doc);
    attrs.put(WsAttributes.ACCESS, access);
    when(s.getId()).thenReturn(id);
    when(s.isOpen()).thenReturn(true);
    when(s.getAttributes()).thenReturn(attrs);
    userIds.put(s, userId);
    return s;
  }

  private List<JsonNode> received(WebSocketSession s) throws Exception {
    ArgumentCaptor<TextMessage> captor = ArgumentCaptor.forClass(TextMessage.class);
    verify(s, atLeast(0)).sendMessage(captor.capture());
    List<JsonNode> out = new ArrayList<>();
    for (TextMessage m : captor.getAllValues()) {
      out.add(mapper.readTree(m.getPayload()));
    }
    return out;
  }

  private List<String> types(WebSocketSession s) throws Exception {
    return received(s).stream().map(n -> n.path("type").asText()).toList();
  }

  private static TextMessage insert(int baseRevision, int pos, String text) {
    return new TextMessage(
        "{\"type\":\"op\",\"data\":{\"baseRevision\":"
            + baseRevision
            + ",\"ops\":[{\"type\":\"insert\",\"pos\":"
            + pos
            + ",\"text\":\""
            + text
            + "\"}]}}");
  }

  // ---------- tests ----------

  @Test
  void editsFlowBetweenUsersOnDifferentServers() throws Exception {
    // Dono sockets ki raw id "1" hai (Tomcat aisa deta hai), phir bhi takrana nahi chahiye
    WebSocketSession raj = session("1", "Raj", Access.OWNER);
    WebSocketSession priya = session("1", "Priya", Access.EDITOR);

    a.handler.afterConnectionEstablished(raj); // pehla user: A owner banta hai
    b.handler.afterConnectionEstablished(priya); // B follower

    assertThat(hub.owners.get(doc)).isEqualTo("A");
    assertThat(types(priya)).containsExactly("joined");
    JsonNode peers = received(priya).get(0).path("data").path("peers");
    assertThat(peers).hasSize(1);
    assertThat(peers.get(0).path("displayName").asText()).isEqualTo("Raj");
    assertThat(types(raj)).containsExactly("joined", "presence_join");

    // Raj (A) likhta hai -> Priya (B) ko op, Raj ko ack
    a.handler.handleMessage(raj, insert(0, 0, "hello"));
    assertThat(types(raj)).containsExactly("joined", "presence_join", "ack");
    assertThat(types(priya)).containsExactly("joined", "op");

    // Priya (B) likhti hai -> owner (A) par OT, Priya ko ack, Raj ko op
    b.handler.handleMessage(priya, insert(1, 5, " world"));
    assertThat(types(priya)).containsExactly("joined", "op", "ack");
    assertThat(types(raj)).containsExactly("joined", "presence_join", "ack", "op");

    assertThat(a.live.currentText(doc)).contains("hello world");
    // Follower ne document kabhi load nahi kiya
    assertThat(b.live.currentText(doc)).isEmpty();
  }

  @Test
  void followerLeavingIsAnnouncedToOwnerSide() throws Exception {
    WebSocketSession raj = session("1", "Raj", Access.OWNER);
    WebSocketSession priya = session("2", "Priya", Access.EDITOR);
    a.handler.afterConnectionEstablished(raj);
    b.handler.afterConnectionEstablished(priya);

    b.handler.afterConnectionClosed(priya, CloseStatus.NORMAL);

    assertThat(types(raj)).containsExactly("joined", "presence_join", "presence_leave");
  }

  @Test
  void roleChangeAndViewerRuleWorkAcrossServers() throws Exception {
    WebSocketSession raj = session("1", "Raj", Access.OWNER);
    WebSocketSession priya = session("2", "Priya", Access.EDITOR);
    a.handler.afterConnectionEstablished(raj);
    b.handler.afterConnectionEstablished(priya);

    // REST kisi bhi server par aa sakta hai: yahan B par. Owner A ko pahunchna chahiye.
    b.coordinator.publishAccessChange(doc, userIds.get(priya), Access.VIEWER);
    assertThat(types(priya)).contains("access_changed");

    b.handler.handleMessage(priya, insert(0, 0, "x"));
    JsonNode last = received(priya).get(received(priya).size() - 1);
    assertThat(last.path("type").asText()).isEqualTo("error");
    assertThat(last.path("data").path("code").asText()).isEqualTo("FORBIDDEN");
  }

  @Test
  void followersAreClosedWhenOwnerLeaseDisappears() throws Exception {
    WebSocketSession raj = session("1", "Raj", Access.OWNER);
    WebSocketSession priya = session("2", "Priya", Access.EDITOR);
    a.handler.afterConnectionEstablished(raj);
    b.handler.afterConnectionEstablished(priya);

    hub.owners.remove(doc); // owner mar gaya, lease expire
    b.coordinator.tick();

    ArgumentCaptor<CloseStatus> status = ArgumentCaptor.forClass(CloseStatus.class);
    verify(priya).close(status.capture());
    assertThat(status.getValue().getCode()).isEqualTo(1012);
  }

  @Test
  void lostMessageClosesSessionsInsteadOfDiverging() throws Exception {
    WebSocketSession raj = session("1", "Raj", Access.OWNER);
    WebSocketSession priya = session("2", "Priya", Access.EDITOR);
    a.handler.afterConnectionEstablished(raj);
    b.handler.afterConnectionEstablished(priya);

    // A se B ka ek message "kho gaya": seq 1000 aaya jabki agla 3 ya 4 hona chahiye
    ClusterMessage lost =
        ClusterMessage.send(List.of("2"), "{\"type\":\"pong\"}").withSender("A", 1000);
    b.coordinator.onNodeMessage(lost);

    ArgumentCaptor<CloseStatus> status = ArgumentCaptor.forClass(CloseStatus.class);
    verify(priya).close(status.capture());
    assertThat(status.getValue().getCode()).isEqualTo(1012);
    verify(raj, atLeast(0)).sendMessage(any());
  }
}
