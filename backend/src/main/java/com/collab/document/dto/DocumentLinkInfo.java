package com.collab.document.dto;

import java.time.Instant;
import java.util.UUID;

/** Public share link info for the UI. */
public record DocumentLinkInfo(
    UUID id,
    String token,
    Instant expiresAt,
    Instant createdAt,
    boolean expired) {}
