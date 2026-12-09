-- The daily reset (FS-KK5FT R1-R2, R20, R24): one user's setting, per plan,
-- for when their day plans start fresh, and the mark on the day ticks a carry
-- forward copies.
--
-- day_plan_resets: on (the default) at reset_hour, a whole local hour 0-12
-- (12am-12pm), or off. No row is the default, on at 0. Per user: on a shared
-- plan (FS-12ZMF) every member has their own. It is not day_plan_settings,
-- whose row means "hours asked": saving the reset must never ask the hours.
-- Plans are referenced by id only: plan-service owns them, so there is no
-- foreign key. The CHECK makes an out-of-range hour unrepresentable, whoever
-- writes it.
--
-- day_ticks.carried: true on a tick a read copied forward with the reset off.
-- A carried tick never moves the revision ladder. Every tick stored before
-- this migration is an ordinary one, so the column is added with a constant
-- default: no table rewrite, and every existing row reads false.
BEGIN;

CREATE TABLE day_plan_resets (
    plan_id    UUID NOT NULL,
    user_id    UUID NOT NULL,
    enabled    BOOLEAN NOT NULL,
    reset_hour SMALLINT NOT NULL CHECK (reset_hour BETWEEN 0 AND 12),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (plan_id, user_id)
);

-- update_updated_at_column() is defined by migration 000001.
CREATE TRIGGER update_day_plan_resets_updated_at
    BEFORE UPDATE ON day_plan_resets
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

ALTER TABLE day_ticks ADD COLUMN carried BOOLEAN NOT NULL DEFAULT false;

COMMIT;
