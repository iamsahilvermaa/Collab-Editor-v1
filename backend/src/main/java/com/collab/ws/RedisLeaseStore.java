package com.collab.ws;

import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/** {@link LeaseStore} Redis par: har document ke liye ek key {@code collab:owner:<id>}. */
@Component
@ConditionalOnProperty(name = "collab.cluster.enabled", havingValue = "true")
public class RedisLeaseStore implements LeaseStore {

  // Key meri hai to expiry badhao; key hai hi nahi to wapas le lo; kisi aur ki hai to 0.
  private static final DefaultRedisScript<Long> RENEW =
      new DefaultRedisScript<>(
          "local v = redis.call('GET', KEYS[1]) "
              + "if v == ARGV[1] then redis.call('PEXPIRE', KEYS[1], ARGV[2]) return 1 "
              + "elseif v == false then redis.call('SET', KEYS[1], ARGV[1], 'PX', ARGV[2]) return 1 "
              + "else return 0 end",
          Long.class);

  // Sirf apni key hatao, kisi aur ki nahi.
  private static final DefaultRedisScript<Long> RELEASE =
      new DefaultRedisScript<>(
          "if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) "
              + "else return 0 end",
          Long.class);

  private final StringRedisTemplate redis;

  public RedisLeaseStore(StringRedisTemplate redis) {
    this.redis = redis;
  }

  private static String ownerKey(UUID documentId) {
    return "collab:owner:" + documentId;
  }

  private static String nodeKey(String nodeId) {
    return "collab:node:" + nodeId;
  }

  @Override
  public Optional<String> owner(UUID documentId) {
    return Optional.ofNullable(redis.opsForValue().get(ownerKey(documentId)));
  }

  @Override
  public boolean tryAcquire(UUID documentId, String nodeId, Duration ttl) {
    return Boolean.TRUE.equals(redis.opsForValue().setIfAbsent(ownerKey(documentId), nodeId, ttl));
  }

  @Override
  public boolean renew(UUID documentId, String nodeId, Duration ttl) {
    Long r =
        redis.execute(RENEW, List.of(ownerKey(documentId)), nodeId, String.valueOf(ttl.toMillis()));
    return r != null && r == 1L;
  }

  @Override
  public void release(UUID documentId, String nodeId) {
    redis.execute(RELEASE, List.of(ownerKey(documentId)), nodeId);
  }

  @Override
  public void heartbeat(String nodeId, Duration ttl) {
    redis.opsForValue().set(nodeKey(nodeId), "1", ttl);
  }

  @Override
  public boolean nodeAlive(String nodeId) {
    return Boolean.TRUE.equals(redis.hasKey(nodeKey(nodeId)));
  }
}
