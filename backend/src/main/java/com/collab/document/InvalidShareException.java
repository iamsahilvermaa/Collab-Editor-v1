package com.collab.document;

/** Share ka request hi galat hai (jaise owner ko hi share karna). */
public class InvalidShareException extends RuntimeException {

  public InvalidShareException(String message) {
    super(message);
  }
}
