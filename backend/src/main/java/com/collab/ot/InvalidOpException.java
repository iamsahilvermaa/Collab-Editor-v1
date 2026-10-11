package com.collab.ot;

/** Galat op: negative position, document ke bahar, ya galat revision. */
public class InvalidOpException extends RuntimeException {

  public InvalidOpException(String message) {
    super(message);
  }
}
