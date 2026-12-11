package com.collab.document.dto;

import java.util.List;
import java.util.UUID;

/** Request to move multiple documents to a folder. */
public record BulkFolderRequest(List<UUID> documentIds, UUID folderId) {}
