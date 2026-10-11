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
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

class DocumentWebSocketHandlerTest {

  private final ObjectMapper mapper = new ObjectMapper();
  private final UUID docA = UUID.randomUUID();
  private final UUID docB = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private LiveDocuments live;
  private DocumentWebSocketHandler handler;

  @BeforeEach
  void setUp() {
    // Documents DB mein pehle se hain (handshake ne check kar liya hota hai)
    db.contents.put(docA, "");
    db.contents.put(docB, "");
    DocumentRoomRegistry rooms = new DocumentRoomRegistry();
    live = new LiveDocuments(db, new OpPublisher(rooms, mapper), LiveDocuments.Settings.defaults());
    handler = new DocumentWebSocketHandler(rooms, mapper, live, WsLimits.defaults());
  }

  @AfterEach
  void tearDown() {
    live.shutdown();
  }

  private WebSocketSession session(String id, UUID doc, String name, Access access) {
    WebSocketSession s = mock(WebSocketSession.class);
    Map<String, Object> attrs = new HashMap<>();
    attrs.put(WsAttributes.USER, new WsUser(UUID.randomUUID(), name));
    attrs.put(WsAttributes.DOCUMENT_ID, doc);
    attrs.put(WsAttributes.ACCESS, access);
    when(s.getId()).thenReturn(id);
    when(s.isOpen()).thenReturn(true);
    when(s.getAttributes()).thenReturn(attrs);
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

  private static TextMessage text(String json) {
    return new TextMessage(json);
  }

  @Test
  void editorOpIsRelayedToOthersButNotEchoed() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession bob = session("b", docA, "Bob", Access.VIEWER);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    handler.handleMessage(
        alice,
        text(
            "{\"type\":\"op\",\"data\":{\"baseRevision\":0,\"ops\":[{\"type\":\"insert\",\"pos\":0,\"text\":\"hi\"}]}}"));

    assertThat(types(bob)).containsExactly("joined", "op");
    // op echo nahi hota, uski jagah alice ko sirf ack milta hai
    assertThat(types(alice)).containsExactly("joined", "presence_join", "ack");
  }

  @Test
  void viewerCannotEdit() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession viewer = session("v", docA, "Vicky", Access.VIEWER);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(viewer);

    handler.handleMessage(viewer, text("{\"type\":\"op\",\"data\":{\"x\":1}}"));

