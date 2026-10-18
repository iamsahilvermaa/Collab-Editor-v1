package com.collab.ws;

/**
 * Rate limit of one Yjs connection. Yjs sends many small frames (an update plus a cursor frame per
 * keystroke), so the defaults are generous: a person typing never gets near 100 frames a second.
 *
 * @param messagesPerSecond frames per second, sustained
 * @param burst frames allowed at once
 * @param maxConsecutiveViolations cursor frames dropped in a row before the connection is closed
 */
public record YjsLimits(int messagesPerSecond, int burst, int maxConsecutiveViolations) {

  public YjsLimits {
    if (messagesPerSecond <= 0 || burst <= 0 || maxConsecutiveViolations <= 0) {
      throw new IllegalArgumentException("all YjsLimits values must be above 0");
    }
  }

  public static YjsLimits defaults() {
    return new YjsLimits(100, 200, 100);
  }

  MessageRateLimiter newLimiter() {
    return new MessageRateLimiter(messagesPerSecond, burst);
  }
}
