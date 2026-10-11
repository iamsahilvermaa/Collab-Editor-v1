package com.collab.document.dto;

import com.collab.document.DocumentVersion;
import com.collab.document.DocumentVersionRepository;
import com.collab.document.VersionKind;
import java.time.Instant;
import java.util.UUID;

/** Version list ki ek row (content ke bina). */
public record VersionSummary(
    UUID id, VersionKind kind, String label, UUID createdBy, Instant createdAt) {

  public static VersionSummary of(DocumentVersionRepository.Summary s) {
    return new VersionSummary(
        s.getId(), s.getKind(), s.getLabel(), s.getCreatedBy(), s.getCreatedAt());
  }

  public static VersionSummary of(DocumentVersion v) {
    return new VersionSummary(
        v.getId(), v.getKind(), v.getLabel(), v.getCreatedBy(), v.getCreatedAt());
  }
}
