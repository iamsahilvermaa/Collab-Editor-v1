package com.collab.document.dto;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Only the fields sent are changed (null = do not change). Sending {@code version} saves only if it
 * matches the server's version, otherwise 409 (someone else edited in between). Sending an empty
 * {@code description} clears it.
 */
public record UpdateDocumentRequest(
    @Size(max = 200) @Pattern(regexp = ".*\\S.*", message = "must not be blank") String title,
    @Size(max = 1_000_000) String content,
    Long version,
    @Size(max = 500) String description) {

  public UpdateDocumentRequest(String title, String content, Long version) {
    this(title, content, version, null);
  }
}