    List<JsonNode> got = received(viewer);
    assertThat(got.get(1).path("type").asText()).isEqualTo("error");
    assertThat(got.get(1).path("data").path("code").asText()).isEqualTo("FORBIDDEN");
    assertThat(types(alice)).doesNotContain("op");
  }

  @Test
  void roomsAreIsolated() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession carl = session("c", docB, "Carl", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(carl);

    handler.handleMessage(
        alice,
        text(
            "{\"type\":\"op\",\"data\":{\"baseRevision\":0,\"ops\":[{\"type\":\"insert\",\"pos\":0,\"text\":\"hi\"}]}}"));

    assertThat(types(carl)).containsExactly("joined");
  }

  @Test
  void othersAreToldWhenSomeoneLeaves() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession bob = session("b", docA, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    handler.afterConnectionClosed(bob, CloseStatus.NORMAL);

    assertThat(types(alice)).containsExactly("joined", "presence_join", "presence_leave");
  }

  @Test
  void badJsonGetsError() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);

    handler.handleMessage(alice, text("yeh json nahi hai"));

    List<JsonNode> got = received(alice);
    assertThat(got.get(1).path("data").path("code").asText()).isEqualTo("BAD_JSON");
  }

  @Test
  void pingGetsPong() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);

    handler.handleMessage(alice, text("{\"type\":\"ping\"}"));

    assertThat(types(alice)).containsExactly("joined", "pong");
  }

  @Test
  void sessionWithoutHandshakeAttributesIsClosed() throws Exception {
    WebSocketSession bad = mock(WebSocketSession.class);
    when(bad.getId()).thenReturn("x");
    when(bad.getAttributes()).thenReturn(new HashMap<>());

    handler.afterConnectionEstablished(bad);

    verify(bad).close(CloseStatus.POLICY_VIOLATION);
    verify(bad, atLeast(0)).sendMessage(any());
  }

  @Test
  void concurrentEditsAreMergedAndBothSidesGetTransformedOps() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession bob = session("b", docA, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    // Dono ne revision 0 dekh kar, ek hi position (0) par likha
    handler.handleMessage(alice, text(insertMsg(0, 0, "A")));
    handler.handleMessage(bob, text(insertMsg(0, 0, "B")));

    // Alice pehle pahunchi: uska A pos 0 par. Bob ka B tie mein baad mein: pos 1 par.
    List<JsonNode> aliceGot = received(alice);
    JsonNode opForAlice = aliceGot.get(aliceGot.size() - 1);
    assertThat(opForAlice.path("type").asText()).isEqualTo("op");
    assertThat(opForAlice.path("data").path("revision").asInt()).isEqualTo(2);
    assertThat(opForAlice.path("data").path("ops").get(0).path("pos").asInt()).isEqualTo(1);

    List<JsonNode> bobGot = received(bob);
    assertThat(bobGot.get(bobGot.size() - 1).path("type").asText()).isEqualTo("ack");
    assertThat(bobGot.get(bobGot.size() - 1).path("data").path("revision").asInt()).isEqualTo(2);
  }

  @Test
  void lateJoinerGetsCurrentTextAndRevision() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.handleMessage(alice, text(insertMsg(0, 0, "hello")));

    WebSocketSession carl = session("c", docA, "Carl", Access.VIEWER);
    handler.afterConnectionEstablished(carl);

    JsonNode joined = received(carl).get(0);
    assertThat(joined.path("type").asText()).isEqualTo("joined");
    assertThat(joined.path("data").path("text").asText()).isEqualTo("hello");
    assertThat(joined.path("data").path("revision").asInt()).isEqualTo(1);
  }

  @Test
  void invalidOpGetsBadOpErrorAndDocumentIsUnchanged() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);

    // Khali document mein pos 5 par insert: bahar hai
    handler.handleMessage(alice, text(insertMsg(0, 5, "x")));
    // Revision future ka
    handler.handleMessage(alice, text(insertMsg(9, 0, "x")));

    List<JsonNode> got = received(alice);
    assertThat(got.get(1).path("data").path("code").asText()).isEqualTo("BAD_OP");
    assertThat(got.get(2).path("data").path("code").asText()).isEqualTo("BAD_OP");

    WebSocketSession bob = session("b", docA, "Bob", Access.VIEWER);
    handler.afterConnectionEstablished(bob);
    assertThat(received(bob).get(0).path("data").path("revision").asInt()).isZero();
  }

  @Test
  void opWithoutBaseRevisionIsRejected() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);

    handler.handleMessage(alice, text("{\"type\":\"op\",\"data\":{\"x\":1}}"));

    assertThat(received(alice).get(1).path("data").path("code").asText()).isEqualTo("BAD_MESSAGE");
  }

  @Test
  void lastUserLeavingSavesDocumentAndNextJoinerLoadsIt() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.handleMessage(alice, text(insertMsg(0, 0, "hello")));

    handler.afterConnectionClosed(alice, CloseStatus.NORMAL);

    assertThat(db.contents.get(docA)).isEqualTo("hello"); // debounce ka intezaar nahi, turant save
    WebSocketSession carl = session("c", docA, "Carl", Access.VIEWER);
    handler.afterConnectionEstablished(carl);
    JsonNode joined = received(carl).get(0);
    assertThat(joined.path("data").path("text").asText()).isEqualTo("hello");
    assertThat(joined.path("data").path("revision").asInt())
        .isZero(); // naya session, naya revision
  }

  @Test
  void versionRestoreReachesEveryConnectedUserAsNormalOp() throws Exception {
    WebSocketSession alice = session("a", docA, "Alice", Access.EDITOR);
    WebSocketSession bob = session("b", docA, "Bob", Access.VIEWER);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);
    handler.handleMessage(alice, text(insertMsg(0, 0, "hello")));

    live.restore(docA, UUID.randomUUID(), "world");

    List<JsonNode> bobGot = received(bob);
    JsonNode last = bobGot.get(bobGot.size() - 1);
    assertThat(last.path("type").asText()).isEqualTo("op");
    assertThat(last.path("data").path("revision").asInt()).isEqualTo(2);
    List<JsonNode> aliceGot = received(alice);
    assertThat(aliceGot.get(aliceGot.size() - 1).path("type").asText()).isEqualTo("op");
  }

  private static String insertMsg(int baseRevision, int pos, String insertText) {
    return "{\"type\":\"op\",\"data\":{\"baseRevision\":"
        + baseRevision
        + ",\"ops\":[{\"type\":\"insert\",\"pos\":"
        + pos
        + ",\"text\":\""
        + insertText
        + "\"}]}}";
  }
}
