package com.collab.document;

public class VersionConflictException extends RuntimeException {

  public VersionConflictException() {
    super("Document kisi aur ne badal diya hai, naya version lekar dobara try karo");
  }
}
