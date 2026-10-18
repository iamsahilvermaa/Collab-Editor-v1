package com.collab.auth;

import java.util.Locale;
import java.util.Set;

/**
 * List of temporary / disposable email services. Signup goes through this to block fake accounts.
 * The list is small (most common ones); email verification is the real block.
 */
public final class DisposableEmails {

  private static final Set<String> DOMAINS =
      Set.of(
          "mailinator.com",
          "guerrillamail.com",
          "guerrillamail.net",
          "guerrillamail.org",
          "guerrillamailblock.com",
          "sharklasers.com",
          "grr.la",
          "10minutemail.com",
          "10minutemail.net",
          "20minutemail.com",
          "tempmail.com",
          "temp-mail.org",
          "temp-mail.io",
          "tempmailo.com",
          "tempail.com",
          "yopmail.com",
          "yopmail.net",
          "trashmail.com",
          "trashmail.net",
          "throwawaymail.com",
          "getnada.com",
          "nada.email",
          "dispostable.com",
          "maildrop.cc",
          "fakeinbox.com",
          "mailnesia.com",
          "mintemail.com",
          "moakt.com",
          "mohmal.com",
          "emailondeck.com",
          "burnermail.io",
          "spamgourmet.com",
          "mytemp.email",
          "tmail.ws",
          "tmpmail.org",
          "tmpmail.net",
          "discard.email",
          "mailcatch.com",
          "inboxkitten.com",
          "harakirimail.com",
          "33mail.com");

  private DisposableEmails() {}

  public static boolean isDisposable(String email) {
    int at = email.lastIndexOf('@');
    if (at < 0) {
      return false;
    }
    String domain = email.substring(at + 1).trim().toLowerCase(Locale.ROOT);
    // also catch subdomains like sub.mailinator.com
    while (true) {
      if (DOMAINS.contains(domain)) {
        return true;
      }
      int dot = domain.indexOf('.');
      if (dot < 0 || domain.indexOf('.', dot + 1) < 0) {
        return false;
      }
      domain = domain.substring(dot + 1);
    }
  }
}
