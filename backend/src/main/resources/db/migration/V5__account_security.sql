-- Batch 2: email verification aur two-step verification (2FA)

-- Purane users verified maane jaate hain (unhe lock-out nahi karna)
ALTER TABLE users ADD COLUMN email_verified     BOOLEAN     NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN verify_token_hash  VARCHAR(64);
ALTER TABLE users ADD COLUMN verify_expires_at  TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN verify_sent_at     TIMESTAMPTZ;

-- 2FA: secret, on/off, aur backup codes (sirf SHA-256 hash, comma se alag)
ALTER TABLE users ADD COLUMN totp_secret        VARCHAR(64);
ALTER TABLE users ADD COLUMN totp_enabled       BOOLEAN     NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN backup_code_hashes TEXT;

CREATE UNIQUE INDEX ux_users_verify_token ON users (verify_token_hash)
    WHERE verify_token_hash IS NOT NULL;
