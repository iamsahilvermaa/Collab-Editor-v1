package com.collab.auth;

public class EmailAlreadyUsedException extends RuntimeException {

  public EmailAlreadyUsedException() {
    super("Ye email pehle se registered hai");
  }
}
