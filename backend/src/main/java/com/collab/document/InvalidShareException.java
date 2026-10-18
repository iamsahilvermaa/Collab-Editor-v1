package com.collab.document;

/** The share request itself is invalid (e.g. sharing with the owner). */
public class InvalidShareException extends RuntimeException {

  public InvalidShareException(String message) {
    super(message);
  }
}
