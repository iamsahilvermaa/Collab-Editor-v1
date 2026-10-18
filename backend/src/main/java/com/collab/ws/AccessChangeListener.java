package com.collab.ws;

import com.collab.document.AccessChangedEvent;
import com.collab.document.DocumentDeletedEvent;
import com.collab.document.DocumentRenamedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Carries share, unshare, rename and delete (done over REST) to the live Yjs sockets.
 *
 * <p>AFTER_COMMIT: only when the database change really committed. A rolled back transaction must
 * not disconnect anybody. The relay tells the other servers itself (YjsBus), so this only calls the
 * local one. An error here must not break the REST response, hence the try/catch.
 */
@Component
public class AccessChangeListener {

  private static final Logger log = LoggerFactory.getLogger(AccessChangeListener.class);

  private final YjsRelayHandler yjs;

  public AccessChangeListener(YjsRelayHandler yjs) {
    this.yjs = yjs;
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onAccessChanged(AccessChangedEvent event) {
    try {
      yjs.accessChanged(event.documentId(), event.userId(), event.newAccess());
    } catch (RuntimeException e) {
      log.error(
          "[ws] access change not applied for document {}: {}", event.documentId(), e.getMessage());
    }
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onDocumentDeleted(DocumentDeletedEvent event) {
    try {
      yjs.documentDeleted(event.documentId());
    } catch (RuntimeException e) {
      log.error("[ws] delete not applied for document {}: {}", event.documentId(), e.getMessage());
    }
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onDocumentRenamed(DocumentRenamedEvent event) {
    try {
      yjs.titleChanged(event.documentId(), event.title());
    } catch (RuntimeException e) {
      log.error("[ws] rename not applied for document {}: {}", event.documentId(), e.getMessage());
    }
  }
}
