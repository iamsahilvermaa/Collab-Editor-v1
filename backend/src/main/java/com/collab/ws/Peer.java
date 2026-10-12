package com.collab.ws;

import com.collab.document.Access;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.WebSocketSessionDecorator;

/**
 * Ek connected session: kaun hai, kaun se document mein hai, aur kya kar sakta hai.
 *
 * <p>Step 7: {@code access} badal sakta hai (owner role badle to), isliye ye ab record nahi, class
 * hai. Har peer ka apna rate limiter bhi hai.
 */
public final class Peer {

  private final WebSocketSession session;
  private final WsUser user;
  private final UUID documentId;
  private final MessageRateLimiter limiter;
  private final AtomicInteger violations = new AtomicInteger();
  private volatile Access access;

  public Peer(
      WebSocketSession session,
      WsUser user,
      UUID documentId,
      Access access,
      MessageRateLimiter limiter) {
    this.session = session;
    this.user = user;
    this.documentId = documentId;
    this.access = access;
    this.limiter = limiter;
  }

  public WebSocketSession session() {
    return session;
  }

  public WsUser user() {
    return user;
  }

  public UUID documentId() {
    return documentId;
  }

  public Access access() {
    return access;
  }

  void setAccess(Access access) {
    this.access = access;
  }

  MessageRateLimiter limiter() {
    return limiter;
  }

  /** Lagataar kitne messages reject hue (ye wala milakar). */
  int recordViolation() {
    return violations.incrementAndGet();
  }

  void clearViolations() {
    violations.set(0);
  }

  boolean tokenExpired(Instant now) {
    Instant expiresAt = user.tokenExpiresAt();
    return expiresAt != null && !now.isBefore(expiresAt);
  }

  public String sessionId() {
    return session.getId();
  }

  /** Step 9: ye user kisi doosre server se juda hai to uska nakli session, warna null. */
  RemoteWebSocketSession remote() {
    WebSocketSession s = session;
    if (s instanceof WebSocketSessionDecorator decorator) {
      s = decorator.getLastSession();
    }
    return s instanceof RemoteWebSocketSession r ? r : null;
  }

  public PeerInfo info() {
    return new PeerInfo(user.id(), user.displayName(), access);
  }
}
