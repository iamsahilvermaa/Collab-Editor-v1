package com.collab.auth.dto;

import com.collab.user.User;
import java.util.UUID;

public record UserResponse(
    UUID id, String email, String displayName, boolean emailVerified, boolean totpEnabled) {

  public UserResponse(UUID id, String email, String displayName) {
    this(id, email, displayName, true, false);
  }

  public static UserResponse from(User user) {
    return new UserResponse(
        user.getId(),
        user.getEmail(),
        user.getDisplayName(),
        user.isEmailVerified(),
        user.isTotpEnabled());
  }
}
