package com.collab.document;

/** Document hai hi nahi, ya is user ko dikhna hi nahi chahiye (dono case mein 404). */
public class DocumentNotFoundException extends RuntimeException {

  public DocumentNotFoundException() {
    super("Document nahi mila");
  }

  public DocumentNotFoundException(String message) {
    super(message);
  }
}
