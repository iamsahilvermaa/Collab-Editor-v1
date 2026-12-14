package com.collab.ws;

import java.util.List;
import java.util.UUID;
import java.util.function.BiConsumer;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * {@link YjsStore} on Postgres (tables from V7 and V8).
 *
 * <p>{@code document_yjs_head} holds the last number given out for a document. Bumping it locks
 * that row until the transaction commits, so two servers storing for the same document wait for
 * each other and the numbers come out 1, 2, 3 ... with no holes (a rolled back transaction also
 * rolls back its bump).
 */
@Component
public class JdbcYjsStore implements YjsStore {

  private final JdbcTemplate jdbc;
  private final TransactionTemplate tx;

  public JdbcYjsStore(JdbcTemplate jdbc, PlatformTransactionManager transactionManager) {
    this.jdbc = jdbc;
    this.tx = new TransactionTemplate(transactionManager);
  }

  @Override
  public long append(UUID documentId, byte[] data) {
    try {
      // PostgreSQL executes this statement atomically. The head row is locked until the
      // insert commits, preserving gap-free sequence numbers without separate SQL round trips.
      Long seq =
          jdbc.queryForObject(
              "WITH next_seq AS ("
                  + "INSERT INTO document_yjs_head (document_id, seq) VALUES (?, 1) "
                  + "ON CONFLICT (document_id) DO UPDATE SET seq = document_yjs_head.seq + 1 "
                  + "RETURNING document_id, seq) "
                  + "INSERT INTO document_yjs_updates (document_id, seq, data) "
                  + "SELECT document_id, seq, ? FROM next_seq RETURNING seq",
              Long.class,
              documentId,
              data);
      if (seq == null) {
        throw new IllegalStateException("no sequence number returned");
      }
      return seq;
    } catch (DataIntegrityViolationException e) {
      // The only foreign key is the document: if it is gone, the document was deleted.
      Integer found =
          jdbc.queryForObject(
              "SELECT count(*) FROM documents WHERE id = ?", Integer.class, documentId);
      if (found == null || found == 0) {
        throw new DocumentGoneException(documentId, e);
      }
      throw e;
    }
  }

  @Override
  public void replay(UUID documentId, BiConsumer<Long, byte[]> sink) {
    jdbc.query(
        "SELECT seq, data FROM document_yjs_updates WHERE document_id = ? ORDER BY seq",
        rs -> {
          sink.accept(rs.getLong(1), rs.getBytes(2));
        },
        documentId);
  }

  @Override
  public boolean compact(UUID documentId, long upTo, byte[] state) {
    Boolean done =
        tx.execute(
            status -> {
              List<Long> head =
                  jdbc.queryForList(
                      "SELECT seq FROM document_yjs_head WHERE document_id = ? FOR UPDATE",
                      Long.class,
                      documentId);
              if (head.isEmpty() || upTo < 1 || upTo > head.get(0)) {
                return false;
              }
              jdbc.update(
                  "DELETE FROM document_yjs_updates WHERE document_id = ? AND seq <= ?",
                  documentId,
                  upTo);
              jdbc.update(
                  "INSERT INTO document_yjs_updates (document_id, seq, data) VALUES (?, ?, ?)",
                  documentId,
                  upTo,
                  state);
              return true;
            });
    return Boolean.TRUE.equals(done);
  }
}
