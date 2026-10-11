package com.collab.ws;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.stereotype.Component;

/** Har document ka ek "room": us document par jo sessions connected hain unki list. Thread-safe. */
@Component
public class DocumentRoomRegistry {

  private final ConcurrentMap<UUID, ConcurrentMap<String, Peer>> rooms = new ConcurrentHashMap<>();

  public void join(Peer peer) {
    rooms
        .computeIfAbsent(peer.documentId(), id -> new ConcurrentHashMap<>())
        .put(peer.sessionId(), peer);
  }

  public void leave(Peer peer) {
    // computeIfPresent atomic hai: room khali ho jaye to map se hata do (memory leak nahi)
    rooms.computeIfPresent(
        peer.documentId(),
        (id, room) -> {
          room.remove(peer.sessionId());
          return room.isEmpty() ? null : room;
        });
  }

  public Collection<Peer> peers(UUID documentId) {
    ConcurrentMap<String, Peer> room = rooms.get(documentId);
    return room == null ? List.of() : List.copyOf(room.values());
  }

  public int roomCount() {
    return rooms.size();
  }
}
