package com.collab.auth;

import com.collab.auth.dto.AccountDtos.TwoFactorEnableResponse;
import com.collab.auth.dto.AccountDtos.TwoFactorSetupResponse;
import com.collab.auth.dto.AuthResponse;
import com.collab.auth.dto.LoginRequest;
import com.collab.auth.dto.SignupRequest;
import com.collab.auth.dto.UserResponse;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

  private static final SecureRandom RANDOM = new SecureRandom();
  private static final String ISSUER = "Collab Editor";
  // Backup codes do not have confusing letters (l, o, i, 0, 1)
  private static final String BACKUP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
  private static final int BACKUP_CODE_COUNT = 8;
  private static final int BACKUP_CODE_LENGTH = 10;
  private static final int MAX_CODE_FAILS = 5;
  private static final long LOCK_MILLIS = 5 * 60 * 1000L;

  // Hash check happens even if email not found (so email cannot be guessed from timing)
  private final String dummyHash;

  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;
  private final MailService mail;
  private final EmailPolicy emailPolicy;
  private final boolean requireVerifiedEmail;
  private final boolean blockDisposableEmails;
  private final String baseUrl;
  private final Duration verifyTtl;
  private final Duration resendGap;

  /** Counts wrong 2FA codes. Kept in memory, so each server has its own tally (kept simple). */
  private final ConcurrentMap<UUID, Attempts> codeAttempts = new ConcurrentHashMap<>();

  private static final class Attempts {
    int fails;
    long lockedUntil;
  }

  public AuthService(
      UserRepository users,
      PasswordEncoder passwordEncoder,
      JwtService jwtService,
      MailService mail,
      EmailPolicy emailPolicy,
      @Value("${collab.auth.require-email-verification:false}") boolean requireVerifiedEmail,
      @Value("${collab.auth.block-disposable-emails:true}") boolean blockDisposableEmails,
      @Value("${app.base-url:http://localhost:8080}") String baseUrl,
      @Value("${collab.auth.verify-ttl:24h}") Duration verifyTtl,
      @Value("${collab.auth.verify-resend-gap:60s}") Duration resendGap) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.mail = mail;
    this.emailPolicy = emailPolicy;
    this.requireVerifiedEmail = requireVerifiedEmail;
    this.blockDisposableEmails = blockDisposableEmails;
    this.baseUrl = baseUrl.endsWith("/") ? baseUrl.substring(0, baseUrl.length() - 1) : baseUrl;
    this.verifyTtl = verifyTtl;
    this.resendGap = resendGap;
    this.dummyHash = passwordEncoder.encode("dummy-password-for-timing");
  }

  // ---------- signup / login ----------

  public AuthResponse signup(SignupRequest request) {
    checkEmailAllowed(request.email());
    String email = normalize(request.email());
    if (blockDisposableEmails && DisposableEmails.isDisposable(email)) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST,
          "DISPOSABLE_EMAIL",
          "Temporary email not allowed; use your real email");
    }
    User existing = findExisting(request.email());
    if (existing != null) {
      // Do not permanently "capture" the email of an unverified account: the real owner can sign up
      // again to get a new link (new password also set this way).
      if (requireVerifiedEmail && !existing.isEmailVerified()) {
        return restartUnverified(existing, request);
      }
      throw new EmailAlreadyUsedException();
    }
    User user =
        new User(email, request.displayName().trim(), passwordEncoder.encode(request.password()));
    String token = null;
    if (requireVerifiedEmail) {
      user.setEmailVerified(false);
      token = issueVerification(user);
    }
    try {
      user = users.saveAndFlush(user);
    } catch (DataIntegrityViolationException e) {
      // If two people sign up with the same email at once, the unique index catches it here
      throw new EmailAlreadyUsedException();
    }
    if (requireVerifiedEmail) {
      sendVerificationOrFail(user.getEmail(), token);
      return AuthResponse.pendingVerification(UserResponse.from(user));
    }
    return toResponse(user);
  }

  public AuthResponse login(LoginRequest request) {
    User user = findExisting(request.email());
    String hash = user != null ? user.getPasswordHash() : dummyHash;
    boolean matches = passwordEncoder.matches(request.password(), hash);
    if (user == null || !matches) {
      throw new InvalidCredentialsException();
    }
    if (requireVerifiedEmail && !user.isEmailVerified()) {
      // Password was correct, so this is the real owner: send a new link directly (once per minute)
      sendFreshLink(user);
      throw new AuthFailureException(
          HttpStatus.FORBIDDEN,
          "EMAIL_NOT_VERIFIED",
          "Verify your email first. Open the link sent to your inbox (and Spam).");
    }
    if (user.isTotpEnabled()) {
      String code = request.code();
      if (code == null || code.isBlank()) {
        throw new AuthFailureException(
            HttpStatus.UNAUTHORIZED,
            "TOTP_REQUIRED",
            "6-digit code from the authenticator app (or a backup code) is required");
      }
      if (!checkSecondFactor(user, code)) {
        throw new AuthFailureException(
            HttpStatus.UNAUTHORIZED, "TOTP_INVALID", "Code is wrong or has expired");
      }
    }
    return toResponse(user);
  }

  public UserResponse getUser(AuthUser authUser) {
    return UserResponse.from(load(authUser));
  }

  // ---------- email verification ----------

  /** If the token from the link is valid, email is verified and the user is logged in directly. */
  public AuthResponse verifyEmail(String token) {
    User user =
        users
            .findByVerifyTokenHash(sha256(token.trim()))
            .orElseThrow(
                () ->
                    new AuthFailureException(
                        HttpStatus.BAD_REQUEST, "TOKEN_INVALID", "Link is invalid or old"));
    if (user.getVerifyExpiresAt() == null || user.getVerifyExpiresAt().isBefore(Instant.now())) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOKEN_INVALID", "Link has expired, request a new link");
    }
    user.setEmailVerified(true);
    user.clearVerificationToken();
    users.save(user);
    return toResponse(user);
  }

  /** Always completes silently (so email presence is not revealed). Once per minute. */
  public void resendVerification(String rawEmail) {
    User user = findExisting(rawEmail);
    if (user == null || user.isEmailVerified()) {
      return;
    }
    sendFreshLink(user);
  }

  /** Create a new token and mail it. Not again within 1 minute. On failure, stays silent. */
  private void sendFreshLink(User user) {
    Instant sent = user.getVerifySentAt();
    if (sent != null && sent.plus(resendGap).isAfter(Instant.now())) {
      return;
    }
    String token = issueVerification(user);
    users.save(user);
    try {
      mail.sendVerification(user.getEmail(), verifyLink(token));
    } catch (MailDeliveryException e) {
      // Must stay silent here (otherwise it would reveal that this email is registered)
    }
  }

  // ---------- profile ----------

  public UserResponse updateProfile(AuthUser authUser, String displayName) {
    User user = load(authUser);
    user.setDisplayName(displayName.trim());
    return UserResponse.from(users.save(user));
  }

  public void changePassword(AuthUser authUser, String currentPassword, String newPassword) {
    User user = load(authUser);
    if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "WRONG_PASSWORD", "Current password is wrong");
    }
    user.setPasswordHash(passwordEncoder.encode(newPassword));
    users.save(user);
  }

  // ---------- two-step verification ----------

  /** Create a new secret (2FA not on yet; must first confirm with a code). */
  public TwoFactorSetupResponse twoFactorSetup(AuthUser authUser) {
    User user = load(authUser);
    if (user.isTotpEnabled()) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_ALREADY_ON", "Two-step verification already on");
    }
    String secret = Totp.newSecret();
    user.setTotpSecret(secret);
    users.save(user);
    return new TwoFactorSetupResponse(secret, Totp.otpauthUrl(ISSUER, user.getEmail(), secret));
  }

  /**
   * If the authenticator's first code is correct, turn on 2FA and issue backup codes (shown only
   * once).
   */
  public TwoFactorEnableResponse twoFactorEnable(AuthUser authUser, String code) {
    User user = load(authUser);
    if (user.isTotpEnabled()) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_ALREADY_ON", "Two-step verification already on");
    }
    if (user.getTotpSecret() == null) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_NOT_STARTED", "Start setup first");
    }
    checkNotLocked(user.getId());
    if (!Totp.verify(user.getTotpSecret(), code, Instant.now().getEpochSecond())) {
      recordCodeFailure(user.getId());
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_INVALID", "Code is wrong, try again");
    }
    codeAttempts.remove(user.getId());
    List<String> codes = new ArrayList<>();
    List<String> hashes = new ArrayList<>();
    for (int i = 0; i < BACKUP_CODE_COUNT; i++) {
      String raw = randomBackupCode();
      hashes.add(sha256(raw));
      codes.add(raw.substring(0, 5) + "-" + raw.substring(5));
    }
    user.setTotpEnabled(true);
    user.setBackupCodeHashes(String.join(",", hashes));
    users.save(user);
    return new TwoFactorEnableResponse(codes);
  }

  public void twoFactorDisable(AuthUser authUser, String password, String code) {
    User user = load(authUser);
    if (!user.isTotpEnabled()) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_NOT_ON", "Two-step verification is not even on");
    }
    if (!passwordEncoder.matches(password, user.getPasswordHash())) {
      throw new AuthFailureException(HttpStatus.BAD_REQUEST, "WRONG_PASSWORD", "Password is wrong");
    }
    if (!checkSecondFactor(user, code)) {
      throw new AuthFailureException(
          HttpStatus.UNAUTHORIZED, "TOTP_INVALID", "Code is wrong or has expired");
    }
    user.setTotpEnabled(false);
    user.setTotpSecret(null);
    user.setBackupCodeHashes(null);
    users.save(user);
  }

  // ---------- helpers ----------

  /** Step 1: domain allow-list, format, and (for non-Gmail) MX check. */
  private void checkEmailAllowed(String rawEmail) {
    String problem = emailPolicy.problem(rawEmail);
    if (problem == null) {
      return;
    }
    String message =
        switch (problem) {
          case "EMAIL_DOMAIN_NOT_ALLOWED" ->
              "Only these emails are allowed: " + emailPolicy.allowedDomainsText();
          case "EMAIL_NOT_REAL" -> "This email's domain does not look real, enter a valid email";
          default -> "Email is invalid (Gmail needs 6 to 30 letters/numbers)";
        };
    throw new AuthFailureException(HttpStatus.BAD_REQUEST, problem, message);
  }

  /**
   * First search by canonical form, if not found then by lowercase for old (dot-containing)
   * accounts.
   */
  private User findExisting(String rawEmail) {
    return users
        .findByEmail(normalize(rawEmail))
        .or(() -> users.findByEmail(EmailPolicy.lowerOnly(rawEmail)))
        .orElse(null);
  }

  /** Account already created; if email fails, tell the user clearly and offer a "resend" path. */
  private void sendVerificationOrFail(String email, String token) {
    try {
      mail.sendVerification(email, verifyLink(token));
    } catch (MailDeliveryException e) {
      throw new AuthFailureException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "MAIL_SEND_FAILED",
          "Account created but the verification email could not be sent. Click \"Send the link again\""
              + " after a short while.");
    }
  }

  private AuthResponse restartUnverified(User user, SignupRequest request) {
    user.setDisplayName(request.displayName().trim());
    user.setPasswordHash(passwordEncoder.encode(request.password()));
    Instant sent = user.getVerifySentAt();
    boolean tooSoon = sent != null && sent.plus(resendGap).isAfter(Instant.now());
    String token = tooSoon ? null : issueVerification(user);
    users.save(user);
    if (token != null) {
      sendVerificationOrFail(user.getEmail(), token);
    }
    return AuthResponse.pendingVerification(UserResponse.from(user));
  }

  private boolean checkSecondFactor(User user, String rawCode) {
    checkNotLocked(user.getId());
    String code = rawCode.trim();
    boolean ok =
        (user.getTotpSecret() != null
                && Totp.verify(user.getTotpSecret(), code, Instant.now().getEpochSecond()))
            || consumeBackupCode(user, code);
    if (ok) {
      codeAttempts.remove(user.getId());
    } else {
      recordCodeFailure(user.getId());
    }
    return ok;
  }

  /** A backup code works only once: if correct, remove it from the list. */
  private boolean consumeBackupCode(User user, String code) {
    String stored = user.getBackupCodeHashes();
    if (stored == null || stored.isBlank()) {
      return false;
    }
    String normalized = code.toLowerCase(Locale.ROOT).replace("-", "").replace(" ", "");
    if (normalized.length() != BACKUP_CODE_LENGTH) {
      return false;
    }
    List<String> hashes = new ArrayList<>(Arrays.asList(stored.split(",")));
    boolean removed = hashes.remove(sha256(normalized));
    if (removed) {
      user.setBackupCodeHashes(String.join(",", hashes));
      users.save(user);
    }
    return removed;
  }

  private void checkNotLocked(UUID userId) {
    Attempts a = codeAttempts.get(userId);
    if (a != null && a.lockedUntil > System.currentTimeMillis()) {
      throw new AuthFailureException(
          HttpStatus.TOO_MANY_REQUESTS,
          "TOO_MANY_ATTEMPTS",
          "Too many wrong codes. Try again after 5 minutes");
    }
  }

  private void recordCodeFailure(UUID userId) {
    codeAttempts.compute(
        userId,
        (id, a) -> {
          Attempts next = a == null ? new Attempts() : a;
          next.fails++;
          if (next.fails >= MAX_CODE_FAILS) {
            next.fails = 0;
            next.lockedUntil = System.currentTimeMillis() + LOCK_MILLIS;
          }
          return next;
        });
  }

  private String issueVerification(User user) {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    Instant now = Instant.now();
    user.setVerification(sha256(token), now.plus(verifyTtl), now);
    return token;
  }

  private String verifyLink(String token) {
    return baseUrl + "/app/index.html?verify=" + token;
  }

  private static String randomBackupCode() {
    StringBuilder sb = new StringBuilder();
    for (int i = 0; i < BACKUP_CODE_LENGTH; i++) {
      sb.append(BACKUP_ALPHABET.charAt(RANDOM.nextInt(BACKUP_ALPHABET.length())));
    }
    return sb.toString();
  }

  private static String sha256(String text) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      return HexFormat.of().formatHex(digest.digest(text.getBytes(StandardCharsets.UTF_8)));
    } catch (NoSuchAlgorithmException e) {
      throw new IllegalStateException("SHA-256 not available", e);
    }
  }

  private User load(AuthUser authUser) {
    return users.findById(authUser.id()).orElseThrow(InvalidCredentialsException::new);
  }

  private AuthResponse toResponse(User user) {
    String token = jwtService.generateToken(user.getId(), user.getEmail());
    return AuthResponse.bearer(token, jwtService.expiresInSeconds(), UserResponse.from(user));
  }

  private static String normalize(String email) {
    return EmailPolicy.canonical(email);
  }
}
