package com.collab.ws;

import java.util.function.LongSupplier;

/**
 * Token bucket: ek connection ek second mein kitne messages bhej sakta hai. Bucket {@code burst}
 * tokens se shuru hota hai aur {@code perSecond} tokens/second se bharta hai. Har message ek token
 * leta hai; token na ho to message reject.
 *
 * <p>Isse normal typing (chhote bursts) chalti hai, par koi 10,000 messages/second nahi bhej sakta.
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

  /** Tests ke liye: apni clock do. */
  MessageRateLimiter(int perSecond, int burst, LongSupplier nanoClock) {
    if (perSecond <= 0 || burst <= 0) {
      throw new IllegalArgumentException("perSecond aur burst 0 se bade hone chahiye");
    }
    this.refillPerNano = perSecond / 1_000_000_000.0;
    this.capacity = burst;
    this.nanoClock = nanoClock;
    this.tokens = burst;
    this.lastNanos = nanoClock.getAsLong();
  }

  /** Message allowed ho to true (aur ek token kharch). Warna false. */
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
