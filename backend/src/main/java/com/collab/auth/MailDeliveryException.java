package com.collab.auth;

/** Email could not be sent via SMTP (wrong password, server down, timeout...). */
public class MailDeliveryException extends RuntimeException {

  public MailDeliveryException(String message, Throwable cause) {
    super(message, cause);
  }
}
