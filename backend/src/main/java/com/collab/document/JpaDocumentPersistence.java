package com.collab.document;

import com.collab.live.LiveDocuments;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** LiveDocuments ko asli Postgres se jodta hai. */
@Component
public class JpaDocumentPersistence implements LiveDocuments.Persistence {

  private final DocumentRepository documents;
  private final DocumentVersionRepository versions;
  private final int maxAutoVersions;

  public JpaDocumentPersistence(
      DocumentRepository documents,
      DocumentVersionRepository versions,
      @Value("${collab.persistence.max-auto-versions:30}") int maxAutoVersions) {
    this.documents = documents;
    this.versions = versions;
    this.maxAutoVersions = maxAutoVersions;
  }

  @Override
  @Transactional(readOnly = true)
  public Optional<String> load(UUID documentId) {
    return documents.findById(documentId).map(Document::getContent);
  }

  @Override
  @Transactional
  public void save(UUID documentId, String content) {
    documents.updateContent(documentId, content);
  }

  @Override
  @Transactional
  public void snapshotIfChanged(UUID documentId, String content, VersionKind kind, UUID createdBy) {
    Optional<DocumentVersion> latest =
        versions.findFirstByDocumentIdOrderByCreatedAtDesc(documentId);
    if (latest.isPresent() && latest.get().getContent().equals(content)) {
      return; // pichhle version se kuch alag nahi
    }
    versions.save(new DocumentVersion(documentId, content, kind, null, createdBy));

    // Safai: AUTO / PRE_RESTORE sirf pichhle maxAutoVersions rakho (MANUAL kabhi nahi hatate)
    List<UUID> prunable = versions.findPrunableIds(documentId, VersionKind.MANUAL);
    if (prunable.size() > maxAutoVersions) {
      versions.deleteAllByIdInBatch(prunable.subList(maxAutoVersions, prunable.size()));
    }
  }
}
