package com.collab.auth;

/** Email SMTP se bhej nahi paye (galat password, server band, timeout...). */
public class MailDeliveryException extends RuntimeException {

  public MailDeliveryException(String message, Throwable cause) {
    super(message, cause);
  }
}
