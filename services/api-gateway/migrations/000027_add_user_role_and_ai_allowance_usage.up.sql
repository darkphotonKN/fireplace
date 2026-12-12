-- FS-Y3QMN R1, R2 (ADR-0023, ADR-0024).
--
-- A guest is a real users row with role 'guest' and no email or password, so
-- both columns drop NOT NULL. email stays UNIQUE: Postgres lets many rows hold
-- NULL in a UNIQUE column. Every existing row becomes 'member' through the
-- default.
ALTER TABLE users
    ADD COLUMN role TEXT NOT NULL DEFAULT 'member'
        CONSTRAINT users_role_known CHECK (role IN ('guest', 'member'));
ALTER TABLE users ALTER COLUMN email DROP NOT NULL;
ALTER TABLE users ALTER COLUMN password DROP NOT NULL;

-- The per-role AI allowance ledger: one row per user, allowance and server UTC
-- day. A reservation is a conditional increment while count < limit; a give
-- back decrements, never below 0. The cascade drops the ledger with its user.
CREATE TABLE IF NOT EXISTS ai_allowance_usage (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    allowance TEXT NOT NULL,
    day DATE NOT NULL,
    count INT NOT NULL CHECK (count >= 0),
    PRIMARY KEY (user_id, allowance, day)
);
