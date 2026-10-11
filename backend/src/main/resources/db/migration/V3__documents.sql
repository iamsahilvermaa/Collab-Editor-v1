-- Step 3: documents + sharing
CREATE TABLE documents (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    title      VARCHAR(200) NOT NULL,
    content    TEXT         NOT NULL DEFAULT '',
    owner_id   UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    version    BIGINT       NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_documents_owner ON documents (owner_id);

-- Kisi document ko kis user ke saath share kiya gaya (owner yahan nahi aata)
CREATE TABLE document_members (
    id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID        NOT NULL REFERENCES documents (id) ON DELETE CASCADE,
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    role        VARCHAR(10) NOT NULL CHECK (role IN ('VIEWER', 'EDITOR')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ux_document_members UNIQUE (document_id, user_id)
);

CREATE INDEX ix_document_members_user ON document_members (user_id);
