-- Step 2: users table (signup/login)
CREATE TABLE users (
    id            UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    email         VARCHAR(255) NOT NULL,
    display_name  VARCHAR(50)  NOT NULL,
    password_hash VARCHAR(100) NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Email hamesha lowercase mein save hota hai, to simple unique index kaafi hai
CREATE UNIQUE INDEX ux_users_email ON users (email);
