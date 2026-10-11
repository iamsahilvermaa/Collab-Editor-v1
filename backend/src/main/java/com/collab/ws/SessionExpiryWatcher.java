package com.collab.ws;

import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.time.Instant;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * Har 5 second mein dekhta hai kis WebSocket ka JWT expire ho gaya, aur use band kar deta hai.
 * (Chalte hue connection par token dobara check nahi hota, isliye ye zaroori hai.)
 */
@Component
public class SessionExpiryWatcher {

  private static final Logger log = LoggerFactory.getLogger(SessionExpiryWatcher.class);
  private static final long EVERY_SECONDS = 5;

  private final DocumentWebSocketHandler handler;
  private ScheduledExecutorService scheduler;

  public SessionExpiryWatcher(DocumentWebSocketHandler handler) {
    this.handler = handler;
  }

  @PostConstruct
  void start() {
    scheduler =
        Executors.newSingleThreadScheduledExecutor(
            r -> {
              Thread t = new Thread(r, "ws-expiry-watcher");
              t.setDaemon(true);
              return t;
            });
    scheduler.scheduleWithFixedDelay(this::sweep, EVERY_SECONDS, EVERY_SECONDS, TimeUnit.SECONDS);
  }

  void sweep() {
    try {
      int closed = handler.closeExpired(Instant.now());
      if (closed > 0) {
        log.info("[ws] {} session band hue (token expire)", closed);
      }
    } catch (RuntimeException e) {
      // Ek galti se watcher band na ho, warna aage koi token expire hone par band nahi hoga
      log.error("[ws] expiry sweep fail: {}", e.getMessage());
    }
  }

  @PreDestroy
  void stop() {
    if (scheduler != null) {
      scheduler.shutdownNow();
    }
  }
}
