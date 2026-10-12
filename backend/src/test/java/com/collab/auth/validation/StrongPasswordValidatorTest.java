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
    assertFalse(StrongPasswordValidator.isStrong("secret123")); // symbol nahi
    assertFalse(StrongPasswordValidator.isStrong("Secret@abc")); // number nahi
    assertFalse(StrongPasswordValidator.isStrong("12345678@#")); // letter nahi
    assertFalse(StrongPasswordValidator.isStrong("abcdefgh")); // sirf letters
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
