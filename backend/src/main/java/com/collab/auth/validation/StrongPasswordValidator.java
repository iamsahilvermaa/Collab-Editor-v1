package com.collab.auth.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;
import java.nio.charset.StandardCharsets;

public class StrongPasswordValidator implements ConstraintValidator<StrongPassword, String> {

  static final int MIN_LENGTH = 8;
  // BCrypt only reads the first 72 bytes (emoji/Hindi letters take more than one byte each)
  static final int MAX_BYTES = 72;

  @Override
  public boolean isValid(String password, ConstraintValidatorContext context) {
    // Empty/null is caught by @NotBlank, so no error here
    return password == null || password.isBlank() || isStrong(password);
  }

  // Hindi matras like "ा" are part of the letter, not a symbol
  private static boolean isMark(int cp) {
    int t = Character.getType(cp);
    return t == Character.NON_SPACING_MARK
        || t == Character.COMBINING_SPACING_MARK
        || t == Character.ENCLOSING_MARK;
  }

  public static boolean isStrong(String password) {
    if (password == null || password.length() < MIN_LENGTH) {
      return false;
    }
    if (password.getBytes(StandardCharsets.UTF_8).length > MAX_BYTES) {
      return false;
    }
    boolean letter = false;
    boolean digit = false;
    boolean symbol = false;
    for (int i = 0; i < password.length(); ) {
      int cp = password.codePointAt(i);
      i += Character.charCount(cp);
      if (Character.isLetter(cp) || isMark(cp)) {
        letter = true;
      } else if (Character.isDigit(cp)) {
        digit = true;
      } else if (!Character.isWhitespace(cp)) {
        symbol = true;
      }
    }
    return letter && digit && symbol;
  }
}
