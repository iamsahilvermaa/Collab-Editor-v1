package com.collab.document.dto;

import com.collab.document.MemberRole;
import java.util.UUID;

public record MemberResponse(UUID userId, String email, String displayName, MemberRole role) {}
