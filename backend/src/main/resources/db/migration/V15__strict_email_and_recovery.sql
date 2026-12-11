-- One-time re-verification: old verified flags are not reliable proof of mailbox ownership.
-- Documents and user IDs are preserved. The owner can request a new verification link.
ALTER TABLE users ALTER COLUMN email_verified SET DEFAULT FALSE;
UPDATE users SET email_verified = FALSE, verify_token_hash = NULL,
    verify_expires_at = NULL, verify_sent_at = NULL;
ALTER TABLE users ADD COLUMN recovery_email VARCHAR(255);
ALTER TABLE users ADD COLUMN pending_recovery_email VARCHAR(255);
ALTER TABLE users ADD COLUMN recovery_token_hash VARCHAR(64);
ALTER TABLE users ADD COLUMN recovery_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN recovery_sent_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN recovery_reminder_at TIMESTAMPTZ;
CREATE INDEX ix_users_recovery_email ON users (recovery_email);
