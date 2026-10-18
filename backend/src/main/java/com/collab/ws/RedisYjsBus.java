package com.collab.ws;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BiConsumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.RedisCallback;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Component;

/**
 * {@link YjsBus} on Redis pub/sub: one channel per document ({@code collab:yjs:<documentId>}).
 *
 * <p>A server is subscribed to a document only while it has a socket on it, so a quiet document
 * costs nothing. Every message is {@code [node id length: 1 byte][node id][frame]}, and a server
 * ignores the messages it published itself. The listener runs on one thread, so frames of a channel
 * keep the order Redis delivers them in.
 */
@Component
@ConditionalOnProperty(name = "collab.cluster.enabled", havingValue = "true")
public class RedisYjsBus implements YjsBus {

  private static final Logger log = LoggerFactory.getLogger(RedisYjsBus.class);
  private static final String PREFIX = "collab:yjs:";

  private final StringRedisTemplate redis;
  private final RedisConnectionFactory connectionFactory;
  private final ConcurrentMap<UUID, MessageListener> listeners = new ConcurrentHashMap<>();

  private RedisMessageListenerContainer container;
  private ExecutorService dispatch;
  private ExecutorService subscribe;
  private byte[] self;
  private BiConsumer<UUID, byte[]> onFrame;

  public RedisYjsBus(StringRedisTemplate redis, RedisConnectionFactory connectionFactory) {
    this.redis = redis;
    this.connectionFactory = connectionFactory;
  }

  @Override
  public void start(String nodeId, BiConsumer<UUID, byte[]> onFrame) {
    this.self = nodeId.getBytes(StandardCharsets.UTF_8);
    if (self.length > 255) {
      throw new IllegalArgumentException("node id too long");
    }
    this.onFrame = onFrame;
    dispatch =
        Executors.newSingleThreadExecutor(
            r -> {
              Thread t = new Thread(r, "yjs-dispatch");
              t.setDaemon(true);
              return t;
            });
    subscribe =
        Executors.newCachedThreadPool(
            r -> {
              Thread t = new Thread(r, "yjs-subscribe");
              t.setDaemon(true);
              return t;
            });
    container = new RedisMessageListenerContainer();
    container.setConnectionFactory(connectionFactory);
    container.setTaskExecutor(dispatch);
    container.setSubscriptionExecutor(subscribe);
    container.afterPropertiesSet();
    container.start();
  }

  @Override
  public void subscribe(UUID documentId) {
    listeners.computeIfAbsent(
        documentId,
        id -> {
          MessageListener listener = (message, pattern) -> receive(id, message.getBody());
          try {
            container.addMessageListener(listener, new ChannelTopic(PREFIX + id));
          } catch (RuntimeException e) {
            // Not subscribed: this server will not hear other servers for this document. Clients
            // notice the missing update numbers and reconnect.
            log.warn("[yjs] subscribe failed for {}: {}", id, e.toString());
          }
          return listener;
        });
  }

  @Override
  public void unsubscribe(UUID documentId) {
    MessageListener listener = listeners.remove(documentId);
    if (listener != null) {
      try {
        container.removeMessageListener(listener, new ChannelTopic(PREFIX + documentId));
      } catch (RuntimeException e) {
        log.debug("[yjs] unsubscribe failed for {}: {}", documentId, e.toString());
      }
    }
  }

  @Override
  public void publish(UUID documentId, byte[] frame) {
    byte[] message = new byte[1 + self.length + frame.length];
    message[0] = (byte) self.length;
    System.arraycopy(self, 0, message, 1, self.length);
    System.arraycopy(frame, 0, message, 1 + self.length, frame.length);
    byte[] channel = (PREFIX + documentId).getBytes(StandardCharsets.UTF_8);
    try {
      redis.execute((RedisCallback<Long>) connection -> connection.publish(channel, message));
    } catch (RuntimeException e) {
      // The frame is stored in Postgres already, so the other servers' clients catch up when they
      // see the missing number and reconnect.
      log.warn("[yjs] publish failed for {}: {}", documentId, e.toString());
    }
  }

  private void receive(UUID documentId, byte[] body) {
    try {
      if (body.length < 1) {
        return;
      }
      int idLength = body[0] & 0xFF;
      if (body.length < 1 + idLength) {
        return;
      }
      if (idLength == self.length && Arrays.equals(body, 1, 1 + idLength, self, 0, self.length)) {
        return; // my own message
      }
      onFrame.accept(documentId, Arrays.copyOfRange(body, 1 + idLength, body.length));
    } catch (RuntimeException e) {
      log.warn("[yjs] bus message not handled: {}", e.toString());
    }
  }

  @Override
  public void stop() {
    try {
      if (container != null) {
        container.destroy();
      }
    } catch (Exception e) {
      log.debug("[yjs] container stop failed: {}", e.toString());
    }
    if (dispatch != null) {
      dispatch.shutdownNow();
    }
    if (subscribe != null) {
      subscribe.shutdownNow();
    }
  }
}
