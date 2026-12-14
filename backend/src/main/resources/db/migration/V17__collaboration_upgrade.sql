-- Additive upgrade: preserve existing accounts, documents, and share links.
-- V11 added a new check but the original V3 check still blocked COMMENTER.
ALTER TABLE document_members DROP CONSTRAINT IF EXISTS document_members_role_check;
ALTER TABLE document_links ADD COLUMN role VARCHAR(10) NOT NULL DEFAULT 'VIEWER' CHECK (role IN ('VIEWER','COMMENTER','EDITOR'));
ALTER TABLE document_links ADD COLUMN recipient_email VARCHAR(255);
ALTER TABLE document_links ADD COLUMN accepted_at TIMESTAMPTZ;
ALTER TABLE document_links ADD COLUMN declined_at TIMESTAMPTZ;
ALTER TABLE document_links ADD COLUMN delivery_status VARCHAR(16) NOT NULL DEFAULT 'NOT_REQUESTED';
CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  bio VARCHAR(500) NOT NULL DEFAULT '',
  avatar BYTEA CHECK (octet_length(avatar) <= 262144),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE document_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body VARCHAR(4000) NOT NULL CHECK (length(trim(body)) > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_document_messages_history ON document_messages(document_id, created_at DESC, id DESC);
CREATE INDEX ix_document_links_recipient ON document_links(recipient_email, created_at DESC) WHERE recipient_email IS NOT NULL;
