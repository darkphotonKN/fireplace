-- FS-QMRB1 R6: the plan page layout, one row per account (ADR-0021). No plan
-- in the key: the layout is the same on every plan. The cascade is the purge
-- on user deletion that ADR-0021 names as a cost.
CREATE TABLE IF NOT EXISTS plan_layouts (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    layout JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- update_updated_at_column() is the gateway's shared trigger function
-- (000011, 000012).
CREATE TRIGGER update_plan_layouts_updated_at
    BEFORE UPDATE ON plan_layouts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
