package com.collab.config;

import com.collab.auth.JwtService;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Only in the {@code prod} profile: the app must not start with dangerous dev defaults.
 *
 * <p>How to run: {@code SPRING_PROFILES_ACTIVE=prod}, {@code APP_JWT_SECRET=<long random secret>},
 * {@code APP_WS_ALLOWED_ORIGINS=https://your-site.com}.
 */
@Component
@Profile("prod")
public class ProductionSafetyCheck {

  /** Old 2-argument path (without email check), for tests. */
  public ProductionSafetyCheck(String jwtSecret, String[] allowedOrigins) {
    rejectProblems(problems(jwtSecret, allowedOrigins));
  }

  public ProductionSafetyCheck(
      String jwtSecret,
      String[] allowedOrigins,
      String mailHost,
      String mailUsername,
      String mailPassword) {
    this(jwtSecret, allowedOrigins, mailHost, mailUsername, mailPassword, "smtp", "", "");
  }

  @Autowired
  public ProductionSafetyCheck(
      @Value("${app.jwt.secret:}") String jwtSecret,
      @Value("${app.ws.allowed-origins:*}") String[] allowedOrigins,
      @Value("${spring.mail.host:}") String mailHost,
      @Value("${spring.mail.username:}") String mailUsername,
      @Value("${spring.mail.password:}") String mailPassword,
      @Value("${collab.mail.provider:smtp}") String provider,
      @Value("${collab.mail.brevo.api-key:}") String apiKey,
      @Value("${collab.mail.brevo.from:}") String apiFrom) {
    List<String> issues = problems(jwtSecret, allowedOrigins);
    String mode = provider == null ? "" : provider.trim().toLowerCase(Locale.ROOT);
    if (mode.equals("smtp")) {
      if (blank(mailHost) || blank(mailUsername) || blank(mailPassword)) {
        issues.add(
            "SMTP credentials are missing (env: SPRING_MAIL_HOST, SPRING_MAIL_USERNAME, SPRING_MAIL_PASSWORD)");
      }
    } else if (mode.equals("api")) {
      if (blank(apiKey) || blank(apiFrom)) {
        issues.add("Brevo credentials are missing (env: BREVO_API_KEY, BREVO_FROM_EMAIL)");
      }
    } else {
      issues.add("COLLAB_MAIL_PROVIDER must be smtp or api");
    }
    rejectProblems(issues);
  }

  private static boolean blank(String value) {
    return value == null || value.isBlank();
  }

  private static void rejectProblems(List<String> problems) {
    if (!problems.isEmpty()) {
      throw new IllegalStateException(
          "Production settings are not correct, so the app will not start:\n - "
              + String.join("\n - ", problems));
    }
  }

  static List<String> problems(String jwtSecret, String[] allowedOrigins) {
    return problems(jwtSecret, allowedOrigins, false, "");
  }

  static List<String> problems(
      String jwtSecret,
      String[] allowedOrigins,
      boolean requireEmailVerification,
      String mailHost) {
    List<String> problems = new ArrayList<>();

    // Step 3: verification is required but there is no way to send email, so no signup can complete
    if (requireEmailVerification && (mailHost == null || mailHost.isBlank())) {
      problems.add(
          "Email verification is on but SMTP is not set (env: SPRING_MAIL_HOST, SPRING_MAIL_USERNAME,"
              + " SPRING_MAIL_PASSWORD), so no one will receive a verification email");
    }

    if (jwtSecret == null || jwtSecret.isBlank()) {
      problems.add("app.jwt.secret (env: APP_JWT_SECRET) is not set");
    } else {
      String lower = jwtSecret.toLowerCase(Locale.ROOT);
      if (jwtSecret.equals(JwtService.DEV_DEFAULT_SECRET)
          || lower.startsWith("dev-only")
          || lower.contains("change-me")) {
        problems.add(
            "app.jwt.secret is still the dev default/placeholder, provide your own secret");
      }
      if (jwtSecret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 32) {
        problems.add("app.jwt.secret must be at least 32 characters");
      }
    }

    boolean noOrigins = allowedOrigins == null || allowedOrigins.length == 0;
    boolean wildcard =
        !noOrigins && Arrays.stream(allowedOrigins).anyMatch(o -> o.trim().equals("*"));
    if (noOrigins || wildcard) {
      problems.add(
          "app.ws.allowed-origins (env: APP_WS_ALLOWED_ORIGINS) cannot be \"*\" or empty, provide your site's origin");
    }
    return problems;
  }
}
