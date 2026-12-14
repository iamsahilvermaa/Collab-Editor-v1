package com.collab.auth.dto;

import com.collab.auth.validation.StrongPassword;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;

/** Profile, password, 2FA aur email verification ke request/response shapes. */
public final class AccountDtos {

  private AccountDtos() {}

  public record UpdateProfileRequest(@NotBlank @Size(min = 2, max = 50) String displayName) {}

  public record ChangePasswordRequest(
      @NotBlank String currentPassword,
      @NotBlank @Size(min = 8, max = 72) @StrongPassword String newPassword) {}

  public record TwoFactorSetupResponse(String secret, String otpauthUrl) {}

  public record TwoFactorEnableRequest(@NotBlank String code) {}

  public record TwoFactorEnableResponse(List<String> backupCodes) {}

  public record TwoFactorDisableRequest(@NotBlank String password, @NotBlank String code) {}

  public record VerifyEmailRequest(
      @NotBlank @Email @Size(max = 255) String email,
      @NotBlank @jakarta.validation.constraints.Pattern(regexp = "[0-9]{6}") String code,
      @NotBlank @Size(min = 8, max = 72) @StrongPassword String password) {}

  public record ResendVerificationRequest(@NotBlank @Email @Size(max = 255) String email) {}

  public record StartRecoveryRequest(
      @NotBlank @Email @Size(max = 255) String email,
      @NotBlank @Size(max = 72) String password,
      @Size(max = 64) String code) {}

  public record ConfirmRecoveryRequest(@NotBlank @Size(max = 128) String token) {}

  public record ForgotEmailRequest(@NotBlank @Email @Size(max = 255) String email) {}
}
