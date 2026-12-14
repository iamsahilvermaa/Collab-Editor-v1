package com.collab.auth;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Persistent, purpose-bound OTPs. Serializes issue/consume operations per account. */
@Service
public class EmailOtpService {
  public enum Purpose {
    VERIFY,
    RESET
  }

  private static final SecureRandom RANDOM = new SecureRandom();
  private final JdbcTemplate db;
  private final PasswordEncoder passwords;
  private final byte[] key;

  public EmailOtpService(
      JdbcTemplate db,
      PasswordEncoder passwords,
      @Value("${app.jwt.secret:" + JwtService.DEV_DEFAULT_SECRET + "}") String secret) {
    this.db = db;
    this.passwords = passwords;
    this.key = secret.getBytes(StandardCharsets.UTF_8);
  }

  private record Challenge(
      String hash,
      Instant expiry,
      Instant sent,
      int attempts,
      Instant window,
      int sends,
      boolean consumed) {}

  private boolean lockAccount(UUID id, Purpose purpose) {
    var rows =
        db.query(
            "SELECT email_verified FROM users WHERE id = ? FOR UPDATE",
            (rs, n) -> rs.getBoolean(1),
            id);
    return !rows.isEmpty() && rows.getFirst() == (purpose == Purpose.RESET);
  }

  private Challenge find(UUID id, Purpose purpose) {
    var rows =
        db.query(
            """
        SELECT code_hash, expires_at, sent_at, attempts, window_started, sends, consumed
        FROM email_otp_challenges WHERE user_id = ? AND purpose = ?
        """,
            (rs, n) ->
                new Challenge(
                    rs.getString(1),
                    rs.getTimestamp(2).toInstant(),
                    rs.getTimestamp(3).toInstant(),
                    rs.getInt(4),
                    rs.getTimestamp(5).toInstant(),
                    rs.getInt(6),
                    rs.getBoolean(7)),
            id,
            purpose.name());
    return rows.isEmpty() ? null : rows.getFirst();
  }

  /** Returns null if the account is ineligible or the resend limit has been reached. */
  @Transactional
  public String issue(UUID id, Purpose purpose) {
    if (!lockAccount(id, purpose)) return null;
    Instant now = Instant.now();
    Challenge old = find(id, purpose);
    if (old != null && old.sent().plusSeconds(60).isAfter(now)) return null;
    boolean sameWindow = old != null && old.window().plusSeconds(3600).isAfter(now);
    if (sameWindow && old.sends() >= 5) return null;
    String code = String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
    db.update(
        """
        INSERT INTO email_otp_challenges
        (user_id, purpose, code_hash, expires_at, sent_at, attempts, window_started, sends, consumed)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?, FALSE)
        ON CONFLICT (user_id, purpose) DO UPDATE SET code_hash = EXCLUDED.code_hash,
          expires_at = EXCLUDED.expires_at, sent_at = EXCLUDED.sent_at, attempts = 0,
          window_started = EXCLUDED.window_started, sends = EXCLUDED.sends, consumed = FALSE
        """,
        id,
        purpose.name(),
        hash(id, purpose, code),
        Timestamp.from(now.plusSeconds(300)),
        Timestamp.from(now),
        Timestamp.from(sameWindow ? old.window() : now),
        sameWindow ? old.sends() + 1 : 1);
    return code;
  }

  /** Wrong attempts are committed; successful code consumption and password update are atomic. */
  @Transactional
  public boolean complete(UUID id, Purpose purpose, String code, String password) {
    if (!lockAccount(id, purpose)) return false;
    Challenge current = find(id, purpose);
    if (current == null
        || current.consumed()
        || current.attempts() >= 5
        || !current.expiry().isAfter(Instant.now())) return false;
    if (!MessageDigest.isEqual(
        current.hash().getBytes(StandardCharsets.US_ASCII),
        hash(id, purpose, code).getBytes(StandardCharsets.US_ASCII))) {
      db.update(
          "UPDATE email_otp_challenges SET attempts = attempts + 1 WHERE user_id = ? AND purpose = ?",
          id,
          purpose.name());
      return false;
    }
    String encoded = passwords.encode(password);
    db.update(
        """
        UPDATE users SET password_hash = ?, email_verified = TRUE, auth_version = auth_version + 1,
        verify_token_hash = NULL, verify_expires_at = NULL WHERE id = ?
        """,
        encoded,
        id);
    db.update(
        "UPDATE email_otp_challenges SET consumed = TRUE WHERE user_id = ? AND purpose = ?",
        id,
        purpose.name());
    return true;
  }

  private String hash(UUID id, Purpose purpose, String code) {
    try {
      Mac mac = Mac.getInstance("HmacSHA256");
      mac.init(new SecretKeySpec(key, "HmacSHA256"));
      return HexFormat.of()
          .formatHex(
              mac.doFinal(
                  ("codocs-email-otp:v1:" + id + ":" + purpose.name() + ":" + code)
                      .getBytes(StandardCharsets.UTF_8)));
    } catch (java.security.GeneralSecurityException e) {
      throw new IllegalStateException("OTP hashing unavailable", e);
    }
  }
}
