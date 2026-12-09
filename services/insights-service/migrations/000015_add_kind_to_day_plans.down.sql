-- Custom day plans go first (FS-QVWTD R8): their entries cascade, and only
-- then do the old key, source, position and reason constraints hold again.
-- Day ticks made through custom entries are kept: they are keyed by item, not
-- by entry.
BEGIN;

DELETE FROM day_plans WHERE kind = 'custom';

ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_draw_position_key,
    ADD CONSTRAINT day_plan_entries_draw_position_key UNIQUE (draw_id, position);

ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_reason_check,
    ADD CONSTRAINT day_plan_entries_reason_check CHECK (btrim(reason) <> '');
ALTER TABLE day_plan_entries ALTER COLUMN reason SET NOT NULL;

ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_position_check,
    ADD CONSTRAINT day_plan_entries_position_check CHECK (position BETWEEN 0 AND 5);

ALTER TABLE day_plans
    DROP CONSTRAINT day_plans_custom_kind_iff_source,
    DROP CONSTRAINT day_plans_source_check,
    ADD CONSTRAINT day_plans_source_check CHECK (source IN ('ai', 'rules'));

ALTER TABLE day_plans
    DROP CONSTRAINT day_plans_key,
    ADD CONSTRAINT day_plans_key UNIQUE (plan_id, user_id, plan_date);

ALTER TABLE day_plans DROP COLUMN kind;

COMMIT;
