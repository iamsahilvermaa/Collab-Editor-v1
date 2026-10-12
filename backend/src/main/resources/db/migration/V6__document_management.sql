-- Section 1: description, trash (soft delete) and per-user stars.
ALTER TABLE documents
    ADD COLUMN description VARCHAR(500) NOT NULL DEFAULT '',
    ADD COLUMN deleted_at  TIMESTAMPTZ;

CREATE INDEX ix_documents_deleted ON documents (owner_id, deleted_at);

-- Star is personal: each user stars documents for themselves only.
CREATE TABLE document_stars (
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    document_id UUID        NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, document_id)
);
