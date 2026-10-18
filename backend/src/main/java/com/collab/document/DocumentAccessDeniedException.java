package com.collab.document;

/**
 * The document is visible but the user has no right to perform this action (e.g. a viewer editing).
 */
public class DocumentAccessDeniedException extends RuntimeException {

  public DocumentAccessDeniedException(String message) {
    super(message);
  }
}
