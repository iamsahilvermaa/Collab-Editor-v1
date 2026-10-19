-- Section 4: comments on documents (threaded, with resolve/reopen).
CREATE TABLE document_comments (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID         NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    parent_id   UUID         REFERENCES document_comments (id) ON DELETE CASCADE,
    author_id   UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    text        TEXT         NOT NULL,
    resolved    BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_document_comments_doc ON document_comments (document_id, created_at);
CREATE INDEX ix_document_comments_parent ON document_comments (parent_id);
CREATE INDEX ix_document_comments_author ON document_comments (author_id);
