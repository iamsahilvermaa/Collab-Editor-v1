package com.collab.auth;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.UUID;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

  private static final String SECRET = "test-secret-test-secret-test-secret-123";

  @Test
  void tokenRoundTripGivesBackSameUser() {
    var service = new JwtService(SECRET, 60);
    UUID id = UUID.randomUUID();

    String token = service.generateToken(id, "sahil@example.com");
    var parsed = service.parse(token);

    assertTrue(parsed.isPresent());
    assertEquals(id, parsed.get().id());
    assertEquals("sahil@example.com", parsed.get().email());
  }

  @Test
  void garbageTokenIsRejected() {
    var service = new JwtService(SECRET, 60);
    assertTrue(service.parse("not.a.jwt").isEmpty());
  }

  @Test
  void tokenSignedWithOtherSecretIsRejected() {
    var other = new JwtService("another-secret-another-secret-12345678", 60);
    var service = new JwtService(SECRET, 60);

    String token = other.generateToken(UUID.randomUUID(), "x@example.com");

    assertTrue(service.parse(token).isEmpty());
  }

  @Test
  void expiredTokenIsRejected() {
    var service = new JwtService(SECRET, -1);
    String token = service.generateToken(UUID.randomUUID(), "x@example.com");
    assertTrue(service.parse(token).isEmpty());
  }

  @Test
  void shortSecretIsNotAllowed() {
    assertThrows(IllegalStateException.class, () -> new JwtService("too-short", 60));
  }
}
