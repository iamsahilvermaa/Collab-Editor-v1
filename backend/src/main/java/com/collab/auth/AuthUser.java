package com.collab.auth;

import java.time.Instant;
import java.util.UUID;

/**
 * Logged-in user ki pehchaan, token se nikalti hai (har request par DB nahi jaana padta).
 *
 * @param expiresAt token kab expire hota hai (WebSocket ko tab band karne ke liye). Nahi pata to
 *     null.
 */
public record AuthUser(UUID id, String email, Instant expiresAt) {

  public AuthUser(UUID id, String email) {
    this(id, email, null);
  }
}
