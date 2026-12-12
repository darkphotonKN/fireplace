-- FS-Y3QMN R1: refuse to run while a guest (or any row without an email or a
-- password) exists, rather than deleting it. Restoring NOT NULL would fail on
-- such a row anyway; this says why, before anything is dropped.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM users WHERE email IS NULL OR password IS NULL) THEN
        RAISE EXCEPTION 'users has rows with no email or password (guests); delete or claim them before rolling back 000027';
    END IF;
END
$$;

DROP TABLE IF EXISTS ai_allowance_usage;
ALTER TABLE users ALTER COLUMN password SET NOT NULL;
ALTER TABLE users ALTER COLUMN email SET NOT NULL;
ALTER TABLE users DROP COLUMN IF EXISTS role;
