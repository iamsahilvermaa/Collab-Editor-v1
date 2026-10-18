package com.collab.document;

public class MemberUserNotFoundException extends RuntimeException {

  public MemberUserNotFoundException() {
    super("No user found for this email");
  }
}
