package com.collab.ws;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;

/** Remembers every HTML copy that was stored. {@code failing} makes the next saves throw. */
final class InMemoryDocumentCopies implements DocumentCopies {

  record Saved(UUID documentId, UUID userId, String html) {}

  final List<Saved> saved = Collections.synchronizedList(new ArrayList<>());
  volatile boolean failing;

  @Override
  public void save(UUID documentId, UUID userId, String html) {
    if (failing) {
      throw new IllegalStateException("database down");
    }
    saved.add(new Saved(documentId, userId, html));
  }
}
