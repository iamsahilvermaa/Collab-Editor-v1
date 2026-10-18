-- Yjs move, phase 1: stores the binary updates of the new live-editing channel (/ws/yjs/{documentId}).
-- The server never reads these bytes. It only stores and relays them. A client later sends a full
-- snapshot, which replaces every older row (see YjsRelayHandler). Nothing in the old OT path uses
-- this table, so existing documents are not affected.
CREATE TABLE document_yjs_updates (
    id          BIGSERIAL   PRIMARY KEY,
    document_id UUID        NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    data        BYTEA       NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_document_yjs_updates_doc ON document_yjs_updates (document_id, id);
