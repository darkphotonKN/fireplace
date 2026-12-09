-- Every keep goes back to off (FS-KK5FT §Change R57). Plans carried under
-- keep stay as ordinary rows: only the setting goes.
BEGIN;

ALTER TABLE day_plan_resets DROP COLUMN IF EXISTS keep_entries;

COMMIT;
