package com.collab.ws;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;

class MessageRateLimiterTest {

  private static final long SECOND = 1_000_000_000L;

  private final AtomicLong now = new AtomicLong(0);

  @Test
  void burstIsAllowedThenRejected() {
    var limiter = new MessageRateLimiter(10, 5, now::get);

    for (int i = 0; i < 5; i++) {
      assertThat(limiter.tryAcquire()).as("message %d", i).isTrue();
    }
    assertThat(limiter.tryAcquire()).isFalse();
  }

  @Test
  void tokensRefillOverTime() {
    var limiter = new MessageRateLimiter(10, 5, now::get);
    for (int i = 0; i < 5; i++) {
      limiter.tryAcquire();
    }
    assertThat(limiter.tryAcquire()).isFalse();

    now.addAndGet(SECOND / 10); // 0.1 second = 1 token (10/second)
    assertThat(limiter.tryAcquire()).isTrue();
    assertThat(limiter.tryAcquire()).isFalse();
  }

  @Test
  void bucketNeverFillsBeyondBurst() {
    var limiter = new MessageRateLimiter(10, 5, now::get);

    now.addAndGet(100 * SECOND); // waited a long time, still only burst worth

    int allowed = 0;
    for (int i = 0; i < 50; i++) {
      if (limiter.tryAcquire()) {
        allowed++;
      }
    }
    assertThat(allowed).isEqualTo(5);
  }

  @Test
  void tenThousandMessagesInOneSecondMostlyRejected() {
    var limiter = new MessageRateLimiter(30, 60, now::get);

    int allowed = 0;
    for (int i = 0; i < 10_000; i++) {
      now.addAndGet(SECOND / 10_000); // 10,000 messages in one second
      if (limiter.tryAcquire()) {
        allowed++;
      }
    }
    // burst (60) + one second refill (30), not more than that
    assertThat(allowed).isBetween(60, 91);
  }

  @Test
  void invalidSettingsAreRejected() {
    assertThatThrownBy(() -> new MessageRateLimiter(0, 5))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> new MessageRateLimiter(5, 0))
        .isInstanceOf(IllegalArgumentException.class);
  }
}
