package com.collab.document;

import com.collab.ws.DocumentCopies;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Keeps {@code documents.content} (the HTML copy of the page) and the version history.
 *
 * <p>The live page is the Yjs document. One editor per document sends an HTML copy over the Yjs
 * socket about every two seconds while the page changes; {@link #save} stores it, so search, the
 * document list, print and version history keep working from plain HTML. It also takes an AUTO
 * version of what the page looked like <em>before</em> a burst of edits, at most once per {@code
 * collab.persistence.auto-snapshot-interval} per document (and once when a document is first edited
 * after the server started).
 */
@Service
public class DocumentCopyService implements DocumentCopies {

  private final DocumentRepository documents;
  private final DocumentVersionRepository versions;
  private final int maxAutoVersions;
  private final long autoVersionEveryMs;
  // When this server last took an AUTO version of a document. Memory only: after a restart the
  // first edit takes one, which is the safe direction.
  private final ConcurrentMap<UUID, Long> lastAutoVersionAt = new ConcurrentHashMap<>();

  public DocumentCopyService(
      DocumentRepository documents,
      DocumentVersionRepository versions,
      @Value("${collab.persistence.max-auto-versions:30}") int maxAutoVersions,
      @Value("${collab.persistence.auto-snapshot-interval:5m}") Duration autoVersionEvery) {
    this.documents = documents;
    this.versions = versions;
    this.maxAutoVersions = maxAutoVersions;
    this.autoVersionEveryMs = autoVersionEvery.toMillis();
  }

  /** The editor's HTML copy. Does nothing when it equals what is stored. */
  @Override
  @Transactional
  public void save(UUID documentId, UUID userId, String html) {
    Optional<Document> current = documents.findById(documentId);
    if (current.isEmpty()) {
      return; // deleted meanwhile
    }
    String before = current.get().getContent();
    if (html.equals(before)) {
      return;
    }
    if (autoVersionDue(documentId)) {
      snapshotIfChanged(documentId, before, VersionKind.AUTO, null);
    }
    documents.updateContent(documentId, html);
    if (userId != null) {
      documents.touchLastEditor(documentId, userId);
    }
  }

  /**
   * Puts {@code content} into the stored copy. What was there before is kept as a PRE_RESTORE
   * version, so a restore can be undone. The editor that asked for the restore then writes the same
   * text into the live page, which is how every other editor sees it.
   */
  @Transactional
  public void restore(UUID documentId, UUID byUserId, String content) {
    Document doc = documents.findById(documentId).orElseThrow(DocumentNotFoundException::new);
    snapshotIfChanged(documentId, doc.getContent(), VersionKind.PRE_RESTORE, byUserId);
    documents.updateContent(documentId, content);
    if (byUserId != null) {
      documents.touchLastEditor(documentId, byUserId);
    }
  }

  private boolean autoVersionDue(UUID documentId) {
    long now = System.currentTimeMillis();
    boolean[] due = {false};
    lastAutoVersionAt.compute(
        documentId,
        (id, last) -> {
          if (last == null || now - last >= autoVersionEveryMs) {
            due[0] = true;
            return now;
          }
          return last;
        });
    if (due[0] && lastAutoVersionAt.size() > 10_000) {
      lastAutoVersionAt.values().removeIf(t -> now - t >= autoVersionEveryMs); // keep the map small
    }
    return due[0];
  }

  /**
   * A new version only when the text differs from the latest one; old AUTO/PRE_RESTORE ones are
   * pruned.
   */
  private void snapshotIfChanged(
      UUID documentId, String content, VersionKind kind, UUID createdBy) {
    Optional<DocumentVersion> latest =
        versions.findFirstByDocumentIdOrderByCreatedAtDesc(documentId);
    if (latest.isPresent() && latest.get().getContent().equals(content)) {
      return;
    }
    versions.save(new DocumentVersion(documentId, content, kind, null, createdBy));
    List<UUID> prunable = versions.findPrunableIds(documentId, VersionKind.MANUAL);
    if (prunable.size() > maxAutoVersions) {
      versions.deleteAllByIdInBatch(prunable.subList(maxAutoVersions, prunable.size()));
    }
  }
}
