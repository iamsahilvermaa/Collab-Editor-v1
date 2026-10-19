package com.collab.document.dto;

import java.time.Instant;

public record DocumentLinkRequest(
    Instant expiresAt) {}
