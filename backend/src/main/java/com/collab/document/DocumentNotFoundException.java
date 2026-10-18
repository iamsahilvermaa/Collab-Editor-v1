package com.collab.document;

/** The document does not exist, or should not be visible to this user (both cases return 404). */
public class DocumentNotFoundException extends RuntimeException {

  public DocumentNotFoundException() {
    super("Document not found");
  }

  public DocumentNotFoundException(String message) {
    super(message);
  }
}
