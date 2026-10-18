package com.collab.ws;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.BiConsumer;

/** Servers of a test cluster talk through one {@link Network}. Delivery is immediate. */
final class InMemoryYjsBus implements YjsBus {

  static final class Network {
    final Set<InMemoryYjsBus> nodes = ConcurrentHashMap.newKeySet();
    volatile boolean dropAll;
  }

  private final Network network;
  private final Set<UUID> subscribed = ConcurrentHashMap.newKeySet();
  private BiConsumer<UUID, byte[]> onFrame;
  int publishes;

  InMemoryYjsBus(Network network) {
    this.network = network;
    network.nodes.add(this);
  }

  @Override
  public void start(String nodeId, BiConsumer<UUID, byte[]> onFrame) {
    this.onFrame = onFrame;
  }

  @Override
  public void subscribe(UUID documentId) {
    subscribed.add(documentId);
  }

  @Override
  public void unsubscribe(UUID documentId) {
    subscribed.remove(documentId);
  }

  boolean isSubscribed(UUID documentId) {
    return subscribed.contains(documentId);
  }

  @Override
  public void publish(UUID documentId, byte[] frame) {
    publishes++;
    if (network.dropAll) {
      return;
    }
    for (InMemoryYjsBus other : network.nodes) {
      if (other != this && other.onFrame != null && other.subscribed.contains(documentId)) {
        other.onFrame.accept(documentId, frame.clone());
      }
    }
  }

  @Override
  public void stop() {}
}
