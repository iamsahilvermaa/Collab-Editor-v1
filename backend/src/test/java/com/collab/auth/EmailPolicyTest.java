package com.collab.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class EmailPolicyTest {

  private final EmailPolicy gmailOnly = new EmailPolicy("gmail.com,googlemail.com", false);

  @Test
  void gmailDotsPlusTagAndGooglemailBecomeOneAddress() {
    assertEquals("sahilkumar@gmail.com", EmailPolicy.canonical(" Sahil.Kumar+news@GMAIL.com "));
    assertEquals("sahilkumar@gmail.com", EmailPolicy.canonical("sahilkumar@googlemail.com"));
  }

  @Test
  void otherDomainsKeepDotsButAreLowercased() {
    assertEquals("a.b@corp.in", EmailPolicy.canonical("A.B@Corp.in"));
  }

  @Test
  void validGmailPasses() {
    assertNull(gmailOnly.problem("sahil.kumar@gmail.com"));
  }

  @Test
  void nonGoogleDomainIsRejected() {
    assertEquals("EMAIL_DOMAIN_NOT_ALLOWED", gmailOnly.problem("sahil123@yahoo.com"));
  }

  @Test
  void impossibleGmailAddressesAreRejected() {
    assertEquals("EMAIL_INVALID", gmailOnly.problem("ab@gmail.com")); // 6 se kam
    assertEquals("EMAIL_INVALID", gmailOnly.problem("sahil..k@gmail.com"));
    assertEquals("EMAIL_INVALID", gmailOnly.problem("sahil_kumar@gmail.com")); // underscore nahi
    assertEquals("EMAIL_INVALID", gmailOnly.problem("no-at-sign"));
  }

  @Test
  void emptyAllowListAcceptsAnyDomainWhenMxCheckIsOff() {
    assertNull(new EmailPolicy("", false).problem("someone@company.in"));
  }
}
