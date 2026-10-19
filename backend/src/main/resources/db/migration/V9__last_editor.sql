-- Section 1: last editor tracking.
ALTER TABLE documents
    ADD COLUMN last_editor_id UUID REFERENCES users (id) ON DELETE SET NULL;

CREATE INDEX ix_documents_last_editor ON documents (last_editor_id);
