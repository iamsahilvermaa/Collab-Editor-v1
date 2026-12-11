package com.collab.document.dto;

import com.collab.document.Access;
import com.collab.document.Document;
import java.time.Instant;
import java.util.UUID;

/** For display in the list (without content). */
public record DocumentSummary(
    UUID id,
    String title,
    String description,
    Access access,
    UUID ownerId,
    String ownerName,
    boolean starred,
    Instant createdAt,
    Instant updatedAt,
    Instant deletedAt,
    UUID folderId,
    UUID lastEditorId,
    String lastEditorName,
    String preview,
    Instant lastActivityAt) {

  public static DocumentSummary of(
      Document doc,
      Access access,
      String ownerName,
      boolean starred,
      UUID lastEditorId,
      String lastEditorName,
      String preview,
      Instant lastActivityAt) {
    return new DocumentSummary(
        doc.getId(),
        doc.getTitle(),
        doc.getDescription(),
        access,
        doc.getOwnerId(),
        ownerName,
        starred,
        doc.getCreatedAt(),
        doc.getUpdatedAt(),
        doc.getDeletedAt(),
        doc.getFolderId(),
        lastEditorId,
        lastEditorName,
        preview,
        lastActivityAt);
  }
}
