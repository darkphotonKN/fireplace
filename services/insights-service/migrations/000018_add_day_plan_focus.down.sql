-- Skips, order counts and focus styles go with their columns and table. Rows
-- recorded as day_plan_order would violate the narrowed check, so they go
-- first, as 000013's down does for note_summary.
BEGIN;

DELETE FROM generations WHERE kind = 'day_plan_order';
ALTER TABLE generations DROP CONSTRAINT generations_kind_check;
ALTER TABLE generations ADD CONSTRAINT generations_kind_check CHECK (kind IN (
    'daily_brief', 'step_suggestions', 'item_tree',
    'checklist_suggestion', 'video_terms', 'daily_suggestions',
    'day_plan', 'note_summary'
));

DROP TABLE IF EXISTS day_plan_focus_styles;
ALTER TABLE day_plans DROP COLUMN IF EXISTS orders_used;
ALTER TABLE day_plan_entries DROP COLUMN IF EXISTS skipped_at;

COMMIT;
