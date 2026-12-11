package com.collab.user;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface UserRepository extends JpaRepository<User, UUID> {

  Optional<User> findByEmail(String email);

  boolean existsByEmail(String email);

  Optional<User> findByVerifyTokenHash(String verifyTokenHash);

  List<User> findTop10ByRecoveryEmailAndEmailVerifiedTrueOrderByCreatedAtAsc(String recoveryEmail);

  @Transactional
  @Modifying(clearAutomatically = true)
  @Query(
      "update User u set u.emailVerified = true, u.passwordHash = :password, u.verifyTokenHash = null, u.verifyExpiresAt = null where u.id = :id and u.emailVerified = false and u.verifyTokenHash = :hash and u.verifyExpiresAt > :now")
  int activateEmail(
      @Param("id") UUID id,
      @Param("hash") String hash,
      @Param("now") Instant now,
      @Param("password") String password);

  @Transactional
  @Modifying(clearAutomatically = true)
  @Query(
      "update User u set u.verifyTokenHash = :hash, u.verifyExpiresAt = :expiry, u.verifySentAt = :now where u.id = :id and u.emailVerified = false and (u.verifySentAt is null or u.verifySentAt <= :cutoff)")
  int refreshVerification(
      @Param("id") UUID id,
      @Param("hash") String hash,
      @Param("expiry") Instant expiry,
      @Param("now") Instant now,
      @Param("cutoff") Instant cutoff);

  @Transactional
  @Modifying(clearAutomatically = true)
  @Query(
      "update User u set u.pendingRecoveryEmail = :email, u.recoveryTokenHash = :hash, u.recoveryExpiresAt = :expiry, u.recoverySentAt = :now where u.id = :id and u.emailVerified = true and (u.recoverySentAt is null or u.recoverySentAt <= :cutoff)")
  int beginRecovery(
      @Param("id") UUID id,
      @Param("email") String email,
      @Param("hash") String hash,
      @Param("expiry") Instant expiry,
      @Param("now") Instant now,
      @Param("cutoff") Instant cutoff);

  @Transactional
  @Modifying(clearAutomatically = true)
  @Query(
      "update User u set u.recoveryEmail = u.pendingRecoveryEmail, u.pendingRecoveryEmail = null, u.recoveryTokenHash = null, u.recoveryExpiresAt = null where u.id = :id and u.emailVerified = true and u.pendingRecoveryEmail is not null and u.recoveryTokenHash = :hash and u.recoveryExpiresAt > :now")
  int confirmRecovery(@Param("id") UUID id, @Param("hash") String hash, @Param("now") Instant now);

  @Transactional
  @Modifying(clearAutomatically = true)
  @Query(
      "update User u set u.recoveryReminderAt = :now where u.id = :id and u.emailVerified = true and u.recoveryEmail = :email and (u.recoveryReminderAt is null or u.recoveryReminderAt <= :cutoff)")
  int claimRecoveryReminder(
      @Param("id") UUID id,
      @Param("email") String email,
      @Param("now") Instant now,
      @Param("cutoff") Instant cutoff);
}
