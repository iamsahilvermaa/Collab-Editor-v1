package com.collab.document;

import java.util.UUID;

/**
 * A user's access to a document changed or was removed. {@code newAccess == null} means access was
 * removed. The WebSocket layer listens for this and closes or updates the live connection.
 */
public record AccessChangedEvent(UUID documentId, UUID userId, Access newAccess) {

  public boolean removed() {
    return newAccess == null;
  }
}
