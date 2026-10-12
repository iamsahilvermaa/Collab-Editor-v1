package com.collab.auth;

import org.springframework.http.HttpStatus;

/**
 * Auth ka koi bhi "saaf wajah wala" fail: HTTP status + machine-readable code (frontend isi code se
 * decide karta hai ki kya dikhana hai, jaise TOTP_REQUIRED, EMAIL_NOT_VERIFIED).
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
