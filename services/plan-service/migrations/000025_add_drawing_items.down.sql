-- Reverses 000025. Restoring the type check fails while drawing rows exist:
-- delete them first (FS-KP5R3 R36).

DROP TABLE IF EXISTS plan_drawings;

ALTER TABLE checklist_items DROP CONSTRAINT IF EXISTS chk_drawing_undated;
ALTER TABLE checklist_items DROP CONSTRAINT IF EXISTS chk_drawing_top_level;
ALTER TABLE checklist_items DROP CONSTRAINT IF EXISTS chk_checklist_type;

ALTER TABLE checklist_items
    ADD CONSTRAINT chk_checklist_type CHECK (type IN ('task', 'note'));
