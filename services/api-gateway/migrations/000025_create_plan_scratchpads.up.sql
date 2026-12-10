-- FS-7VZMC R19: one shared scratchpad per plan. No FK on plan_id: plans live
-- in plan-service's database (ADR-0010), and the access check is plan-service's
-- (R21). version is the compare-and-set counter a save carries (R22).
CREATE TABLE IF NOT EXISTS plan_scratchpads (
    plan_id UUID PRIMARY KEY,
    text TEXT NOT NULL,
    version BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
