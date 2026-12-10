-- Migration: drawing items and their documents (FS-KP5R3 R36, ADR-0022
-- Decision 2).
-- A drawing is a third item type. It is always top-level and never dated;
-- chk_note_not_done already keeps it undone. Its document and thumbnail live
-- beside the item in plan_drawings, never on the item row, so item reads stay
-- the size they are. Deleting the item (or its plan) deletes them.

ALTER TABLE checklist_items DROP CONSTRAINT chk_checklist_type;

ALTER TABLE checklist_items
    ADD CONSTRAINT chk_checklist_type      CHECK (type IN ('task', 'note', 'drawing')),
    ADD CONSTRAINT chk_drawing_top_level   CHECK (type <> 'drawing' OR parent_id IS NULL),
    ADD CONSTRAINT chk_drawing_undated     CHECK (type <> 'drawing' OR (start_date IS NULL AND due_date IS NULL));

-- document is opaque bytes, not JSONB: JSONB would normalize the JSON and not
-- return it unchanged (ADR-0022). version is 1 at create and +1 per save (R12).
CREATE TABLE plan_drawings (
    item_id        UUID PRIMARY KEY REFERENCES checklist_items(id) ON DELETE CASCADE,
    document       BYTEA NOT NULL,
    thumbnail      BYTEA NOT NULL,
    thumbnail_type TEXT NOT NULL CHECK (thumbnail_type IN ('image/webp', 'image/png')),
    version        BIGINT NOT NULL,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
