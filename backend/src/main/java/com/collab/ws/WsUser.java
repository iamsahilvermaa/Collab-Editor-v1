package com.collab.ws;

import java.time.Instant;
import java.util.UUID;

/**
 * Minimal user info for a WebSocket connection.
 *
 * @param tokenExpiresAt when the JWT expires. After this, the connection is closed. If null, no
 *     expiry check.
 */
public record WsUser(UUID id, String displayName, Instant tokenExpiresAt) {

  public WsUser(UUID id, String displayName) {
    this(id, displayName, null);
  }
}
