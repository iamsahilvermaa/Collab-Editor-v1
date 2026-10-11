package com.collab.document.dto;

import com.collab.document.Access;
import com.collab.document.Document;
import java.time.Instant;
import java.util.UUID;

/** List mein dikhane ke liye (content ke bina). */
public record DocumentSummary(UUID id, String title, Access access, Instant updatedAt) {

  public static DocumentSummary of(Document doc, Access access) {
    return new DocumentSummary(doc.getId(), doc.getTitle(), access, doc.getUpdatedAt());
  }
}
