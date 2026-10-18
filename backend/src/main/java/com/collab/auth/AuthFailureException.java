package com.collab.auth;

import org.springframework.http.HttpStatus;

/**
 * Auth failure with a "clear reason": HTTP status + machine-readable code (the frontend decides
 * what to show from this code, e.g. TOTP_REQUIRED, EMAIL_NOT_VERIFIED).
 */
public class AuthFailureException extends RuntimeException {

  private final HttpStatus status;
  private final String code;

  public AuthFailureException(HttpStatus status, String code, String message) {
    super(message);
    this.status = status;
    this.code = code;
  }

  public HttpStatus status() {
    return status;
  }

  public String code() {
    return code;
  }
}
