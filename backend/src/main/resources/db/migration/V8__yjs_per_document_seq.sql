-- Yjs move, phase 5: a gap-free sequence number PER DOCUMENT.
--
-- Phase 1 numbered updates with the table-wide BIGSERIAL `id`. That has holes (other documents use
-- the same counter) and, with several servers, a client cannot tell "I missed an update" from "that
-- number belongs to another document". A snapshot that says "I have everything up to N" would then
-- be unsafe. With a per-document counter that only moves inside the transaction that stores the
-- update, rows are numbered 1, 2, 3 ... with no holes, so a client can see a missing one.

ALTER TABLE document_yjs_updates ADD COLUMN seq BIGINT;

-- Number whatever phase 1 already stored, oldest first.
UPDATE document_yjs_updates u
   SET seq = r.rn
  FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY document_id ORDER BY id) AS rn
          FROM document_yjs_updates) r
 WHERE u.id = r.id;

ALTER TABLE document_yjs_updates ALTER COLUMN seq SET NOT NULL;

DROP INDEX IF EXISTS ix_document_yjs_updates_doc;
CREATE UNIQUE INDEX ux_document_yjs_updates_doc_seq ON document_yjs_updates (document_id, seq);

-- The last number handed out for each document. Bumping it takes a row lock that lasts until the
-- transaction commits, so two servers storing updates for the same document take turns.
CREATE TABLE document_yjs_head (
    document_id UUID   PRIMARY KEY REFERENCES documents (id) ON DELETE CASCADE,
    seq         BIGINT NOT NULL
);

INSERT INTO document_yjs_head (document_id, seq)
SELECT document_id, MAX(seq) FROM document_yjs_updates GROUP BY document_id;
