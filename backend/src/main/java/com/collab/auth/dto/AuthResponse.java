package com.collab.auth.dto;

public record AuthResponse(
    String token, String tokenType, long expiresInSeconds, UserResponse user) {

  public static AuthResponse bearer(String token, long expiresInSeconds, UserResponse user) {
    return new AuthResponse(token, "Bearer", expiresInSeconds, user);
  }

  /** Token is not issued until email is verified. */
  public static AuthResponse pendingVerification(UserResponse user) {
    return new AuthResponse(null, "Bearer", 0, user);
  }
}
