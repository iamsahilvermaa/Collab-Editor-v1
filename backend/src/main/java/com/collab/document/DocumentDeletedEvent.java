package com.collab.document;

import java.util.UUID;

/** The document was deleted. All connected sessions on it should be closed. */
public record DocumentDeletedEvent(UUID documentId) {}
