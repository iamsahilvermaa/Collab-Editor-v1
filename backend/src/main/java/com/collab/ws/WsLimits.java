package com.collab.ws;

/**
 * Har WebSocket connection ki rate limit.
 *
 * @param messagesPerSecond lagataar kitne messages/second allowed
 * @param burst achanak kitne messages ek saath allowed
 * @param maxConsecutiveViolations itne messages lagataar reject hue to connection band
 */
public record WsLimits(int messagesPerSecond, int burst, int maxConsecutiveViolations) {

  public WsLimits {
    if (messagesPerSecond <= 0 || burst <= 0 || maxConsecutiveViolations <= 0) {
      throw new IllegalArgumentException("WsLimits ki sari values 0 se badi honi chahiye");
    }
  }

  public static WsLimits defaults() {
    return new WsLimits(30, 60, 100);
  }

  MessageRateLimiter newLimiter() {
    return new MessageRateLimiter(messagesPerSecond, burst);
  }
}
