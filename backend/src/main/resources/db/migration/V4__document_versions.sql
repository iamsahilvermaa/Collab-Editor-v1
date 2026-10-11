-- Step 6: version history. Har row document ka ek purana text (snapshot) hai.
CREATE TABLE document_versions (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID         NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    content     TEXT         NOT NULL,
    kind        VARCHAR(12)  NOT NULL CHECK (kind IN ('AUTO', 'MANUAL', 'PRE_RESTORE')),
    label       VARCHAR(100),
    created_by  UUID         REFERENCES users (id) ON DELETE SET NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_document_versions_doc ON document_versions (document_id, created_at DESC);
