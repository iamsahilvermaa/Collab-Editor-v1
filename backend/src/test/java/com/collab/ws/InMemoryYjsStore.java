package com.collab.ws;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.BiConsumer;

/** Memory copy of the Postgres store. One lock for everything stands in for the row lock. */
final class InMemoryYjsStore implements YjsStore {

  private final Map<UUID, TreeMap<Long, byte[]>> rows = new HashMap<>();
  private final Map<UUID, Long> head = new HashMap<>();
  private final Set<UUID> deleted = new HashSet<>();
  boolean failAppends;

  synchronized void delete(UUID documentId) {
    deleted.add(documentId);
    rows.remove(documentId);
    head.remove(documentId);
  }

  @Override
  public synchronized long append(UUID documentId, byte[] data) {
    if (deleted.contains(documentId)) {
      throw new DocumentGoneException(documentId, null);
    }
    if (failAppends) {
      throw new IllegalStateException("disk full");
    }
    long next = head.merge(documentId, 1L, Long::sum);
    rows.computeIfAbsent(documentId, d -> new TreeMap<>()).put(next, data.clone());
    return next;
  }

  @Override
  public void replay(UUID documentId, BiConsumer<Long, byte[]> sink) {
    List<Map.Entry<Long, byte[]>> copy;
    synchronized (this) {
      copy = new ArrayList<>(rows.getOrDefault(documentId, new TreeMap<>()).entrySet());
    }
    for (Map.Entry<Long, byte[]> e : copy) {
      sink.accept(e.getKey(), e.getValue());
    }
  }

  @Override
  public synchronized boolean compact(UUID documentId, long upTo, byte[] state) {
    Long h = head.get(documentId);
    if (h == null || upTo < 1 || upTo > h) {
      return false;
    }
    TreeMap<Long, byte[]> r = rows.get(documentId);
    r.headMap(upTo, true).clear();
    r.put(upTo, state.clone());
    return true;
  }

  synchronized List<Long> seqs(UUID documentId) {
    return new ArrayList<>(rows.getOrDefault(documentId, new TreeMap<>()).keySet());
  }
}
