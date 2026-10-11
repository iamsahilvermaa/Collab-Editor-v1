package com.collab.document;

import java.util.UUID;

/**
 * Kisi user ka kisi document par access badla ya hata. {@code newAccess == null} ka matlab access
 * hata diya gaya. WebSocket layer ise sunkar live connection band ya update karti hai.
 */
public record AccessChangedEvent(UUID documentId, UUID userId, Access newAccess) {

  public boolean removed() {
    return newAccess == null;
  }
}
