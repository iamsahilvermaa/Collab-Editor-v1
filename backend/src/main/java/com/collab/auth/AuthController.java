package com.collab.auth;

import com.collab.auth.dto.AccountDtos.ChangePasswordRequest;
import com.collab.auth.dto.AccountDtos.ConfirmRecoveryRequest;
import com.collab.auth.dto.AccountDtos.ForgotEmailRequest;
import com.collab.auth.dto.AccountDtos.ResendVerificationRequest;
import com.collab.auth.dto.AccountDtos.StartRecoveryRequest;
import com.collab.auth.dto.AccountDtos.TwoFactorDisableRequest;
import com.collab.auth.dto.AccountDtos.TwoFactorEnableRequest;
import com.collab.auth.dto.AccountDtos.TwoFactorEnableResponse;
import com.collab.auth.dto.AccountDtos.TwoFactorSetupResponse;
import com.collab.auth.dto.AccountDtos.UpdateProfileRequest;
import com.collab.auth.dto.AccountDtos.VerifyEmailRequest;
import com.collab.auth.dto.AuthResponse;
import com.collab.auth.dto.LoginRequest;
import com.collab.auth.dto.SignupRequest;
import com.collab.auth.dto.UserResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  private final AuthService authService;

  public AuthController(AuthService authService) {
    this.authService = authService;
  }

  @PostMapping("/signup")
  @ResponseStatus(HttpStatus.CREATED)
  public AuthResponse signup(@Valid @RequestBody SignupRequest request) {
    return authService.signup(request);
  }

  @PostMapping("/login")
  public AuthResponse login(@Valid @RequestBody LoginRequest request) {
    return authService.login(request);
  }

  @GetMapping("/me")
  public UserResponse me(@AuthenticationPrincipal AuthUser user) {
    return authService.getUser(user);
  }

  // ---- profile ----

  @PutMapping("/me")
  public UserResponse updateMe(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody UpdateProfileRequest request) {
    return authService.updateProfile(user, request.displayName());
  }

  @PostMapping("/password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void changePassword(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody ChangePasswordRequest request) {
    authService.changePassword(user, request.currentPassword(), request.newPassword());
  }

  // ---- two-step verification ----

  @PostMapping("/2fa/setup")
  public TwoFactorSetupResponse twoFactorSetup(@AuthenticationPrincipal AuthUser user) {
    return authService.twoFactorSetup(user);
  }

  @PostMapping("/2fa/enable")
  public TwoFactorEnableResponse twoFactorEnable(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody TwoFactorEnableRequest request) {
    return authService.twoFactorEnable(user, request.code());
  }

  @PostMapping("/2fa/disable")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void twoFactorDisable(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody TwoFactorDisableRequest request) {
    authService.twoFactorDisable(user, request.password(), request.code());
  }

  // ---- email verification (without login) ----

  @PostMapping("/verify-email")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void verifyEmail(@Valid @RequestBody VerifyEmailRequest request) {
    authService.verifyEmail(request.email(), request.code(), request.password());
  }

  @PostMapping("/resend-verification")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void resendVerification(@Valid @RequestBody ResendVerificationRequest request) {
    authService.resendVerification(request.email());
  }

  @PostMapping("/forgot-password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void forgotPassword(@Valid @RequestBody ResendVerificationRequest request) {
    authService.forgotPassword(request.email());
  }

  @PostMapping("/reset-password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void resetPassword(@Valid @RequestBody VerifyEmailRequest request) {
    authService.resetPassword(request.email(), request.code(), request.password());
  }

  @PostMapping("/recovery-email/start")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void startRecovery(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody StartRecoveryRequest request) {
    authService.startRecoveryEmail(user, request.email(), request.password(), request.code());
  }

  @PostMapping("/recovery-email/confirm")
  public UserResponse confirmRecovery(
      @AuthenticationPrincipal AuthUser user, @Valid @RequestBody ConfirmRecoveryRequest request) {
    return authService.confirmRecoveryEmail(user, request.token());
  }

  @PostMapping("/forgot-email")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void forgotEmail(@Valid @RequestBody ForgotEmailRequest request) {
    authService.forgotEmail(request.email());
  }
}
