package com.collab.document.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record CommentRequest(
    @NotBlank @Size(max = 4000) String text,
    UUID parentId) {}
