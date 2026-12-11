package com.collab.auth;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.collab.auth.dto.AuthResponse;
import com.collab.auth.dto.UserResponse;
import com.collab.config.SecurityConfig;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AuthController.class)
@Import(SecurityConfig.class)
class AuthControllerTest {

  private static final UUID ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

  @Autowired MockMvc mockMvc;

  @MockitoBean AuthService authService;
  @MockitoBean JwtService jwtService;
  @MockitoBean com.collab.user.UserRepository users;

  @Test
  void signupWithValidInputReturns201WithoutToken() throws Exception {
    var user = new UserResponse(ID, "sahil@example.com", "Sahil");
    when(authService.signup(any()))
        .thenReturn(
            AuthResponse.pendingVerification(
                new UserResponse(ID, user.email(), user.displayName(), false, false)));

    mockMvc
        .perform(
            post("/api/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"sahil@example.com","displayName":"Sahil","password":"Secret@123"}
                    """))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.token").doesNotExist())
        .andExpect(jsonPath("$.user.emailVerified").value(false))
        .andExpect(jsonPath("$.tokenType").value("Bearer"))
        .andExpect(jsonPath("$.user.email").value("sahil@example.com"));
  }

  @Test
  void signupWithBadInputReturns400WithFieldErrors() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"not-an-email","displayName":"S","password":"short"}
                    """))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.details.email").exists())
        .andExpect(jsonPath("$.details.displayName").exists())
        .andExpect(jsonPath("$.details.password").exists());
  }

  @Test
  void signupWithExistingEmailReturns409() throws Exception {
    when(authService.signup(any())).thenThrow(new EmailAlreadyUsedException());

    mockMvc
        .perform(
            post("/api/auth/signup")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"sahil@example.com","displayName":"Sahil","password":"Secret@123"}
                    """))
        .andExpect(status().isConflict());
  }

  @Test
  void loginWithWrongPasswordReturns401() throws Exception {
    when(authService.login(any())).thenThrow(new InvalidCredentialsException());

    mockMvc
        .perform(
            post("/api/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email":"sahil@example.com","password":"wrong-password"}
                    """))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void meWithoutTokenReturns401() throws Exception {
    mockMvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized());
  }

  @Test
  void meWithInvalidTokenReturns401() throws Exception {
    when(jwtService.parse("bad")).thenReturn(Optional.empty());

    mockMvc
        .perform(get("/api/auth/me").header("Authorization", "Bearer bad"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void meWithValidTokenReturnsUser() throws Exception {
    var authUser = new AuthUser(ID, "sahil@example.com");
    when(jwtService.parse("good")).thenReturn(Optional.of(authUser));
    var verified = new com.collab.user.User(authUser.email(), "Test", "hash");
    verified.setEmailVerified(true);
    when(users.findById(authUser.id())).thenReturn(Optional.of(verified));
    when(authService.getUser(authUser))
        .thenReturn(new UserResponse(ID, "sahil@example.com", "Sahil"));

    mockMvc
        .perform(get("/api/auth/me").header("Authorization", "Bearer good"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value("sahil@example.com"))
        .andExpect(jsonPath("$.displayName").value("Sahil"));
  }

  @Test
  void verifyEmailWithoutPasswordRejected() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/verify-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\":\"some-token\"}"))
        .andExpect(status().isBadRequest());
  }

  @Test
  void forgotEmailDoesNotReturnAccountIdentity() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/forgot-email")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"recovery@example.com\"}"))
        .andExpect(status().isNoContent());
  }

  @Test
  void unverifiedUserCannotUseExistingJwt() throws Exception {
    when(jwtService.parse("good")).thenReturn(Optional.of(new AuthUser(ID, "sahil@example.com")));
    when(users.findById(ID))
        .thenReturn(Optional.of(new com.collab.user.User("sahil@example.com", "Test", "hash")));
    mockMvc
        .perform(get("/api/auth/me").header("Authorization", "Bearer good"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void recoverySetupRequiresLogin() throws Exception {
    mockMvc
        .perform(
            post("/api/auth/recovery-email/start")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\":\"recovery@example.com\",\"password\":\"Secret@123\"}"))
        .andExpect(status().isUnauthorized());
  }
}
