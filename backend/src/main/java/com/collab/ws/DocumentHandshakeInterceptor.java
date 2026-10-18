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
 * Check BEFORE the connection opens: is the token valid? Is there access to this document? On
 * failure, the handshake is rejected with an HTTP error.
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
      return reject(response, HttpStatus.BAD_REQUEST, "Invalid document ID");
    }

    // A browser WebSocket cannot send an Authorization header, so the token comes in the query
    // string
    String token = UriComponentsBuilder.fromUri(uri).build().getQueryParams().getFirst("token");
    if (token == null || token.isBlank()) {
      return reject(response, HttpStatus.UNAUTHORIZED, "token missing");
    }

    Optional<WsUser> user = gateway.authenticate(token);
    if (user.isEmpty()) {
      return reject(response, HttpStatus.UNAUTHORIZED, "token invalid or expired");
    }

    Optional<Access> access = gateway.accessFor(user.get().id(), documentId);
    if (access.isEmpty()) {
      // Like the REST API, 404: the document's existence should not be revealed
      return reject(response, HttpStatus.NOT_FOUND, "document not found or no access");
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
    // nothing to do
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
