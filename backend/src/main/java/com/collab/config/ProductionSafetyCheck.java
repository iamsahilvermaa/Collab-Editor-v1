package com.collab.config;

import com.collab.auth.JwtService;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Sirf {@code prod} profile mein: khatarnak dev defaults ke saath app start hi na ho.
 *
 * <p>Chalane ka tareeka: {@code SPRING_PROFILES_ACTIVE=prod}, {@code APP_JWT_SECRET=<lamba random
 * secret>}, {@code APP_WS_ALLOWED_ORIGINS=https://tumhari-site.com}.
 */
@Component
@Profile("prod")
public class ProductionSafetyCheck {

  public ProductionSafetyCheck(
      @Value("${app.jwt.secret:}") String jwtSecret,
      @Value("${app.ws.allowed-origins:*}") String[] allowedOrigins) {
    List<String> problems = problems(jwtSecret, allowedOrigins);
    if (!problems.isEmpty()) {
      throw new IllegalStateException(
          "Production mein ye settings theek nahi, isliye app start nahi hogi:\n - "
              + String.join("\n - ", problems));
    }
  }

  static List<String> problems(String jwtSecret, String[] allowedOrigins) {
    List<String> problems = new ArrayList<>();

    if (jwtSecret == null || jwtSecret.isBlank()) {
      problems.add("app.jwt.secret (env: APP_JWT_SECRET) set nahi hai");
    } else {
      String lower = jwtSecret.toLowerCase(Locale.ROOT);
      if (jwtSecret.equals(JwtService.DEV_DEFAULT_SECRET)
          || lower.startsWith("dev-only")
          || lower.contains("change-me")) {
        problems.add("app.jwt.secret abhi bhi dev wala default/placeholder hai, apna secret do");
      }
      if (jwtSecret.getBytes(java.nio.charset.StandardCharsets.UTF_8).length < 32) {
        problems.add("app.jwt.secret kam se kam 32 characters ka hona chahiye");
      }
    }

    boolean noOrigins = allowedOrigins == null || allowedOrigins.length == 0;
    boolean wildcard =
        !noOrigins && Arrays.stream(allowedOrigins).anyMatch(o -> o.trim().equals("*"));
    if (noOrigins || wildcard) {
      problems.add(
          "app.ws.allowed-origins (env: APP_WS_ALLOWED_ORIGINS) mein \"*\" ya khali nahi chalega,"
              + " apni site ka origin do");
    }
    return problems;
  }
}
