package com.collab.document.dto;

import com.collab.document.Folder;
import java.time.Instant;
import java.util.UUID;

/** Minimal folder data for the workspace UI. */
public record FolderResponse(
    UUID id,
    UUID parentId,
    String name,
    Instant createdAt,
    Instant updatedAt) {

  public static FolderResponse of(Folder f) {
    return new FolderResponse(f.getId(), f.getParentId(), f.getName(), f.getCreatedAt(), f.getUpdatedAt());
  }
}
