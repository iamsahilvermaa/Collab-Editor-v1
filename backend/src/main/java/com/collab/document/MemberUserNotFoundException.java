package com.collab.document;

public class MemberUserNotFoundException extends RuntimeException {

  public MemberUserNotFoundException() {
    super("Is email ka koi user nahi mila");
  }
}
