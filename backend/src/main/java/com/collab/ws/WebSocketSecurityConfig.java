package com.collab.ws;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Alag security chain sirf /ws/** ke liye. Tumhari existing SecurityConfig ko chhune ki zaroorat
 * nahi. Yahan Spring Security permitAll hai, kyunki auth hum DocumentHandshakeInterceptor mein khud
 * karte hain (token query param se).
 */
@Configuration
public class WebSocketSecurityConfig {

  @Bean
  @Order(Ordered.HIGHEST_PRECEDENCE)
  public SecurityFilterChain webSocketSecurityChain(HttpSecurity http) throws Exception {
    http.securityMatcher("/ws/**", "/ws-test.html", "/app/**")
        .authorizeHttpRequests(auth -> auth.anyRequest().permitAll())
        .csrf(AbstractHttpConfigurer::disable)
        .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
    return http.build();
  }
}
