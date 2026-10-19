-- Section 5: shareable links (token-based, optional expiry).
CREATE TABLE document_links (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID         NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    token       VARCHAR(64)  NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ,           -- null = never expires
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  UUID         REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_document_links_token ON document_links (token);
CREATE INDEX ix_document_links_doc ON document_links (document_id);
