-- Only invalidate outstanding legacy verification links, not verified accounts.
UPDATE users SET verify_token_hash = NULL, verify_expires_at = NULL, verify_sent_at = NULL
WHERE email_verified = FALSE;
ALTER TABLE users ADD COLUMN auth_version BIGINT NOT NULL DEFAULT 0;
CREATE TABLE email_otp_challenges (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose VARCHAR(16) NOT NULL CHECK (purpose IN ('VERIFY', 'RESET')),
    code_hash VARCHAR(64) NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    sent_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    window_started TIMESTAMPTZ NOT NULL,
    sends INTEGER NOT NULL DEFAULT 1,
    consumed BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, purpose)
);
