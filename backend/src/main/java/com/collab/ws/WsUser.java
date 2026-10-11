package com.collab.ws;

import java.time.Instant;
import java.util.UUID;

/**
 * WebSocket connection ke liye user ki minimal info.
 *
 * @param tokenExpiresAt JWT kab expire hota hai. Is waqt ke baad connection band kar diya jata hai.
 *     null ho to expiry check nahi hota.
 */
public record WsUser(UUID id, String displayName, Instant tokenExpiresAt) {

  public WsUser(UUID id, String displayName) {
    this(id, displayName, null);
  }
}
