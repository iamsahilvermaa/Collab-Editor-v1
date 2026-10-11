package com.collab.auth;

import com.collab.auth.dto.AuthResponse;
import com.collab.auth.dto.LoginRequest;
import com.collab.auth.dto.SignupRequest;
import com.collab.auth.dto.UserResponse;
import com.collab.user.User;
import com.collab.user.UserRepository;
import java.util.Locale;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

  // Email na milne par bhi hash check hota hai (timing se email ka pata na chale)
  private final String dummyHash;

  private final UserRepository users;
  private final PasswordEncoder passwordEncoder;
  private final JwtService jwtService;

  public AuthService(UserRepository users, PasswordEncoder passwordEncoder, JwtService jwtService) {
    this.users = users;
    this.passwordEncoder = passwordEncoder;
    this.jwtService = jwtService;
    this.dummyHash = passwordEncoder.encode("dummy-password-for-timing");
  }

  public AuthResponse signup(SignupRequest request) {
    String email = normalize(request.email());
    if (users.existsByEmail(email)) {
      throw new EmailAlreadyUsedException();
    }
    User user =
        new User(email, request.displayName().trim(), passwordEncoder.encode(request.password()));
    try {
      user = users.saveAndFlush(user);
    } catch (DataIntegrityViolationException e) {
      // Do log ek saath same email se signup karein to unique index yahan pakad leta hai
      throw new EmailAlreadyUsedException();
    }
    return toResponse(user);
  }

  public AuthResponse login(LoginRequest request) {
    User user = users.findByEmail(normalize(request.email())).orElse(null);
    String hash = user != null ? user.getPasswordHash() : dummyHash;
    boolean matches = passwordEncoder.matches(request.password(), hash);
    if (user == null || !matches) {
      throw new InvalidCredentialsException();
    }
    return toResponse(user);
  }

  public UserResponse getUser(AuthUser authUser) {
    return users
        .findById(authUser.id())
        .map(UserResponse::from)
        .orElseThrow(InvalidCredentialsException::new);
  }

  private AuthResponse toResponse(User user) {
    String token = jwtService.generateToken(user.getId(), user.getEmail());
    return AuthResponse.bearer(token, jwtService.expiresInSeconds(), UserResponse.from(user));
  }

  private static String normalize(String email) {
    return email.trim().toLowerCase(Locale.ROOT);
  }
}
