-- The custom day plan (FS-QVWTD R1-R4): a key (plan, user, plan date) holds
-- at most one generated day plan, drawn by Plan my day, and at most one custom
-- one, built by the user an item at a time. Both live in day_plans and
-- day_plan_entries, told apart by kind, so a custom plan reuses entries, day
-- ticks (FindByEntry's join on draw_id) and the revision ladder unchanged.
--
-- Safe on a database that already holds day plans: kind is added with a
-- constant default, so every existing row reads 'generated' without a table
-- rewrite, and every constraint is swapped inside this one transaction, so no
-- moment exists where the table is keyed by neither the old key nor the new.
BEGIN;

ALTER TABLE day_plans
    ADD COLUMN kind TEXT NOT NULL DEFAULT 'generated'
    CONSTRAINT day_plans_kind_check CHECK (kind IN ('generated', 'custom'));

ALTER TABLE day_plans
    DROP CONSTRAINT day_plans_key,
    ADD CONSTRAINT day_plans_key UNIQUE (plan_id, user_id, plan_date, kind);

-- A custom plan is never drawn: its source is 'custom', and only its source.
ALTER TABLE day_plans
    DROP CONSTRAINT day_plans_source_check,
    ADD CONSTRAINT day_plans_source_check CHECK (source IN ('ai', 'rules', 'custom')),
    ADD CONSTRAINT day_plans_custom_kind_iff_source CHECK ((kind = 'custom') = (source = 'custom'));

-- A custom plan holds up to 20 entries with no reason (FS-QVWTD R2, D4). The
-- generated plan's own bounds (6 entries, a non-blank reason) stay enforced
-- where they are today, in validation and the rules draw.
ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_position_check,
    ADD CONSTRAINT day_plan_entries_position_check CHECK (position BETWEEN 0 AND 19);

ALTER TABLE day_plan_entries ALTER COLUMN reason DROP NOT NULL;
ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_reason_check,
    ADD CONSTRAINT day_plan_entries_reason_check CHECK (reason IS NULL OR btrim(reason) <> '');

-- A custom plan's entries are mutable in place: a remove closes the gap by
-- moving every later entry up one, in one UPDATE (FS-QVWTD R4). A
-- non-deferrable unique constraint is checked row by row and can trip over
-- the row the shift has not moved yet; a deferrable one, even INITIALLY
-- IMMEDIATE, is checked once at the end of the statement.
ALTER TABLE day_plan_entries
    DROP CONSTRAINT day_plan_entries_draw_position_key,
    ADD CONSTRAINT day_plan_entries_draw_position_key UNIQUE (draw_id, position) DEFERRABLE INITIALLY IMMEDIATE;

COMMIT;
