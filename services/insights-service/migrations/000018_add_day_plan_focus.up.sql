-- Focus mode for the day plan (FS-BQ6GA R32): one transaction for the four
-- pieces of storage it needs.
--
-- day_plan_entries.skipped_at: when the user last pressed Skip for now on the
-- entry (R15); NULL is not skipped. Skipped entries go to the end of the focus
-- queue, oldest skip first. Added nullable: no table rewrite, and every
-- existing entry reads unskipped.
--
-- day_plans.orders_used: Order my day presses spent on the key (R12), at most
-- 5 per (user, plan, plan date), counted on the custom row. The CHECK makes an
-- overspend unrepresentable, whoever writes it. Every plan stored before this
-- migration has used none, so the column is added with a constant default: no
-- table rewrite, and every existing row reads 0.
--
-- day_plan_focus_styles: the user's focus style (R23), one row per user and
-- no plan, since it is an account-level preference that holds for every plan.
-- No row is the default, path. Users are referenced by id only: the gateway
-- owns them, so there is no foreign key.
--
-- generations.kind: Order my day is a metered model call of its own kind (R4,
-- ADR-0019). 000013's list with day_plan_order added.
BEGIN;

ALTER TABLE day_plan_entries ADD COLUMN skipped_at TIMESTAMPTZ NULL;

ALTER TABLE day_plans
    ADD COLUMN orders_used SMALLINT NOT NULL DEFAULT 0
    CONSTRAINT day_plans_orders_used_check CHECK (orders_used BETWEEN 0 AND 5);

CREATE TABLE day_plan_focus_styles (
    user_id     UUID PRIMARY KEY,
    focus_style TEXT NOT NULL CHECK (focus_style IN ('spotlight', 'up_next', 'path', 'deck')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- update_updated_at_column() is defined by migration 000001.
CREATE TRIGGER update_day_plan_focus_styles_updated_at
    BEFORE UPDATE ON day_plan_focus_styles
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE generations DROP CONSTRAINT generations_kind_check;
ALTER TABLE generations ADD CONSTRAINT generations_kind_check CHECK (kind IN (
    'daily_brief', 'step_suggestions', 'item_tree',
    'checklist_suggestion', 'video_terms', 'daily_suggestions',
    'day_plan', 'note_summary', 'day_plan_order'
));

COMMIT;
