package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.atLeast;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.collab.document.Access;
import com.collab.live.InMemoryPersistence;
import com.collab.live.LiveDocuments;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

/** Step 7: access hatna, role badalna, token expiry, document delete, rate limit. */
class DocumentWebSocketHandlerSecurityTest {

  private static final String INSERT_HI =
      "{\"type\":\"op\",\"data\":{\"baseRevision\":0,\"ops\":[{\"type\":\"insert\",\"pos\":0,\"text\":\"hi\"}]}}";
  private static final String PING = "{\"type\":\"ping\"}";

  private final ObjectMapper mapper = new ObjectMapper();
  private final UUID docA = UUID.randomUUID();
  private final UUID aliceId = UUID.randomUUID();
  private final UUID bobId = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private LiveDocuments live;
  private DocumentWebSocketHandler handler;

  private void setUp(WsLimits limits) {
    db.contents.put(docA, "");
    DocumentRoomRegistry rooms = new DocumentRoomRegistry();
    live =
        new LiveDocuments(
            db,
            new OpPublisher(rooms, mapper),
            new LiveDocuments.Settings(
                java.time.Duration.ofMillis(50),
                java.time.Duration.ofMillis(500),
                java.time.Duration.ZERO,
                100));
    handler = new DocumentWebSocketHandler(rooms, mapper, live, limits);
  }

  private void setUp() {
    setUp(WsLimits.defaults());
  }

  @AfterEach
  void tearDown() {
    live.shutdown();
  }

  private WebSocketSession session(
      String id, UUID userId, String name, Access access, Instant tokenExpiresAt) {
    WebSocketSession s = mock(WebSocketSession.class);
    Map<String, Object> attrs = new HashMap<>();
    attrs.put(WsAttributes.USER, new WsUser(userId, name, tokenExpiresAt));
    attrs.put(WsAttributes.DOCUMENT_ID, docA);
    attrs.put(WsAttributes.ACCESS, access);
    when(s.getId()).thenReturn(id);
    when(s.isOpen()).thenReturn(true);
    when(s.getAttributes()).thenReturn(attrs);
    return s;
  }

  private WebSocketSession session(String id, UUID userId, String name, Access access) {
    return session(id, userId, name, access, null);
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

  private JsonNode last(WebSocketSession s, String type) throws Exception {
    List<JsonNode> all =
        received(s).stream().filter(n -> n.path("type").asText().equals(type)).toList();
    assertThat(all).as("'%s' message", type).isNotEmpty();
    return all.get(all.size() - 1);
  }

  private static int closeCode(WebSocketSession s) throws Exception {
    ArgumentCaptor<CloseStatus> captor = ArgumentCaptor.forClass(CloseStatus.class);
    verify(s).close(captor.capture());
    return captor.getValue().getCode();
  }

  private void send(WebSocketSession s, String json) throws Exception {
    handler.handleMessage(s, new TextMessage(json));
  }

  // ---------- owner ne access hataya ----------

  @Test
  void removedUserIsDisconnectedAndOthersAreNotified() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    handler.accessChanged(docA, bobId, null);

    assertThat(closeCode(bob)).isEqualTo(4403);
    verify(alice, never()).close(any(CloseStatus.class));
    assertThat(types(alice)).containsExactly("joined", "presence_join", "presence_leave");
  }

