package com.collab.user;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "users")
public class User {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(nullable = false, unique = true)
  private String email;

  @Column(name = "display_name", nullable = false)
  private String displayName;

  @Column(name = "password_hash", nullable = false)
  private String passwordHash;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt = Instant.now();

  // ---- Batch 2: email verification ----
  @Column(name = "email_verified", nullable = false)
  private boolean emailVerified = false;

  @Column(name = "verify_token_hash")
  private String verifyTokenHash;

  @Column(name = "verify_expires_at")
  private Instant verifyExpiresAt;

  @Column(name = "verify_sent_at")
  private Instant verifySentAt;

  @Column(name = "recovery_email")
  private String recoveryEmail;

  @Column(name = "pending_recovery_email")
  private String pendingRecoveryEmail;

  @Column(name = "recovery_token_hash")
  private String recoveryTokenHash;

  @Column(name = "recovery_expires_at")
  private Instant recoveryExpiresAt;

  @Column(name = "recovery_sent_at")
  private Instant recoverySentAt;

  @Column(name = "recovery_reminder_at")
  private Instant recoveryReminderAt;

  public String getRecoveryEmail() {
    return recoveryEmail;
  }

  // ---- Batch 2: two-step verification ----
  @Column(name = "totp_secret")
  private String totpSecret;

  @Column(name = "totp_enabled", nullable = false)
  private boolean totpEnabled = false;

  @Column(name = "backup_code_hashes")
  private String backupCodeHashes;

  @Column(name = "auth_version", nullable = false)
  private long authVersion;

  public long getAuthVersion() {
    return authVersion;
  }

  protected User() {}

  public User(String email, String displayName, String passwordHash) {
    this.email = email;
    this.displayName = displayName;
    this.passwordHash = passwordHash;
  }

  public UUID getId() {
    return id;
  }

  public String getEmail() {
    return email;
  }

  public String getDisplayName() {
    return displayName;
  }

  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public String getPasswordHash() {
    return passwordHash;
  }

  public void setPasswordHash(String passwordHash) {
    this.passwordHash = passwordHash;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public boolean isEmailVerified() {
    return emailVerified;
  }

  public void setEmailVerified(boolean emailVerified) {
    this.emailVerified = emailVerified;
  }

  public String getVerifyTokenHash() {
    return verifyTokenHash;
  }

  public Instant getVerifyExpiresAt() {
    return verifyExpiresAt;
  }

  public Instant getVerifySentAt() {
    return verifySentAt;
  }

  /** New verification token (only the hash is stored). */
  public void setVerification(String tokenHash, Instant expiresAt, Instant sentAt) {
    this.verifyTokenHash = tokenHash;
    this.verifyExpiresAt = expiresAt;
    this.verifySentAt = sentAt;
  }

  public void clearVerificationToken() {
    this.verifyTokenHash = null;
    this.verifyExpiresAt = null;
  }

  public String getTotpSecret() {
    return totpSecret;
  }

  public void setTotpSecret(String totpSecret) {
    this.totpSecret = totpSecret;
  }

  public boolean isTotpEnabled() {
    return totpEnabled;
  }

  public void setTotpEnabled(boolean totpEnabled) {
    this.totpEnabled = totpEnabled;
  }

  public String getBackupCodeHashes() {
    return backupCodeHashes;
  }

  public void setBackupCodeHashes(String backupCodeHashes) {
    this.backupCodeHashes = backupCodeHashes;
  }
}
