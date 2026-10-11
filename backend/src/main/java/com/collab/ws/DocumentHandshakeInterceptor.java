package com.collab.ws;

import com.collab.document.Access;
import java.net.URI;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Connection khulne se PEHLE check: token valid hai? Is document par access hai? Fail ho to HTTP
 * error ke saath handshake hi reject ho jata hai.
 */
@Component
public class DocumentHandshakeInterceptor implements HandshakeInterceptor {

  private static final Logger log = LoggerFactory.getLogger(DocumentHandshakeInterceptor.class);

  private final CollabAuthGateway gateway;

  public DocumentHandshakeInterceptor(CollabAuthGateway gateway) {
    this.gateway = gateway;
  }

  @Override
  public boolean beforeHandshake(
      ServerHttpRequest request,
      ServerHttpResponse response,
      WebSocketHandler wsHandler,
      Map<String, Object> attributes) {

    URI uri = request.getURI();

    UUID documentId = parseDocumentId(uri.getPath());
    if (documentId == null) {
      return reject(response, HttpStatus.BAD_REQUEST, "documentId galat hai");
    }

    // Browser WebSocket mein Authorization header nahi bhej sakta, isliye token query mein aata hai
    String token = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("token");
    if (token == null || token.isBlank()) {
      return reject(response, HttpStatus.UNAUTHORIZED, "token nahi mila");
    }

    Optional<WsUser> user = gateway.authenticate(token);
    if (user.isEmpty()) {
      return reject(response, HttpStatus.UNAUTHORIZED, "token invalid ya expire");
    }

    Optional<Access> access = gateway.accessFor(user.get().id(), documentId);
    if (access.isEmpty()) {
      // REST API ki tarah 404: document ke existence ka pata nahi chalna chahiye
      return reject(response, HttpStatus.NOT_FOUND, "document nahi mila ya access nahi hai");
    }

    attributes.put(WsAttributes.USER, user.get());
    attributes.put(WsAttributes.DOCUMENT_ID, documentId);
    attributes.put(WsAttributes.ACCESS, access.get());
    return true;
  }

  @Override
  public void afterHandshake(
      ServerHttpRequest request,
      ServerHttpResponse response,
      WebSocketHandler wsHandler,
      Exception exception) {
    // kuch nahi karna
  }

  private static UUID parseDocumentId(String path) {
    if (path == null) {
      return null;
    }
    String last = path.substring(path.lastIndexOf('/') + 1);
    try {
      return UUID.fromString(last);
    } catch (IllegalArgumentException e) {
      return null;
    }
  }

  private static boolean reject(ServerHttpResponse response, HttpStatus status, String reason) {
    log.debug("WebSocket handshake reject: {} ({})", status, reason);
    response.setStatusCode(status);
    return false;
  }
}
