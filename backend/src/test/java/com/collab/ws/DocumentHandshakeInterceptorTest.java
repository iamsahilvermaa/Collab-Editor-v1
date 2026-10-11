package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.collab.document.Access;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.web.socket.WebSocketHandler;

class DocumentHandshakeInterceptorTest {

  private final CollabAuthGateway gateway = mock(CollabAuthGateway.class);
  private final DocumentHandshakeInterceptor interceptor =
      new DocumentHandshakeInterceptor(gateway);
  private final UUID docId = UUID.randomUUID();
  private final WsUser user = new WsUser(UUID.randomUUID(), "Sahil");

  private MockHttpServletResponse servletResponse;

  private boolean handshake(String path, String query, Map<String, Object> attrs) throws Exception {
    MockHttpServletRequest req = new MockHttpServletRequest("GET", path);
    req.setQueryString(query);
    servletResponse = new MockHttpServletResponse();
    return interceptor.beforeHandshake(
        new ServletServerHttpRequest(req),
        new ServletServerHttpResponse(servletResponse),
        mock(WebSocketHandler.class),
        attrs);
  }

  @Test
  void validTokenAndAccessIsAccepted() throws Exception {
    when(gateway.authenticate("good")).thenReturn(Optional.of(user));
    when(gateway.accessFor(user.id(), docId)).thenReturn(Optional.of(Access.EDITOR));
    Map<String, Object> attrs = new HashMap<>();

    boolean ok = handshake("/ws/documents/" + docId, "token=good", attrs);

    assertThat(ok).isTrue();
    assertThat(attrs.get(WsAttributes.USER)).isEqualTo(user);
    assertThat(attrs.get(WsAttributes.DOCUMENT_ID)).isEqualTo(docId);
    assertThat(attrs.get(WsAttributes.ACCESS)).isEqualTo(Access.EDITOR);
  }

  @Test
  void missingTokenIs401() throws Exception {
    boolean ok = handshake("/ws/documents/" + docId, null, new HashMap<>());

    assertThat(ok).isFalse();
    assertThat(servletResponse.getStatus()).isEqualTo(401);
  }

  @Test
  void invalidTokenIs401() throws Exception {
    when(gateway.authenticate("bad")).thenReturn(Optional.empty());

    boolean ok = handshake("/ws/documents/" + docId, "token=bad", new HashMap<>());

    assertThat(ok).isFalse();
    assertThat(servletResponse.getStatus()).isEqualTo(401);
  }

  @Test
  void noAccessToDocumentIs404() throws Exception {
    when(gateway.authenticate("good")).thenReturn(Optional.of(user));
    when(gateway.accessFor(user.id(), docId)).thenReturn(Optional.empty());

    boolean ok = handshake("/ws/documents/" + docId, "token=good", new HashMap<>());

    assertThat(ok).isFalse();
    assertThat(servletResponse.getStatus()).isEqualTo(404);
  }

  @Test
  void badDocumentIdIs400() throws Exception {
    boolean ok = handshake("/ws/documents/not-a-uuid", "token=good", new HashMap<>());

    assertThat(ok).isFalse();
    assertThat(servletResponse.getStatus()).isEqualTo(400);
  }
}
