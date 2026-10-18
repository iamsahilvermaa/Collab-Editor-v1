package com.collab.ws;

import java.util.UUID;
import java.util.function.BiConsumer;

/**
 * Where the Yjs updates of a document are kept (Postgres in production, memory in tests).
 *
 * <p>The numbering is the important part. Each document has its own counter. Storing an update
 * takes the next number inside one transaction, so the numbers 1, 2, 3 ... have no holes, and two
 * servers storing for the same document take turns. A snapshot replaces every row up to a number
 * and itself gets that number, so numbers stay in order and a reader can still tell which update it
 * is missing.
 */
public interface YjsStore {

  /**
   * Stores one update and returns its number. Throws {@link DocumentGoneException} if the document
   * was deleted.
   */
  long append(UUID documentId, byte[] data);

  /** Every stored row of the document, in increasing number order. */
  void replay(UUID documentId, BiConsumer<Long, byte[]> sink);

  /**
   * Replaces all rows numbered {@code upTo} or lower with one row {@code state} numbered {@code
   * upTo}. False (and nothing changes) when {@code upTo} is not a number that has been handed out.
   */
  boolean compact(UUID documentId, long upTo, byte[] state);

  final class DocumentGoneException extends RuntimeException {
    public DocumentGoneException(UUID documentId, Throwable cause) {
      super("document " + documentId + " no longer exists", cause);
    }
  }
}
