-- Recommended videos per plan (ADR-0019 clauses 1-2). The plan page used to
-- generate search terms with the model on every load; now it reads the set the
-- last Refresh videos press found, and only that press generates.
--
-- One row per plan, replaced on each refresh: the videos come from the plan's
-- focus and checklist, so every member of a shared plan sees the same set.
-- videos is the ordered list as the page shows it, [{title, url, source, type,
-- description}]. Plans are referenced by id only: plan-service owns them, so
-- there is no foreign key.
CREATE TABLE plan_video_suggestions (
    plan_id      UUID PRIMARY KEY,
    videos       JSONB NOT NULL CHECK (jsonb_typeof(videos) = 'array'),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- update_updated_at_column() is defined by migration 000001.
CREATE TRIGGER update_plan_video_suggestions_updated_at
    BEFORE UPDATE ON plan_video_suggestions
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();
