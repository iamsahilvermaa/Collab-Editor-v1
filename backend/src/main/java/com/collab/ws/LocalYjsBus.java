package com.collab.ws;

import java.util.UUID;
import java.util.function.BiConsumer;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/** One server only (cluster off): there is nobody to tell, so every call does nothing. */
@Component
@ConditionalOnProperty(
    name = "collab.cluster.enabled",
    havingValue = "false",
    matchIfMissing = true)
public class LocalYjsBus implements YjsBus {

  @Override
  public void start(String nodeId, BiConsumer<UUID, byte[]> onFrame) {}

  @Override
  public void subscribe(UUID documentId) {}

  @Override
  public void unsubscribe(UUID documentId) {}

  @Override
  public void publish(UUID documentId, byte[] frame) {}

  @Override
  public void stop() {}
}
