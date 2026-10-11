package com.collab.ws;

import com.collab.document.Access;
import java.util.UUID;

/** Client ko bheji jaane wali "kaun connected hai" info. */
public record PeerInfo(UUID userId, String displayName, Access access) {}
