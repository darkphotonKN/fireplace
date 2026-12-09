-- Keep to-dos (FS-KK5FT §Change: Keep the same to-dos, R46-R47): a third
-- field of the user's daily reset, per plan. With the reset on and keep on,
-- a read of a day with no plan of its kind copies the last stored day's
-- entries, without their day ticks; with the reset off it is kept, and
-- ignored. Off by default, so nobody's day changes until they ask.
--
-- Every reset stored before this migration is keep off, so the column is
-- added with a constant default: no table rewrite, and every existing row
-- reads false.
BEGIN;

ALTER TABLE day_plan_resets ADD COLUMN keep_entries BOOLEAN NOT NULL DEFAULT false;

COMMIT;
