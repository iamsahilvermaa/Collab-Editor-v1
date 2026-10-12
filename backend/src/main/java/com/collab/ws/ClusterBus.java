package com.collab.ws;

import java.util.function.Consumer;

/**
 * Servers ke beech message ka raasta (asli: Redis pub/sub, tests mein: memory).
 *
 * <p>Delivery "at most once" hai aur ek bhejne wale se ek lene wale tak order wahi rehta hai jo
 * bheja gaya. Lene wale ke callbacks ek hi thread par chalte hain.
 */
public interface ClusterBus {

  void start(
      String nodeId, Consumer<ClusterMessage> onNodeMessage, Consumer<ClusterMessage> onAdmin);

  /** Ek specific server ko. */
  void sendToNode(String nodeId, ClusterMessage message);

  /** Sab servers ko (khud ko bhi). */
  void broadcastAdmin(ClusterMessage message);

  void stop();
}
