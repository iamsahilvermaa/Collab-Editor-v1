package com.collab.ws;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Component;

/**
 * {@link ClusterBus} Redis pub/sub par. Har server ka apna inbox channel {@code
 * collab:inbox:<nodeId>} hai, aur ek shared {@code collab:admin} channel.
 *
 * <p>Messages ka order bana rehne ke liye listener ek hi thread par chalta hai.
 */
@Component
@ConditionalOnProperty(name = "collab.cluster.enabled", havingValue = "true")
public class RedisClusterBus implements ClusterBus {

  private static final Logger log = LoggerFactory.getLogger(RedisClusterBus.class);
  private static final String INBOX_PREFIX = "collab:inbox:";
  private static final String ADMIN_CHANNEL = "collab:admin";

  private final StringRedisTemplate redis;
  private final RedisConnectionFactory connectionFactory;
  private final ObjectMapper mapper;

  private RedisMessageListenerContainer container;
  private ExecutorService dispatch;
  private ExecutorService subscribe;

  public RedisClusterBus(
      StringRedisTemplate redis, RedisConnectionFactory connectionFactory, ObjectMapper mapper) {
    this.redis = redis;
    this.connectionFactory = connectionFactory;
    this.mapper = mapper;
  }

  @Override
  public void start(
      String nodeId, Consumer<ClusterMessage> onNodeMessage, Consumer<ClusterMessage> onAdmin) {
    dispatch =
        Executors.newSingleThreadExecutor(
            r -> {
              Thread t = new Thread(r, "cluster-dispatch");
              t.setDaemon(true);
              return t;
            });
    subscribe =
        Executors.newCachedThreadPool(
            r -> {
              Thread t = new Thread(r, "cluster-subscribe");
              t.setDaemon(true);
              return t;
            });
    container = new RedisMessageListenerContainer();
    container.setConnectionFactory(connectionFactory);
    container.setTaskExecutor(dispatch);
    container.setSubscriptionExecutor(subscribe);
    container.addMessageListener(
        (message, pattern) -> deliver(message, onNodeMessage),
        new ChannelTopic(INBOX_PREFIX + nodeId));
    container.addMessageListener(
        (message, pattern) -> deliver(message, onAdmin), new ChannelTopic(ADMIN_CHANNEL));
    container.afterPropertiesSet();
    container.start();
  }

  private void deliver(Message message, Consumer<ClusterMessage> target) {
    try {
      String json = new String(message.getBody(), StandardCharsets.UTF_8);
      target.accept(mapper.readValue(json, ClusterMessage.class));
    } catch (Exception e) {
      log.error("[cluster] message process nahi hua: {}", e.getMessage());
    }
  }

  @Override
  public void sendToNode(String nodeId, ClusterMessage message) {
    redis.convertAndSend(INBOX_PREFIX + nodeId, toJson(message));
  }

  @Override
  public void broadcastAdmin(ClusterMessage message) {
    redis.convertAndSend(ADMIN_CHANNEL, toJson(message));
  }

  private String toJson(ClusterMessage message) {
    try {
      return mapper.writeValueAsString(message);
    } catch (JsonProcessingException e) {
      throw new IllegalStateException("JSON banane mein error", e);
    }
  }

  @Override
  public void stop() {
    try {
      if (container != null) {
        container.destroy();
      }
    } catch (Exception e) {
      log.debug("[cluster] container band karne mein error: {}", e.getMessage());
    }
    if (dispatch != null) {
      dispatch.shutdownNow();
    }
    if (subscribe != null) {
      subscribe.shutdownNow();
    }
  }
}
