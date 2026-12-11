package com.collab.document.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CreateDocumentRequest(
    @NotBlank @Size(max = 200) String title,
    @Size(max = 1_000_000) String content,
    @Size(max = 500) String description,
    String templateName) {

  public CreateDocumentRequest(String title, String content) {
    this(title, content, null, null);
  }
}
