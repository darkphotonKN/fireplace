-- Carried plans and ticks stay as ordinary rows (FS-KK5FT R24): only the mark
-- and the setting go.
BEGIN;

ALTER TABLE day_ticks DROP COLUMN IF EXISTS carried;
DROP TABLE IF EXISTS day_plan_resets;

COMMIT;
