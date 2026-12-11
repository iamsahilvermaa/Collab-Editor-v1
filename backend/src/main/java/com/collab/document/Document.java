package com.collab.document;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "documents")
public class Document {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(nullable = false)
  private String title;

  @Column(nullable = false, columnDefinition = "text")
  private String content = "";

  @Column(name = "owner_id", nullable = false, updatable = false)
  private UUID ownerId;

  @Column(nullable = false, length = 500)
  private String description = "";

  /** Set while the document sits in the owner's trash; null for a normal document. */
  @Column(name = "deleted_at")
  private Instant deletedAt;

  /** Optimistic locking: catches concurrent edits at the Hibernate version level. */
  @Version private Long version;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  /** The user who last changed title, description or content. Null when unknown. */
  @Column(name = "last_editor_id")
  private UUID lastEditorId;

  /** Folder the document lives in; null for the root library. */
  @Column(name = "folder_id")
  private UUID folderId;

  /**
   * Document-level style preset (default, minimal, formal, …). Shared with everyone on the
   * document.
   */
  @Column(
      name = "style",
      nullable = false,
      length = 50,
      columnDefinition = "varchar(50) default 'default'")
  private String style = "default";

  /** Document-level theme (default, paper, slate, …). Shared with everyone on the document. */
  @Column(
      name = "theme",
      nullable = false,
      length = 50,
      columnDefinition = "varchar(50) default 'default'")
  private String theme = "default";

  /** Page background colour for this document (shared, not a per-browser view preference). */
  @Column(name = "page_background", length = 7)
  private String pageBackground;

  protected Document() {}

  public Document(UUID ownerId, String title, String content) {
    this.ownerId = ownerId;
    this.title = title;
    this.content = content == null ? "" : content;
  }

  @PrePersist
  void onCreate() {
    Instant now = Instant.now();
    this.createdAt = now;
    this.updatedAt = now;
  }

  @PreUpdate
  void onUpdate() {
    this.updatedAt = Instant.now();
  }

  public UUID getId() {
    return id;
  }

  public String getTitle() {
    return title;
  }

  public void setTitle(String title) {
    this.title = title;
  }

  public String getDescription() {
    return description;
  }

  public void setDescription(String description) {
    this.description = description == null ? "" : description;
  }

  public Instant getDeletedAt() {
    return deletedAt;
  }

  public void setDeletedAt(Instant deletedAt) {
    this.deletedAt = deletedAt;
  }

  public boolean isDeleted() {
    return deletedAt != null;
  }

  public String getContent() {
    return content;
  }

  public void setContent(String content) {
    this.content = content;
  }

  public UUID getOwnerId() {
    return ownerId;
  }

  public Long getVersion() {
    return version;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public UUID getLastEditorId() {
    return lastEditorId;
  }

  public void setLastEditorId(UUID lastEditorId) {
    this.lastEditorId = lastEditorId;
  }

  public UUID getFolderId() {
    return folderId;
  }

  public void setFolderId(UUID folderId) {
    this.folderId = folderId;
  }

  public String getStyle() {
    return style;
  }

  public void setStyle(String style) {
    this.style = style == null ? "default" : style;
  }

  public String getTheme() {
    return theme;
  }

  public void setTheme(String theme) {
    this.theme = theme == null ? "default" : theme;
  }

  public String getPageBackground() {
    return pageBackground;
  }

  public void setPageBackground(String pageBackground) {
    this.pageBackground = pageBackground;
  }
}
