package com.collab.auth;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

import com.collab.auth.dto.LoginRequest;
import com.collab.auth.dto.SignupRequest;
import com.collab.user.User;
import com.collab.user.UserRepository;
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
  private final EmailOtpService otp = mock(EmailOtpService.class);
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
            users, passwords, jwt, mail, new EmailPolicy("gmail.com", false), true, otp);
    user = new User(email, "Test user", "hash");
    ReflectionTestUtils.setField(user, "id", id);
  }

  @Test
  void signupReturnsNoTokenAndSendsCode() {
    when(users.saveAndFlush(any(User.class)))
        .thenAnswer(
            i -> {
              User u = i.getArgument(0);
              ReflectionTestUtils.setField(u, "id", id);
              return u;
            });
    when(otp.issue(id, EmailOtpService.Purpose.VERIFY)).thenReturn("123456");
    var result = service.signup(new SignupRequest(email, "Test user", "Secret@123"));
    assertThat(result.token()).isNull();
    assertThat(result.user().emailVerified()).isFalse();
    verify(mail).sendVerification(email, "123456");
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
    verifyNoInteractions(jwt, otp);
  }

  @Test
  void verifiedLoginDoesNotSendMail() {
    user.setEmailVerified(true);
    when(users.findByEmail(email)).thenReturn(Optional.of(user));
    when(jwt.generateToken(id, email, 0)).thenReturn("signed-token");
    assertThat(service.login(new LoginRequest(email, "Secret@123")).token())
        .isEqualTo("signed-token");
    verifyNoInteractions(otp);
    verify(mail, never()).sendVerification(anyString(), anyString());
    verify(mail, never()).sendPasswordReset(anyString(), anyString());
  }

  @Test
  void validCodeActivatesWithoutJwt() {
    when(users.findByEmail(email)).thenReturn(Optional.of(user));
    when(otp.complete(id, EmailOtpService.Purpose.VERIFY, "123456", "NewSecret@123"))
        .thenReturn(true);
    service.verifyEmail(email, "123456", "NewSecret@123");
    verifyNoInteractions(jwt);
  }

  @Test
  void wrongCodeRejected() {
    when(users.findByEmail(email)).thenReturn(Optional.of(user));
    assertThatThrownBy(() -> service.verifyEmail(email, "123456", "NewSecret@123"))
        .isInstanceOf(AuthFailureException.class);
    verifyNoInteractions(jwt);
  }

  @Test
  void passwordResetUsesSeparatePurpose() {
    user.setEmailVerified(true);
    when(users.findByEmail(email)).thenReturn(Optional.of(user));
    when(otp.issue(id, EmailOtpService.Purpose.RESET)).thenReturn("123456");
    service.forgotPassword(email);
    verify(mail).sendPasswordReset(email, "123456");
    when(otp.complete(id, EmailOtpService.Purpose.RESET, "123456", "NewSecret@123"))
        .thenReturn(true);
    service.resetPassword(email, "123456", "NewSecret@123");
    verifyNoInteractions(jwt);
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
