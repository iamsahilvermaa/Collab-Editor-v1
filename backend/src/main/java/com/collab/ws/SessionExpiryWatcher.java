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
 * Every 5 seconds, closes the sockets whose JWT has expired. (A token is only checked when the
 * connection opens and when a frame arrives, so an idle socket would otherwise outlive it.)
 */
@Component
public class SessionExpiryWatcher {

  private static final Logger log = LoggerFactory.getLogger(SessionExpiryWatcher.class);
  private static final long EVERY_SECONDS = 5;

  private final YjsRelayHandler yjs;
  private ScheduledExecutorService scheduler;

  public SessionExpiryWatcher(YjsRelayHandler yjs) {
    this.yjs = yjs;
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
      int closed = yjs.closeExpired(Instant.now());
      if (closed > 0) {
        log.info("[ws] {} sockets closed (token expired)", closed);
      }
    } catch (RuntimeException e) {
      // One failure must not stop the watcher, or nothing would ever be closed again.
      log.error("[ws] expiry sweep failed: {}", e.getMessage());
    }
  }

  @PreDestroy
  void stop() {
    if (scheduler != null) {
      scheduler.shutdownNow();
    }
  }
}
