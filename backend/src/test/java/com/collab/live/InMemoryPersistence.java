package com.collab.live;

import com.collab.document.VersionKind;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

/** Tests ke liye nakli database: sab kuch memory mein. */
public class InMemoryPersistence implements LiveDocuments.Persistence {

  public record Version(UUID documentId, String content, VersionKind kind, UUID createdBy) {}

  public final Map<UUID, String> contents = new ConcurrentHashMap<>();
  public final List<Version> versions = new CopyOnWriteArrayList<>();
  public final AtomicInteger saves = new AtomicInteger();
  public volatile boolean failSaves;

  @Override
  public Optional<String> load(UUID documentId) {
    return Optional.ofNullable(contents.get(documentId));
  }

  @Override
  public void save(UUID documentId, String content) {
    if (failSaves) {
      throw new IllegalStateException("db down");
    }
    contents.put(documentId, content);
    saves.incrementAndGet();
  }

  @Override
  public void snapshotIfChanged(UUID documentId, String content, VersionKind kind, UUID createdBy) {
    List<Version> mine = versions(documentId);
    if (!mine.isEmpty() && mine.get(mine.size() - 1).content().equals(content)) {
      return;
    }
    versions.add(new Version(documentId, content, kind, createdBy));
  }

  public List<Version> versions(UUID documentId) {
    return versions.stream().filter(v -> v.documentId().equals(documentId)).toList();
  }
}
