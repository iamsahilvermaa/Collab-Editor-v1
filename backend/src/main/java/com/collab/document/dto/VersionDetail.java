package com.collab.document.dto;

import com.collab.document.DocumentVersion;
import com.collab.document.VersionKind;
import java.time.Instant;
import java.util.UUID;

/** Ek version poore text ke saath. */
public record VersionDetail(
    UUID id, VersionKind kind, String label, UUID createdBy, Instant createdAt, String content) {

  public static VersionDetail of(DocumentVersion v) {
    return new VersionDetail(
        v.getId(), v.getKind(), v.getLabel(), v.getCreatedBy(), v.getCreatedAt(), v.getContent());
  }
}
