package com.collab.document.dto;

import java.time.Instant;
import java.util.UUID;

/** Comment data for the UI. */
public record CommentResponse(
    UUID id,
    UUID documentId,
    UUID parentId,
    UUID authorId,
    String authorName,
    String text,
    boolean resolved,
    Instant createdAt,
    Instant updatedAt) {}