  @Test
  void removedUserGetsNothingMoreAndCannotEdit() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);
    handler.accessChanged(docA, bobId, null);

    send(alice, INSERT_HI); // hataye gaye bob tak ye edit nahi pahunchna chahiye
    send(bob, INSERT_HI); // aur bob ka edit chalna nahi chahiye

    assertThat(types(bob)).containsExactly("joined"); // alice ka edit bob tak nahi pahuncha
    assertThat(types(alice)).doesNotContain("op");
    assertThat(live.currentText(docA)).contains("hi"); // sirf alice ka edit laga
  }

  @Test
  void removalClosesAllTabsOfThatUser() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob1 = session("b1", bobId, "Bob", Access.EDITOR);
    WebSocketSession bob2 = session("b2", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob1);
    handler.afterConnectionEstablished(bob2);

    handler.accessChanged(docA, bobId, null);

    assertThat(closeCode(bob1)).isEqualTo(4403);
    assertThat(closeCode(bob2)).isEqualTo(4403);
    verify(alice, never()).close(any(CloseStatus.class));
  }

  @Test
  void ownerIsNeverDisconnectedByAccessChange() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    handler.afterConnectionEstablished(alice);

    handler.accessChanged(docA, aliceId, null);
    handler.accessChanged(docA, aliceId, Access.VIEWER);

    verify(alice, never()).close(any(CloseStatus.class));
    send(alice, INSERT_HI);
    assertThat(types(alice)).contains("ack");
  }

  @Test
  void removalOfUserWhoIsNotConnectedChangesNothing() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    handler.afterConnectionEstablished(alice);

    handler.accessChanged(docA, UUID.randomUUID(), null);

    verify(alice, never()).close(any(CloseStatus.class));
    assertThat(types(alice)).containsExactly("joined");
  }

  @Test
  void lastUserRemovedStillSavesAndFreesDocument() throws Exception {
    setUp();
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(bob);
    send(bob, INSERT_HI);

    handler.accessChanged(docA, bobId, null);

    assertThat(live.openCount()).isZero(); // memory se hat gaya
    assertThat(db.contents.get(docA)).isEqualTo("hi"); // aur bob ka kaam save ho gaya
  }

  // ---------- role badla ----------

  @Test
  void downgradeToViewerStopsEditsImmediately() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    handler.accessChanged(docA, bobId, Access.VIEWER);

    verify(bob, never()).close(any(CloseStatus.class)); // connection chalu rehta hai
    assertThat(last(bob, "access_changed").path("data").path("access").asText())
        .isEqualTo("VIEWER");
    JsonNode update = last(alice, "presence_update");
    assertThat(update.path("data").path("userId").asText()).isEqualTo(bobId.toString());
    assertThat(update.path("data").path("access").asText()).isEqualTo("VIEWER");

    send(bob, INSERT_HI);
    assertThat(last(bob, "error").path("data").path("code").asText()).isEqualTo("FORBIDDEN");
    assertThat(live.currentText(docA)).contains(""); // document nahi badla
    assertThat(types(alice)).doesNotContain("op");
  }

  @Test
  void upgradeToEditorAllowsEditsWithoutReconnect() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.VIEWER);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    send(bob, INSERT_HI);
    assertThat(last(bob, "error").path("data").path("code").asText()).isEqualTo("FORBIDDEN");

    handler.accessChanged(docA, bobId, Access.EDITOR);
    send(bob, INSERT_HI);

    assertThat(last(bob, "access_changed").path("data").path("access").asText())
        .isEqualTo("EDITOR");
    assertThat(types(bob)).contains("ack");
    assertThat(live.currentText(docA)).contains("hi");
  }

  @Test
  void sameRoleAgainSendsNothing() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);

    handler.accessChanged(docA, bobId, Access.EDITOR);

    assertThat(types(bob)).containsExactly("joined");
    assertThat(types(alice)).doesNotContain("presence_update");
  }

  // ---------- token expiry ----------

  @Test
  void expiredTokenSessionIsClosedBySweep() throws Exception {
    setUp();
    Instant now = Instant.now();
    WebSocketSession expired = session("e", aliceId, "Alice", Access.EDITOR, now.minusSeconds(1));
    WebSocketSession fresh = session("f", bobId, "Bob", Access.EDITOR, now.plusSeconds(3600));
    WebSocketSession noExpiry = session("n", UUID.randomUUID(), "Nina", Access.VIEWER, null);
    handler.afterConnectionEstablished(expired);
    handler.afterConnectionEstablished(fresh);
    handler.afterConnectionEstablished(noExpiry);

    int closed = handler.closeExpired(now);

    assertThat(closed).isEqualTo(1);
    assertThat(closeCode(expired)).isEqualTo(4401);
    verify(fresh, never()).close(any(CloseStatus.class));
    verify(noExpiry, never()).close(any(CloseStatus.class));
    assertThat(types(fresh)).contains("presence_leave");
  }

  @Test
  void sessionIsClosedWhenTokenExpiresLaterInTime() throws Exception {
    setUp();
    Instant now = Instant.now();
    WebSocketSession s = session("s", aliceId, "Alice", Access.EDITOR, now.plusSeconds(60));
    handler.afterConnectionEstablished(s);

    assertThat(handler.closeExpired(now)).isZero();
    assertThat(handler.closeExpired(now.plusSeconds(61))).isEqualTo(1);
    assertThat(closeCode(s)).isEqualTo(4401);
  }

  @Test
  void expiredTokenIsRejectedOnNextMessageWithoutWaitingForSweep() throws Exception {
    setUp();
    WebSocketSession s =
        session("s", aliceId, "Alice", Access.EDITOR, Instant.now().minusSeconds(1));
    handler.afterConnectionEstablished(s);

    send(s, INSERT_HI);

    assertThat(closeCode(s)).isEqualTo(4401);
    assertThat(types(s)).containsExactly("joined"); // ack nahi mila
    assertThat(db.contents.get(docA)).isEmpty(); // document nahi badla
  }

  @Test
  void closingTwiceDoesNotReleaseDocumentTwice() throws Exception {
    setUp();
    WebSocketSession a = session("a", aliceId, "Alice", Access.EDITOR);
    WebSocketSession b = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(a);
    handler.afterConnectionEstablished(b);

    handler.accessChanged(docA, bobId, null);
    handler.afterConnectionClosed(b, CloseStatus.NORMAL); // container ka callback bhi aata hai

    assertThat(live.openCount()).isEqualTo(1); // alice ke liye abhi bhi khula
    send(a, INSERT_HI);
    assertThat(types(a)).contains("ack");
  }

  // ---------- document delete ----------

  @Test
  void deletedDocumentClosesEveryoneAndIsNotSaved() throws Exception {
    setUp();
    WebSocketSession alice = session("a", aliceId, "Alice", Access.OWNER);
    WebSocketSession bob = session("b", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);
    send(alice, INSERT_HI);

    handler.documentDeleted(docA);

    assertThat(closeCode(alice)).isEqualTo(4404);
    assertThat(closeCode(bob)).isEqualTo(4404);
    assertThat(live.openCount()).isZero();
    Thread.sleep(200); // debounce se zyada: delete hue document par save nahi chalna chahiye
    assertThat(db.saves.get()).isZero();
    assertThat(db.versions(docA)).isEmpty();
  }

  // ---------- rate limit ----------

  @Test
  void floodingConnectionGetsOneErrorThenIsClosed() throws Exception {
    setUp(new WsLimits(1, 3, 5)); // burst 3, 1/second, 5 reject ke baad band
    WebSocketSession flooder = session("f", aliceId, "Alice", Access.EDITOR);
    WebSocketSession calm = session("c", bobId, "Bob", Access.EDITOR);
    handler.afterConnectionEstablished(flooder);
    handler.afterConnectionEstablished(calm);

    for (int i = 0; i < 20; i++) {
      send(flooder, PING);
    }

    List<String> types = types(flooder);
    assertThat(types.stream().filter(t -> t.equals("pong"))).hasSize(3); // sirf burst
    assertThat(types.stream().filter(t -> t.equals("error"))).hasSize(1); // error flood nahi
    assertThat(last(flooder, "error").path("data").path("code").asText()).isEqualTo("RATE_LIMITED");
    assertThat(closeCode(flooder)).isEqualTo(4429);

    // dusre ka connection is se bekhabar
    verify(calm, never()).close(any(CloseStatus.class));
    send(calm, PING);
    assertThat(types(calm)).contains("pong");
  }

  @Test
  void floodedOpsDoNotReachTheDocument() throws Exception {
    setUp(new WsLimits(1, 2, 1000));
    WebSocketSession flooder = session("f", aliceId, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(flooder);

    for (int i = 0; i < 50; i++) {
      send(
          flooder,
          "{\"type\":\"op\",\"data\":{\"baseRevision\":"
              + i
              + ",\"ops\":[{\"type\":\"insert\",\"pos\":0,\"text\":\"x\"}]}}");
    }

    assertThat(live.currentText(docA).orElseThrow().length()).isEqualTo(2); // sirf burst jitne
  }

  @Test
  void normalTypingSpeedIsNeverLimited() throws Exception {
    setUp();
    WebSocketSession s = session("s", aliceId, "Alice", Access.EDITOR);
    handler.afterConnectionEstablished(s);

    for (int i = 0; i < 50; i++) { // default burst (60) ke andar
      send(s, PING);
    }

    assertThat(types(s).stream().filter(t -> t.equals("pong"))).hasSize(50);
    verify(s, never()).close(any(CloseStatus.class));
  }
}
