package com.collab.ws;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.security.Principal;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.http.HttpHeaders;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketExtension;
import org.springframework.web.socket.WebSocketMessage;
import org.springframework.web.socket.WebSocketSession;

/**
 * Step 9: owner server par ek "nakli" session, jo kisi doosre server ke asli user ka pratinidhi
 * hai. Handler ise bilkul normal session ki tarah use karta hai (join, op, presence, role check,
 * rate limit sab same), bas {@code sendMessage} socket ki jagah Redis se us server ko bhej deta hai
 * jahan user ka asli socket hai.
 */
public final class RemoteWebSocketSession implements WebSocketSession {

  private final ClusterCoordinator coordinator;
  private final String originNode;
  private final String originSessionId;
  private final String id;
  private final Map<String, Object> attributes;
  private final AtomicBoolean open = new AtomicBoolean(true);

  RemoteWebSocketSession(
      ClusterCoordinator coordinator,
      String originNode,
      String originSessionId,
      Map<String, Object> attributes) {
    this.coordinator = coordinator;
    this.originNode = originNode;
    this.originSessionId = originSessionId;
    // Alag servers ke socket ids takra sakte hain (Tomcat 0, 1, 2... deta hai), isliye node ka
    // naam saath
    this.id = originNode + ":" + originSessionId;
    this.attributes = attributes;
  }

  String originNode() {
    return originNode;
  }

  String originSessionId() {
    return originSessionId;
  }

  /** Kuch bheje bina bas band mark karo (follower ne khud disconnect bataya). */
  void markClosed() {
    open.set(false);
  }

  /**
   * Ek hi node ke kai sessions ko ek hi Redis message mein bhejo (fan-out sasta rakhne ke liye).
   */
  static void sendBatch(List<RemoteWebSocketSession> sessions, String json) {
    RemoteWebSocketSession first = sessions.get(0);
    List<String> ids =
        sessions.stream().filter(s -> s.open.get()).map(s -> s.originSessionId).toList();
    if (!ids.isEmpty()) {
      first.coordinator.sendToSessions(first.originNode, ids, json);
    }
  }

  @Override
  public String getId() {
    return id;
  }

  @Override
  public URI getUri() {
    return null;
  }

  @Override
  public HttpHeaders getHandshakeHeaders() {
    return new HttpHeaders();
  }

  @Override
  public Map<String, Object> getAttributes() {
    return attributes;
  }

  @Override
  public Principal getPrincipal() {
    return null;
  }

  @Override
  public InetSocketAddress getLocalAddress() {
    return null;
  }

  @Override
  public InetSocketAddress getRemoteAddress() {
    return null;
  }

  @Override
  public String getAcceptedProtocol() {
    return null;
  }

  @Override
  public void setTextMessageSizeLimit(int messageSizeLimit) {
    // asli socket follower par hai, wahan limit lagti hai
  }

  @Override
  public int getTextMessageSizeLimit() {
    return 64 * 1024;
  }

  @Override
  public void setBinaryMessageSizeLimit(int messageSizeLimit) {
    // binary messages use nahi hote
  }

  @Override
  public int getBinaryMessageSizeLimit() {
    return 0;
  }

  @Override
  public List<WebSocketExtension> getExtensions() {
    return List.of();
  }

  @Override
  public void sendMessage(WebSocketMessage<?> message) throws IOException {
    if (!open.get()) {
      return;
    }
    if (message instanceof TextMessage text) {
      coordinator.sendToSessions(originNode, List.of(originSessionId), text.getPayload());
    }
  }

  @Override
  public boolean isOpen() {
    return open.get();
  }

  @Override
  public void close() throws IOException {
    close(CloseStatus.NORMAL);
  }

  @Override
  public void close(CloseStatus status) throws IOException {
    if (open.compareAndSet(true, false)) {
      coordinator.closeRemote(this, status);
    }
  }
}
