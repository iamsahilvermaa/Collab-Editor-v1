package com.collab.auth.dto;

import com.collab.auth.validation.StrongPassword;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SignupRequest(
    @NotBlank @Email @Size(max = 255) String email,
    @NotBlank @Size(min = 2, max = 50) String displayName,
    // BCrypt only uses the first 72 bytes, so max 72
    @NotBlank @Size(min = 8, max = 72) @StrongPassword String password) {}
