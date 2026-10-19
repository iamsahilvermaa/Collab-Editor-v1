package com.collab.ws;

import com.collab.document.Access;
import jakarta.annotation.PostConstruct;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;

/**
 * The live editing channel at /ws/yjs/{documentId}.
 *
 * <p>All the logic (frame layout, storing, several servers, access changes, rate limit) is in
 * {@link YjsRelayCore}; this class only connects it to real WebSocket sessions. The handshake
 * (token, access) is {@link DocumentHandshakeInterceptor} (token, access).
 */
@Component
public class YjsRelayHandler extends BinaryWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(YjsRelayHandler.class);

  private static final int SEND_TIME_LIMIT_MS = 10_000;
  private static final int BUFFER_SIZE_LIMIT_BYTES = 8 * 1024 * 1024;

  private final YjsRelayCore core;
  private final YjsBus bus;
  private final ConcurrentMap<String, YjsRelayCore.Session> sessions = new ConcurrentHashMap<>();

  public YjsRelayHandler(YjsStore store, YjsBus bus, DocumentCopies copies, YjsLimits limits) {
    this.bus = bus;
    this.core = new YjsRelayCore(store, bus, copies, limits, Instant::now);
  }

  private ScheduledExecutorService stats;

  @PostConstruct
  void start() {
    bus.start(UUID.randomUUID().toString(), core::onBus);
    // One log line a minute while both channels run side by side (see docs/YJS-ROLLOUT.md).
    stats =
        Executors.newSingleThreadScheduledExecutor(
            r -> {
              Thread t = new Thread(r, "yjs-stats");
              t.setDaemon(true);
              return t;
            });
    stats.scheduleWithFixedDelay(
        () -> log.info("[yjs] {}", core.statsLine()),
        60,
        60,
        TimeUnit.SECONDS);
  }

  @PreDestroy
  void stop() {
    if (stats != null) {
      stats.shutdownNow();
    }
    bus.stop();
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession session) throws Exception {
    Map<String, Object> attrs = session.getAttributes();
    WsUser user = (WsUser) attrs.get(WsAttributes.USER);
    UUID documentId = (UUID) attrs.get(WsAttributes.DOCUMENT_ID);
    Access access = (Access) attrs.get(WsAttributes.ACCESS);
    if (user == null || documentId == null || access == null) {
      session.close(CloseStatus.POLICY_VIOLATION);
      return;
    }
    WebSocketSession safe =
        new ConcurrentWebSocketSessionDecorator(
            session, SEND_TIME_LIMIT_MS, BUFFER_SIZE_LIMIT_BYTES);
    YjsRelayCore.Sink sink =
        new YjsRelayCore.Sink() {
          @Override
          public void send(byte[] frame) {
            try {
              safe.sendMessage(new BinaryMessage(frame));
            } catch (IOException | RuntimeException e) {
              log.debug("Yjs send failed: {}", e.toString());
            }
          }

          @Override
          public void close(int code, String reason) {
            try {
              safe.close(new CloseStatus(code, reason));
            } catch (IOException | RuntimeException e) {
              log.debug("Yjs close failed: {}", e.toString());
            }
          }
        };
    // join() sends the stored rows. If it closed the session itself (storage error) we do not keep
    // it.
    YjsRelayCore.Session s = core.join(session.getId(), documentId, user, access, sink);
    if (s.isClosed()) {
      return;
    }
    sessions.put(session.getId(), s);
  }

  @Override
  protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message) {
    YjsRelayCore.Session s = sessions.get(session.getId());
    if (s == null) {
      return;
    }
    ByteBuffer buf = message.getPayload();
    byte[] frame = new byte[buf.remaining()];
    buf.get(frame);
    core.onFrame(s, frame);
  }

  @Override
  public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
    YjsRelayCore.Session s = sessions.remove(session.getId());
    if (s != null) {
      core.leave(s);
    }
  }

  @Override
  public void handleTransportError(WebSocketSession session, Throwable exception) {
    log.debug("Yjs transport error: {}", exception.toString());
  }

  // ---------- called from the REST side and the expiry watcher ----------

  public void accessChanged(UUID documentId, UUID userId, Access newAccess) {
    core.accessChanged(documentId, userId, newAccess);
  }

  public void documentDeleted(UUID documentId) {
    core.documentDeleted(documentId);
  }

  public void titleChanged(UUID documentId, String title) {
    core.titleChanged(documentId, title);
  }

  public int closeExpired(Instant now) {
    return core.closeExpired(now);
  }
}
