package com.collab.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

/** RFC 6238 ke official test vectors (SHA-1, key "12345678901234567890"), last 6 digits. */
class TotpTest {

  private static final byte[] KEY = "12345678901234567890".getBytes(StandardCharsets.US_ASCII);

  @Test
  void matchesRfc6238Vectors() {
    assertThat(Totp.codeAt(KEY, 59L)).isEqualTo("287082");
    assertThat(Totp.codeAt(KEY, 1111111109L)).isEqualTo("081804");
    assertThat(Totp.codeAt(KEY, 1111111111L)).isEqualTo("050471");
    assertThat(Totp.codeAt(KEY, 1234567890L)).isEqualTo("005924");
    assertThat(Totp.codeAt(KEY, 2000000000L)).isEqualTo("279037");
  }

  @Test
  void base32RoundTrips() {
    String secret = Totp.base32Encode(KEY);
    assertThat(secret).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    assertThat(Totp.base32Decode(secret)).isEqualTo(KEY);
  }

  @Test
  void acceptsOneStepOfClockDriftButNotMore() {
    String secret = Totp.base32Encode(KEY);
    assertThat(Totp.verify(secret, "287082", 59L)).isTrue();
    assertThat(Totp.verify(secret, "287082", 59L + 30)).isTrue();
    assertThat(Totp.verify(secret, "287082", 59L - 30)).isTrue();
    assertThat(Totp.verify(secret, "287082", 59L + 95)).isFalse();
  }

  @Test
  void rejectsMalformedCodes() {
    String secret = Totp.base32Encode(KEY);
    assertThat(Totp.verify(secret, null, 59L)).isFalse();
    assertThat(Totp.verify(secret, "12345", 59L)).isFalse();
    assertThat(Totp.verify(secret, "abcdef", 59L)).isFalse();
    assertThat(Totp.verify(secret, "287 082", 59L)).isTrue(); // spaces chalte hain
  }

  @Test
  void newSecretIsValidBase32OfRightSize() {
    String secret = Totp.newSecret();
    assertThat(secret).hasSize(32).matches("[A-Z2-7]+");
    assertThat(Totp.base32Decode(secret)).hasSize(20);
  }

  @Test
  void otpauthUrlIsEncoded() {
    String url = Totp.otpauthUrl("Collab Editor", "a@b.com", "ABC");
    assertThat(url).startsWith("otpauth://totp/Collab%20Editor:a%40b.com?secret=ABC");
  }
}
