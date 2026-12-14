package com.collab.auth;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Optional;
import java.util.UUID;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

  /** For local development only. In production, ProductionSafetyCheck prevents startup. */
  public static final String DEV_DEFAULT_SECRET =
      "dev-only-secret-change-me-in-production-0123456789";

  private static final int MIN_SECRET_BYTES = 32;

  private final SecretKey key;
  private final Duration expiry;

  public JwtService(
      @Value("${app.jwt.secret:" + DEV_DEFAULT_SECRET + "}") String secret,
      @Value("${app.jwt.expiration-minutes:60}") long expirationMinutes) {
    byte[] bytes = secret.getBytes(StandardCharsets.UTF_8);
    if (bytes.length < MIN_SECRET_BYTES) {
      throw new IllegalStateException(
          "JWT secret must be at least " + MIN_SECRET_BYTES + " characters");
    }
    this.key = Keys.hmacShaKeyFor(bytes);
    this.expiry = Duration.ofMinutes(expirationMinutes);
  }

  public String generateToken(UUID userId, String email) {
    return generateToken(userId, email, 0);
  }

  public String generateToken(UUID userId, String email, long authVersion) {
    Instant now = Instant.now();
    return Jwts.builder()
        .subject(userId.toString())
        .claim("email", email)
        .claim("emailProofVersion", 2)
        .claim("authVersion", authVersion)
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plus(expiry)))
        .signWith(key)
        .compact();
  }

  /** Returns the user if the token is valid and not expired, otherwise empty. */
  public Optional<AuthUser> parse(String token) {
    try {
      Claims claims = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
      if (!Integer.valueOf(2).equals(claims.get("emailProofVersion", Integer.class)))
        return Optional.empty();
      Date exp = claims.getExpiration();
      Object rawVersion = claims.get("authVersion");
      if (rawVersion != null && !(rawVersion instanceof Number)) return Optional.empty();
      Number version = (Number) rawVersion;
      return Optional.of(
          new AuthUser(
              UUID.fromString(claims.getSubject()),
              claims.get("email", String.class),
              exp == null ? null : exp.toInstant(),
              version == null ? 0 : version.longValue()));
    } catch (JwtException | IllegalArgumentException e) {
      return Optional.empty();
    }
  }

  public long expiresInSeconds() {
    return expiry.toSeconds();
  }
}
