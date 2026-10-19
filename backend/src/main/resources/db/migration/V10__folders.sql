-- Section 1: folders (nested, owned, with permission inheritance).
CREATE TABLE folders (
    id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id    UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    parent_id   UUID         REFERENCES folders (id) ON DELETE CASCADE,
    name        VARCHAR(200) NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX ix_folders_owner ON folders (owner_id);
CREATE INDEX ix_folders_parent ON folders (parent_id);

ALTER TABLE documents ADD COLUMN folder_id UUID REFERENCES folders (id) ON DELETE SET NULL;
CREATE INDEX ix_documents_folder ON documents (folder_id);
