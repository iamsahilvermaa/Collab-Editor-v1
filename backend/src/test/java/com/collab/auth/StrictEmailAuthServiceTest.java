package com.collab.auth;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.collab.auth.dto.LoginRequest;
import com.collab.auth.dto.SignupRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

class StrictEmailAuthServiceTest {
  private final UserRepository users = mock(UserRepository.class);
  private final PasswordEncoder passwords = mock(PasswordEncoder.class);
  private final JwtService jwt = mock(JwtService.class);
  private final MailService mail = mock(MailService.class);
  private final String email = "testuser@gmail.com";
  private final UUID id = UUID.randomUUID();
  private AuthService service;
  private User user;

  @BeforeEach
  void setup() {
    when(passwords.encode(anyString())).thenReturn("hash");
    when(passwords.matches("Secret@123", "hash")).thenReturn(true);
    when(mail.isConfigured()).thenReturn(true);
    service =
        new AuthService(
            users,
            passwords,
            jwt,
            mail,
            new EmailPolicy("gmail.com", false),
            true,
            "http://localhost:8080",
            Duration.ofHours(24),
            Duration.ofMinutes(1));
    user = new User(email, "Test user", "hash");
    ReflectionTestUtils.setField(user, "id", id);
  }

  @Test
  void signupReturnsNoTokenAndSendsLink() {
    when(users.saveAndFlush(any(User.class)))
        .thenAnswer(
            i -> {
              User u = i.getArgument(0);
              ReflectionTestUtils.setField(u, "id", id);
              return u;
            });
    var result = service.signup(new SignupRequest(email, "Test user", "Secret@123"));
    assertThat(result.token()).isNull();
    assertThat(result.user().emailVerified()).isFalse();
    verify(mail).sendVerification(eq(email), contains("#verify="));
    verifyNoInteractions(jwt);
  }

  @Test
  void missingSmtpDoesNotCreateAccount() {
    when(mail.isConfigured()).thenReturn(false);
    assertThatThrownBy(() -> service.signup(new SignupRequest(email, "Test user", "Secret@123")))
        .isInstanceOf(AuthFailureException.class);
    verify(users, never()).saveAndFlush(any());
  }

  @Test
  void unverifiedLoginRejectedDespiteCorrectPassword() {
    when(users.findByEmail(email)).thenReturn(Optional.of(user));
    assertThatThrownBy(() -> service.login(new LoginRequest(email, "Secret@123")))
        .isInstanceOf(AuthFailureException.class);
    verifyNoInteractions(jwt);
  }

  @Test
  void validTokenActivatesAtomicallyWithoutJwt() {
    String hash = AuthService.sha256("token");
    user.setVerification(hash, Instant.now().plusSeconds(60), Instant.now());
    when(users.findByVerifyTokenHash(hash)).thenReturn(Optional.of(user));
    when(users.activateEmail(eq(id), eq(hash), any(Instant.class), eq("hash"))).thenReturn(1);
    service.verifyEmail("token", "NewSecret@123");
    verify(users).activateEmail(eq(id), eq(hash), any(Instant.class), eq("hash"));
    verifyNoInteractions(jwt);
  }

  @Test
  void consumedOrExpiredTokenRejected() {
    String hash = AuthService.sha256("token");
    user.setVerification(hash, Instant.now().minusSeconds(1), Instant.now());
    when(users.findByVerifyTokenHash(hash)).thenReturn(Optional.of(user));
    assertThatThrownBy(() -> service.verifyEmail("token", "NewSecret@123"))
        .isInstanceOf(AuthFailureException.class);
    verify(users, never()).activateEmail(any(), any(), any(), any());
  }

  @Test
  void reminderGoesOnlyToVerifiedRecoveryAddress() {
    String recovery = "recovery@gmail.com";
    when(users.findTop10ByRecoveryEmailAndEmailVerifiedTrueOrderByCreatedAtAsc(recovery))
        .thenReturn(List.of(user));
    when(users.claimRecoveryReminder(eq(id), eq(recovery), any(), any())).thenReturn(1);
    service.forgotEmail(recovery);
    verify(mail).sendEmailReminder(recovery, email);
    verifyNoInteractions(jwt);
  }
}
