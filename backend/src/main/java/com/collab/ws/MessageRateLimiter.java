package com.collab.ws;

import java.util.function.LongSupplier;

/**
 * Token bucket: how many messages a connection can send per second. The bucket starts with {@code
 * burst} tokens and refills at {@code perSecond} tokens/second. Each message takes one token; if
 * there is no token, the message is rejected.
 *
 * <p>Normal typing (small bursts) works, but no one can send 10,000 messages/second.
 */
public final class MessageRateLimiter {

  private final double refillPerNano;
  private final double capacity;
  private final LongSupplier nanoClock;

  private double tokens;
  private long lastNanos;

  public MessageRateLimiter(int perSecond, int burst) {
    this(perSecond, burst, System::nanoTime);
  }

  /** For tests: provide your own clock. */
  MessageRateLimiter(int perSecond, int burst, LongSupplier nanoClock) {
    if (perSecond <= 0 || burst <= 0) {
      throw new IllegalArgumentException("perSecond and burst must be greater than 0");
    }
    this.refillPerNano = perSecond / 1_000_000_000.0;
    this.capacity = burst;
    this.nanoClock = nanoClock;
    this.tokens = burst;
    this.lastNanos = nanoClock.getAsLong();
  }

  /** Returns true if the message is allowed (and spends a token). Otherwise false. */
  public synchronized boolean tryAcquire() {
    long now = nanoClock.getAsLong();
    tokens = Math.min(capacity, tokens + (now - lastNanos) * refillPerNano);
    lastNanos = now;
    if (tokens >= 1.0) {
      tokens -= 1.0;
      return true;
    }
    return false;
  }
}
