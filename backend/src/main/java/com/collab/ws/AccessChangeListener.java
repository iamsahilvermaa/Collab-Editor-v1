package com.collab.ws;

import com.collab.document.AccessChangedEvent;
import com.collab.document.DocumentDeletedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * REST taraf ke share/unshare/delete ko live WebSocket sessions tak pahunchata hai.
 *
 * <p>AFTER_COMMIT: sirf tab jab DB change sach mein commit ho gaya. Transaction rollback hua to
 * kisi ka connection nahi tootna chahiye. Listener ka error REST response ko kharab na kare, isliye
 * try/catch.
 */
@Component
public class AccessChangeListener {

  private static final Logger log = LoggerFactory.getLogger(AccessChangeListener.class);

  private final DocumentWebSocketHandler handler;

  public AccessChangeListener(DocumentWebSocketHandler handler) {
    this.handler = handler;
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onAccessChanged(AccessChangedEvent event) {
    try {
      handler.accessChanged(event.documentId(), event.userId(), event.newAccess());
    } catch (RuntimeException e) {
      log.error("[ws] access change lagu nahi hua doc {}: {}", event.documentId(), e.getMessage());
    }
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onDocumentDeleted(DocumentDeletedEvent event) {
    try {
      handler.documentDeleted(event.documentId());
    } catch (RuntimeException e) {
      log.error("[ws] delete lagu nahi hua doc {}: {}", event.documentId(), e.getMessage());
    }
  }
}
