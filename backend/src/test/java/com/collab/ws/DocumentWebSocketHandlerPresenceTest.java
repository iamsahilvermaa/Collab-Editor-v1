package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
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
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

/** Typing indicator and live title change. */
class DocumentWebSocketHandlerPresenceTest {

  private final ObjectMapper mapper = new ObjectMapper();
  private final UUID docA = UUID.randomUUID();
  private final UUID aliceId = UUID.randomUUID();
  private final UUID bobId = UUID.randomUUID();
  private final UUID carolId = UUID.randomUUID();
  private final InMemoryPersistence db = new InMemoryPersistence();
  private LiveDocuments live;
  private DocumentWebSocketHandler handler;
  private WebSocketSession alice;
  private WebSocketSession bob;
  private WebSocketSession carol;

  @BeforeEach
  void setUp() throws Exception {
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
    handler = new DocumentWebSocketHandler(rooms, mapper, live, WsLimits.defaults());
    alice = session("a", aliceId, "Alice", Access.OWNER);
    bob = session("b", bobId, "Bob", Access.EDITOR);
    carol = session("c", carolId, "Carol", Access.VIEWER);
    handler.afterConnectionEstablished(alice);
    handler.afterConnectionEstablished(bob);
    handler.afterConnectionEstablished(carol);
  }

  @AfterEach
  void tearDown() {
    live.shutdown();
  }

  private WebSocketSession session(String id, UUID userId, String name, Access access) {
    WebSocketSession s = mock(WebSocketSession.class);
    Map<String, Object> attrs = new HashMap<>();
    attrs.put(WsAttributes.USER, new WsUser(userId, name, null));
    attrs.put(WsAttributes.DOCUMENT_ID, docA);
    attrs.put(WsAttributes.ACCESS, access);
    when(s.getId()).thenReturn(id);
    when(s.isOpen()).thenReturn(true);
    when(s.getAttributes()).thenReturn(attrs);
    return s;
  }

  private List<JsonNode> of(WebSocketSession s, String type) throws Exception {
    ArgumentCaptor<TextMessage> captor = ArgumentCaptor.forClass(TextMessage.class);
    verify(s, atLeast(0)).sendMessage(captor.capture());
    List<JsonNode> out = new ArrayList<>();
    for (TextMessage m : captor.getAllValues()) {
      JsonNode n = mapper.readTree(m.getPayload());
      if (n.path("type").asText().equals(type)) {
        out.add(n);
      }
    }
    return out;
  }

  private void send(WebSocketSession s, String json) throws Exception {
    handler.handleMessage(s, new TextMessage(json));
  }

  @Test
  void typingReachesOthersButNotTheSender() throws Exception {
    send(bob, "{\"type\":\"typing\",\"data\":{\"typing\":true}}");

    List<JsonNode> seen = of(alice, "typing");
    assertThat(seen).hasSize(1);
    assertThat(seen.get(0).path("data").path("from").asText()).isEqualTo(bobId.toString());
    assertThat(seen.get(0).path("data").path("typing").asBoolean()).isTrue();
    assertThat(of(carol, "typing")).hasSize(1); // viewers can see that someone types
    assertThat(of(bob, "typing")).isEmpty();
  }

  @Test
  void stoppedTypingIsForwarded() throws Exception {
    send(bob, "{\"type\":\"typing\",\"data\":{\"typing\":false}}");

    assertThat(of(alice, "typing").get(0).path("data").path("typing").asBoolean()).isFalse();
  }

  @Test
  void viewerCannotShowTyping() throws Exception {
    send(carol, "{\"type\":\"typing\",\"data\":{\"typing\":true}}");

    assertThat(of(alice, "typing")).isEmpty();
    assertThat(of(bob, "typing")).isEmpty();
    assertThat(of(carol, "error")).isEmpty(); // dropped quietly, no error flood
  }

  @Test
  void malformedTypingIsDroppedQuietly() throws Exception {
    send(bob, "{\"type\":\"typing\"}");
    send(bob, "{\"type\":\"typing\",\"data\":{\"typing\":\"yes\"}}");

    assertThat(of(alice, "typing")).isEmpty();
    assertThat(of(bob, "error")).isEmpty();
  }

  @Test
  void renameIsPushedToEveryoneInTheRoomIncludingTheRenamer() throws Exception {
    handler.documentRenamed(docA, "Quarterly plan");

    for (WebSocketSession s : List.of(alice, bob, carol)) {
      List<JsonNode> seen = of(s, "title_changed");
      assertThat(seen).hasSize(1);
      assertThat(seen.get(0).path("data").path("title").asText()).isEqualTo("Quarterly plan");
    }
  }

  @Test
  void renameOfAnotherDocumentTouchesNobody() throws Exception {
    handler.documentRenamed(UUID.randomUUID(), "Other");
    handler.documentRenamed(docA, null);

    assertThat(of(alice, "title_changed")).isEmpty();
  }

  @Test
  void joinedCarriesTheSameEpochForEveryoneInTheSameLoadOfTheDocument() throws Exception {
    String a = of(alice, "joined").get(0).path("data").path("epoch").asText();
    String b = of(bob, "joined").get(0).path("data").path("epoch").asText();

    assertThat(a).isNotBlank();
    assertThat(b)
        .isEqualTo(a); // a different value would mean "the server loaded this document again"
  }
}
