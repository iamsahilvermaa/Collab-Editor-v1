package com.collab.ws;

import java.util.UUID;

/**
 * Where the HTML copy of a page goes. The live page is the Yjs document, but search, the document
 * list, print and version history read plain HTML from {@code documents.content}. One editor per
 * document sends that copy over the Yjs socket (frame tag {@link YjsRelayCore#COPY}), and this is
 * what stores it.
 */
public interface DocumentCopies {

  /** Stores {@code html} as the current copy of the page. May throw; the relay only logs it. */
  void save(UUID documentId, UUID userId, String html);
}
