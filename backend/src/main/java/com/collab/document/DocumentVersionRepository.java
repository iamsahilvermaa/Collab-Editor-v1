package com.collab.document;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DocumentVersionRepository extends JpaRepository<DocumentVersion, UUID> {

  /** For listing: without content (it can be large). */
  interface Summary {
    UUID getId();

    VersionKind getKind();

    String getLabel();

    UUID getCreatedBy();

    Instant getCreatedAt();
  }

  List<Summary> findByDocumentIdOrderByCreatedAtDesc(UUID documentId);

  Optional<DocumentVersion> findByIdAndDocumentId(UUID id, UUID documentId);

  Optional<DocumentVersion> findFirstByDocumentIdOrderByCreatedAtDesc(UUID documentId);

  /** Versions eligible for cleanup (excluding MANUAL), newest first. */
  @Query(
      "select v.id from DocumentVersion v"
          + " where v.documentId = :documentId and v.kind <> :manual"
          + " order by v.createdAt desc")
  List<UUID> findPrunableIds(
      @Param("documentId") UUID documentId, @Param("manual") VersionKind manual);
}
