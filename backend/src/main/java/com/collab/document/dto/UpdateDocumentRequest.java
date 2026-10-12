package com.collab.document.dto;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Jo field bheja jayega wahi badlega (null = mat badlo). {@code version} bhejo to tabhi save hoga
 * jab wo server ke version se match kare, warna 409 (kisi aur ne beech mein edit kar diya). {@code
 * description} empty string bhejne se clear ho jata hai.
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
