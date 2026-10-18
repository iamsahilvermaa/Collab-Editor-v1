package com.collab.ws;

import java.util.UUID;
import java.util.function.BiConsumer;

/**
 * How servers tell each other about Yjs traffic of a document (Redis pub/sub in production).
 *
 * <p>A server subscribes to a document while at least one of its own sockets is on it. A frame
 * published by this server is never handed back to it. Delivery is "at most once": a frame can be
 * lost, so clients check the update numbers and reconnect when one is missing (see YjsProvider).
 */
public interface YjsBus {

  /** {@code onFrame(documentId, frame)} is called for frames published by OTHER servers. */
  void start(String nodeId, BiConsumer<UUID, byte[]> onFrame);

  void subscribe(UUID documentId);

  void unsubscribe(UUID documentId);

  void publish(UUID documentId, byte[] frame);

  void stop();
}
