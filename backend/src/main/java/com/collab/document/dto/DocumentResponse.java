package com.collab.document.dto;

import com.collab.document.Access;
import com.collab.document.Document;
import java.time.Instant;
import java.util.UUID;

public record DocumentResponse(
    UUID id,
    String title,
    String description,
    String content,
    UUID ownerId,
    Access access,
    Long version,
    Instant createdAt,
    Instant updatedAt,
    UUID lastEditorId,
    UUID folderId) {

  public static DocumentResponse of(Document doc, Access access) {
    return new DocumentResponse(
        doc.getId(),
        doc.getTitle(),
        doc.getDescription(),
        doc.getContent(),
        doc.getOwnerId(),
        access,
        doc.getVersion(),
        doc.getCreatedAt(),
        doc.getUpdatedAt(),
        doc.getLastEditorId(),
        doc.getFolderId());
  }
}
