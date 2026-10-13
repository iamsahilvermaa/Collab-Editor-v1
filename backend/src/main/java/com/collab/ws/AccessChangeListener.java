package com.collab.ws;

import com.collab.document.AccessChangedEvent;
import com.collab.document.DocumentDeletedEvent;
import com.collab.document.DocumentRenamedEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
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

  /** Step 9: cluster mode mein event sab servers tak jata hai (owner ko wahi lagta hai). */
  private ObjectProvider<ClusterCoordinator> cluster;

  public AccessChangeListener(DocumentWebSocketHandler handler) {
    this.handler = handler;
  }

  @Autowired(required = false)
  void setCluster(ObjectProvider<ClusterCoordinator> cluster) {
    this.cluster = cluster;
  }

  private ClusterCoordinator coordinator() {
    return cluster == null ? null : cluster.getIfAvailable();
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onAccessChanged(AccessChangedEvent event) {
    try {
      ClusterCoordinator cl = coordinator();
      if (cl != null) {
        cl.publishAccessChange(event.documentId(), event.userId(), event.newAccess());
      } else {
        handler.accessChanged(event.documentId(), event.userId(), event.newAccess());
      }
    } catch (RuntimeException e) {
      log.error("[ws] access change lagu nahi hua doc {}: {}", event.documentId(), e.getMessage());
    }
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onDocumentDeleted(DocumentDeletedEvent event) {
    try {
      ClusterCoordinator cl = coordinator();
      if (cl != null) {
        cl.publishDocumentDeleted(event.documentId());
      } else {
        handler.documentDeleted(event.documentId());
      }
    } catch (RuntimeException e) {
      log.error("[ws] delete lagu nahi hua doc {}: {}", event.documentId(), e.getMessage());
    }
  }

  @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
  public void onDocumentRenamed(DocumentRenamedEvent event) {
    try {
      ClusterCoordinator cl = coordinator();
      if (cl != null) {
        cl.publishDocumentRenamed(event.documentId(), event.title());
      } else {
        handler.documentRenamed(event.documentId(), event.title());
      }
    } catch (RuntimeException e) {
      log.error("[ws] rename lagu nahi hua doc {}: {}", event.documentId(), e.getMessage());
    }
  }
}
