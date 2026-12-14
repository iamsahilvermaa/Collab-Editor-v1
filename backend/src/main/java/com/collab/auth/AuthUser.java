package com.collab.auth;

import java.time.Instant;
import java.util.UUID;

/**
 * Identity obtained from a signed token; REST and WebSocket authentication check verification in
 * the database.
 *
 * @param expiresAt when the token expires (to close the WebSocket then). Unknown means null.
 */
public record AuthUser(UUID id, String email, Instant expiresAt, long authVersion) {

  public AuthUser(UUID id, String email, Instant expiresAt) {
    this(id, email, expiresAt, 0);
  }

  public AuthUser(UUID id, String email) {
    this(id, email, null);
  }
}
