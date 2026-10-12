package com.collab.auth.dto;

import jakarta.validation.constraints.NotBlank;

/** {@code code}: 2FA chalu ho to authenticator ka 6 digit code (ya backup code). */
public record LoginRequest(@NotBlank String email, @NotBlank String password, String code) {

  public LoginRequest(String email, String password) {
    this(email, password, null);
  }
}
