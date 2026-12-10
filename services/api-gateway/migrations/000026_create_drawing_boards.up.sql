-- FS-KP5R3 R14: the Drawing board, one per account (ADR-0021, ADR-0022). The
-- document is the client's opaque JSON, stored as bytes and returned as sent.
-- version is the compare-and-set counter a save carries (R12). The cascade
-- deletes the board with its account (R18).
--
-- The link names the plan drawing the board was last copied into (R29). No FK
-- on the plan or item: they live in plan-service's database (ADR-0010), so
-- deleting either leaves the link pointing at nothing (R18, R31). The four
-- link columns are all set or all null.
CREATE TABLE IF NOT EXISTS drawing_boards (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    document BYTEA NOT NULL,
    version BIGINT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    linked_plan_id UUID NULL,
    linked_item_id UUID NULL,
    linked_copy_version BIGINT NULL,
    linked_board_version BIGINT NULL,
    CONSTRAINT drawing_boards_link_whole CHECK (
        (linked_plan_id IS NULL AND linked_item_id IS NULL
            AND linked_copy_version IS NULL AND linked_board_version IS NULL)
        OR
        (linked_plan_id IS NOT NULL AND linked_item_id IS NOT NULL
            AND linked_copy_version IS NOT NULL AND linked_board_version IS NOT NULL)
    )
);
