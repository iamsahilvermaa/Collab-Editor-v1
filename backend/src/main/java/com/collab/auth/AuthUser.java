package com.collab.auth;

import java.time.Instant;
import java.util.UUID;

/**
 * Identity of the logged-in user, obtained from the token (no DB lookup needed per request).
 *
 * @param expiresAt when the token expires (to close the WebSocket then). Unknown means null.
 */
public record AuthUser(UUID id, String email, Instant expiresAt) {

  public AuthUser(UUID id, String email) {
    this(id, email, null);
  }
}
