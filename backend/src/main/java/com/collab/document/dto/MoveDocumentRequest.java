package com.collab.document.dto;

import java.util.UUID;

public record MoveDocumentRequest(
    UUID folderId) {}
