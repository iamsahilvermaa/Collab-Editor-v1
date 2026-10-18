package com.collab.document;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** An old text (snapshot) of a document. It does not change; it is only created or removed. */
@Entity
@Table(name = "document_versions")
public class DocumentVersion {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "document_id", nullable = false, updatable = false)
  private UUID documentId;

  @Column(nullable = false, updatable = false, columnDefinition = "text")
  private String content;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, updatable = false, length = 12)
  private VersionKind kind;

  @Column(length = 100, updatable = false)
  private String label;

  @Column(name = "created_by", updatable = false)
  private UUID createdBy;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt = Instant.now();

  protected DocumentVersion() {}

  public DocumentVersion(
      UUID documentId, String content, VersionKind kind, String label, UUID createdBy) {
    this.documentId = documentId;
    this.content = content;
    this.kind = kind;
    this.label = label;
    this.createdBy = createdBy;
  }

  public UUID getId() {
    return id;
  }

  public UUID getDocumentId() {
    return documentId;
  }

  public String getContent() {
    return content;
  }

  public VersionKind getKind() {
    return kind;
  }

  public String getLabel() {
    return label;
  }

  public UUID getCreatedBy() {
    return createdBy;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }
}
