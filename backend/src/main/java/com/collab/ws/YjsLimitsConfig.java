package com.collab.ws;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class YjsLimitsConfig {

  @Bean
  public YjsLimits yjsLimits(
      @Value("${collab.ws.yjs.messages-per-second:100}") int messagesPerSecond,
      @Value("${collab.ws.yjs.burst:200}") int burst,
      @Value("${collab.ws.yjs.max-violations:100}") int maxViolations) {
    return new YjsLimits(messagesPerSecond, burst, maxViolations);
  }
}
