-- Step 2 Editor: document-level styles and themes, plus a document-level page
-- background colour that outlives a single browser's local view preference.
ALTER TABLE documents ADD COLUMN style VARCHAR(50) NOT NULL DEFAULT 'default';
ALTER TABLE documents ADD COLUMN theme VARCHAR(50) NOT NULL DEFAULT 'default';
ALTER TABLE documents ADD COLUMN page_background VARCHAR(7);

CREATE INDEX ix_documents_style ON documents (style);
