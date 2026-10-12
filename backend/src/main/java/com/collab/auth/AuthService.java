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
  // Backup codes mein confusing letters (l, o, i, 0, 1) nahi
  private static final String BACKUP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
  private static final int BACKUP_CODE_COUNT = 8;
  private static final int BACKUP_CODE_LENGTH = 10;
  private static final int MAX_CODE_FAILS = 5;
  private static final long LOCK_MILLIS = 5 * 60 * 1000L;

  // Email na milne par bhi hash check hota hai (timing se email ka pata na chale)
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

  /** 2FA code galat dene ki ginti. Memory mein hai, to har server ka apna hisaab (simple rakha). */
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
          "Temporary email allowed nahi hai, apna asli email use karo");
    }
    User existing = findExisting(request.email());
    if (existing != null) {
      // Verify na hua account email ko hamesha ke liye "gher" na le: asli malik dobara signup
      // karke naya link pa sakta hai (naya password bhi isi se set hota hai).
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
      // Do log ek saath same email se signup karein to unique index yahan pakad leta hai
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
      // Password sahi tha, to ye asli malik hai: naya link khud bhej do (1 minute mein ek hi baar)
      sendFreshLink(user);
      throw new AuthFailureException(
          HttpStatus.FORBIDDEN,
          "EMAIL_NOT_VERIFIED",
          "Pehle apna email verify karo. Inbox (aur Spam) mein bheja gaya link kholo.");
    }
    if (user.isTotpEnabled()) {
      String code = request.code();
      if (code == null || code.isBlank()) {
        throw new AuthFailureException(
            HttpStatus.UNAUTHORIZED,
            "TOTP_REQUIRED",
            "Authenticator app ka 6 digit code (ya backup code) chahiye");
      }
      if (!checkSecondFactor(user, code)) {
        throw new AuthFailureException(
            HttpStatus.UNAUTHORIZED, "TOTP_INVALID", "Code galat hai ya expire ho gaya");
      }
    }
    return toResponse(user);
  }

  public UserResponse getUser(AuthUser authUser) {
    return UserResponse.from(load(authUser));
  }

  // ---------- email verification ----------

  /** Link se aaya token sahi hai to email verified, aur seedha login. */
  public AuthResponse verifyEmail(String token) {
    User user =
        users
            .findByVerifyTokenHash(sha256(token.trim()))
            .orElseThrow(
                () ->
                    new AuthFailureException(
                        HttpStatus.BAD_REQUEST, "TOKEN_INVALID", "Link galat ya purana hai"));
    if (user.getVerifyExpiresAt() == null || user.getVerifyExpiresAt().isBefore(Instant.now())) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOKEN_INVALID", "Link expire ho gaya, naya link mangao");
    }
    user.setEmailVerified(true);
    user.clearVerificationToken();
    users.save(user);
    return toResponse(user);
  }

  /** Hamesha chupchap khatam (email se account ka pata na chale). 1 minute mein ek hi baar. */
  public void resendVerification(String rawEmail) {
    User user = findExisting(rawEmail);
    if (user == null || user.isEmailVerified()) {
      return;
    }
    sendFreshLink(user);
  }

  /** Naya token bana kar mail karo. 1 minute ke andar dobara nahi. Fail hone par chup rehta hai. */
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
      // Yahan chupchap rehna zaroori hai (warna pata chalega ki ye email registered hai)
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
          HttpStatus.BAD_REQUEST, "WRONG_PASSWORD", "Abhi wala password galat hai");
    }
    user.setPasswordHash(passwordEncoder.encode(newPassword));
    users.save(user);
  }

  // ---------- two-step verification ----------

  /** Naya secret banao (abhi on nahi hota, pehle code se confirm karna padta hai). */
  public TwoFactorSetupResponse twoFactorSetup(AuthUser authUser) {
    User user = load(authUser);
    if (user.isTotpEnabled()) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_ALREADY_ON", "Two-step verification pehle se chalu hai");
    }
    String secret = Totp.newSecret();
    user.setTotpSecret(secret);
    users.save(user);
    return new TwoFactorSetupResponse(secret, Totp.otpauthUrl(ISSUER, user.getEmail(), secret));
  }

  /** Authenticator ka pehla code sahi to 2FA on, aur backup codes (sirf ek baar dikhte hain). */
  public TwoFactorEnableResponse twoFactorEnable(AuthUser authUser, String code) {
    User user = load(authUser);
    if (user.isTotpEnabled()) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_ALREADY_ON", "Two-step verification pehle se chalu hai");
    }
    if (user.getTotpSecret() == null) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_NOT_STARTED", "Pehle setup shuru karo");
    }
    checkNotLocked(user.getId());
    if (!Totp.verify(user.getTotpSecret(), code, Instant.now().getEpochSecond())) {
      recordCodeFailure(user.getId());
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "TOTP_INVALID", "Code galat hai, dobara try karo");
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
          HttpStatus.BAD_REQUEST, "TOTP_NOT_ON", "Two-step verification chalu hi nahi hai");
    }
    if (!passwordEncoder.matches(password, user.getPasswordHash())) {
      throw new AuthFailureException(
          HttpStatus.BAD_REQUEST, "WRONG_PASSWORD", "Password galat hai");
    }
    if (!checkSecondFactor(user, code)) {
      throw new AuthFailureException(
          HttpStatus.UNAUTHORIZED, "TOTP_INVALID", "Code galat hai ya expire ho gaya");
    }
    user.setTotpEnabled(false);
    user.setTotpSecret(null);
    user.setBackupCodeHashes(null);
    users.save(user);
  }

  // ---------- helpers ----------

  /** Step 1: domain allow-list, format aur (gair-Gmail ke liye) MX check. */
  private void checkEmailAllowed(String rawEmail) {
    String problem = emailPolicy.problem(rawEmail);
    if (problem == null) {
      return;
    }
    String message =
        switch (problem) {
          case "EMAIL_DOMAIN_NOT_ALLOWED" ->
              "Sirf ye email chalenge: " + emailPolicy.allowedDomainsText();
          case "EMAIL_NOT_REAL" -> "Is email ka domain asli nahi lagta, sahi email daalo";
          default -> "Email sahi nahi hai (Gmail mein 6 se 30 letters/numbers chahiye)";
        };
    throw new AuthFailureException(HttpStatus.BAD_REQUEST, problem, message);
  }

  /** Pehle canonical shakal se dhundo, na mile to purane (dots wale) accounts ke liye lowercase. */
  private User findExisting(String rawEmail) {
    return users
        .findByEmail(normalize(rawEmail))
        .or(() -> users.findByEmail(EmailPolicy.lowerOnly(rawEmail)))
        .orElse(null);
  }

  /**
   * Account ban chuka hota hai; email na jaye to user ko saaf bolo aur "dobara bhejo" ka rasta do.
   */
  private void sendVerificationOrFail(String email, String token) {
    try {
      mail.sendVerification(email, verifyLink(token));
    } catch (MailDeliveryException e) {
      throw new AuthFailureException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "MAIL_SEND_FAILED",
          "Account ban gaya par verification email nahi ja paya. Thodi der baad \"Send the link"
              + " again\" dabao.");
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

  /** Backup code ek hi baar chalta hai: sahi nikla to list se hata do. */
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
          "Bahut zyada galat code. 5 minute baad dobara try karo");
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
      throw new IllegalStateException("SHA-256 nahi mila", e);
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
