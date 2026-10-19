-- Section 5: add COMMENTER role to sharing.
ALTER TABLE document_members
    DROP CONSTRAINT ux_document_members;

ALTER TABLE document_members
    ADD CONSTRAINT chk_document_members_role
        CHECK (role IN ('VIEWER', 'COMMENTER', 'EDITOR'));

-- Re-create the unique index under a stable name.
CREATE UNIQUE INDEX IF NOT EXISTS ux_document_members ON document_members (document_id, user_id);
