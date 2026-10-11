package com.collab.auth;

public class InvalidCredentialsException extends RuntimeException {

  public InvalidCredentialsException() {
    super("Email ya password galat hai");
  }
}
