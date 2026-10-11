package com.collab.document;

import java.util.UUID;

/** Document delete ho gaya. Is par connected sab sessions band hone chahiye. */
public record DocumentDeletedEvent(UUID documentId) {}
