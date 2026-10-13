package com.collab.document;

import java.util.UUID;

/** Document ka title badla. WebSocket layer ise room ke sab logon ko live bhejti hai. */
public record DocumentRenamedEvent(UUID documentId, String title) {}
