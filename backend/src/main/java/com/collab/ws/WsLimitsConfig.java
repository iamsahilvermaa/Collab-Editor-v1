package com.collab.ws;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class WsLimitsConfig {

  @Bean
  public WsLimits wsLimits(
      @Value("${collab.ws.rate-limit.messages-per-second:30}") int messagesPerSecond,
      @Value("${collab.ws.rate-limit.burst:60}") int burst,
      @Value("${collab.ws.rate-limit.max-violations:100}") int maxViolations) {
    return new WsLimits(messagesPerSecond, burst, maxViolations);
  }
}
