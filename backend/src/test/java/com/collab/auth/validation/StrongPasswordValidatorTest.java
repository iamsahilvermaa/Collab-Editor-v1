package com.collab.auth.validation;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class StrongPasswordValidatorTest {

  @Test
  void letterNumberSymbolPasses() {
    assertTrue(StrongPasswordValidator.isStrong("Secret@123"));
    assertTrue(StrongPasswordValidator.isStrong("abc123!x"));
  }

  @Test
  void missingAnyOneKindFails() {
    assertFalse(StrongPasswordValidator.isStrong("secret123")); // no symbol
    assertFalse(StrongPasswordValidator.isStrong("Secret@abc")); // no number
    assertFalse(StrongPasswordValidator.isStrong("12345678@#")); // no letter
    assertFalse(StrongPasswordValidator.isStrong("abcdefgh")); // letters only
  }

  @Test
  void spaceAloneIsNotASymbol() {
    assertFalse(StrongPasswordValidator.isStrong("abc 1234 xyz"));
  }

  @Test
  void tooShortOrOver72BytesFails() {
    assertFalse(StrongPasswordValidator.isStrong("a1@bcd")); // 6 chars
    assertFalse(StrongPasswordValidator.isStrong("a1@" + "x".repeat(70))); // 73 bytes
    assertTrue(StrongPasswordValidator.isStrong("a1@" + "x".repeat(69))); // 72 bytes
  }
}
