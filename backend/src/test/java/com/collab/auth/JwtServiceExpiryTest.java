package com.collab.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class JwtServiceExpiryTest {

  private static final String SECRET = "test-secret-test-secret-test-secret-123";

  @Test
  void parsedUserCarriesTokenExpiry() {
    var service = new JwtService(SECRET, 60);
    Instant before = Instant.now();

    var parsed = service.parse(service.generateToken(UUID.randomUUID(), "a@example.com"));

    assertThat(parsed).isPresent();
    Instant expiresAt = parsed.get().expiresAt();
    assertThat(expiresAt).isNotNull();
    // JWT exp second tak round hota hai, isliye thoda gap allowed
    assertThat(Duration.between(before, expiresAt))
        .isBetween(Duration.ofMinutes(59), Duration.ofMinutes(61));
  }

  @Test
  void devDefaultSecretConstantIsLongEnoughToStart() {
    // In dev, the app should start without a secret set
    new JwtService(JwtService.DEV_DEFAULT_SECRET, 60);
  }
}
