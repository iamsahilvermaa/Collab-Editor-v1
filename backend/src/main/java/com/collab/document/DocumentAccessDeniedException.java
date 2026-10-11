package com.collab.document;

/** Document dikhta hai par ye kaam karne ka haq nahi (jaise viewer edit kare). */
public class DocumentAccessDeniedException extends RuntimeException {

  public DocumentAccessDeniedException(String message) {
    super(message);
  }
}
