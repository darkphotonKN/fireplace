---
id: I-BQ6GA-1
status: done
implements: FS-BQ6GA
blocked_by: []
labels: [feature]
title: "FS-BQ6GA slice 1: migration 000018, the insights proto for order, skip and focus style, the order-limit code and the ledger kind"
---
Implements FS-BQ6GA §Requirements R12–R15, R17, R23, R25, R32, R37 (errcode only), R39, §API surface (gRPC)

## What to Build

The foundation every other slice builds on, with no behaviour yet. It is the **only** slice that
writes the insights proto, so later slices never contend for it.

- **Migration 000018**
  (`services/insights-service/migrations/000018_add_day_plan_focus.{up,down}.sql`), one
  transaction, commented the way 000016/000017 are (R32):
  - `day_plan_entries.skipped_at TIMESTAMPTZ NULL` (R15);
  - `day_plans.orders_used SMALLINT NOT NULL DEFAULT 0 CHECK (orders_used BETWEEN 0 AND 5)` (R12);
  - `day_plan_focus_styles (user_id UUID PRIMARY KEY, focus_style TEXT NOT NULL CHECK (focus_style
    IN ('spotlight','up_next','path','deck')), created_at, updated_at)` with the
    `update_updated_at_column()` trigger (R23);
  - `generations_kind_check` widened with `'day_plan_order'` (copy 000013's list, add one).
  - Down reverses each; no table rewrite either way.
- **Proto** (`common/api/proto/insights/insights.proto`, single writer, R39):
  `rpc OrderCustomDayPlan(OrderCustomDayPlanRequest{plan_id, user_id, date}) returns
  (OrderCustomDayPlanResponse{string outcome; CustomDayPlan plan})`;
  `rpc SkipDayPlanEntry(SkipDayPlanEntryRequest{entry_id, user_id}) returns
  (SkipDayPlanEntryResponse{DayPlanEntry entry})`;
  `rpc SetFocusStyle(SetFocusStyleRequest{user_id, focus_style}) returns
  (SetFocusStyleResponse{string focus_style})`;
  `DayPlanEntry.skipped_at` (`google.protobuf.Timestamp`, 11); `DayPlanSettings.focus_style`
  (string, 6); `CustomDayPlan.orders_remaining` (int32, 5). Comments in the neighbours' style.
  Regenerate with `make proto-gen` at the repo root with `PATH=/opt/homebrew/bin:$PATH`; never
  hand-edit `insights.pb.go` / `insights_grpc.pb.go`. The insights handler must still compile
  (the embedded unimplemented server answers the new RPCs until slices 2–4); the gateway must still
  build.
- **Codes:** `common/errcode/errcode.go` gains `DayPlanOrderLimit Code = "DAY_PLAN_ORDER_LIMIT"`
  (429, ResourceExhausted, comment in the style of `BriefRefreshLimitReached`) (R13, R37).
  `internal/ai/meter.go` gains `KindDayPlanOrder Kind = "day_plan_order"` (R4).
- **Domain types only** (`internal/dayplan/model.go`, `settings.go`): `Entry.SkippedAt *time.Time`,
  `CustomDayPlan.OrdersRemaining int`, `Settings.FocusStyle FocusStyle` with the four constants and
  `DefaultFocusStyle = FocusStylePath`. No reads or writes of them yet.

Expected files:
- `services/insights-service/migrations/000018_add_day_plan_focus.up.sql`, `.down.sql`
- `common/api/proto/insights/insights.proto`, `insights.pb.go`, `insights_grpc.pb.go` (generated)
- `common/errcode/errcode.go`
- `services/insights-service/internal/ai/meter.go` (and its test if kinds are enumerated there)
- `services/insights-service/internal/dayplan/model.go`, `settings.go`

Postgres for the migration check: a throwaway container only, never `fireplace_postgres*`.

## Acceptance Criteria
- [ ] 000018 applies on a database at 000017 holding day plans and ticks, every existing entry reads
      `skipped_at` NULL and every row `orders_used` 0; down returns to 000017 cleanly.
- [ ] A ledger row of kind `day_plan_order` inserts; an unknown style is refused by the CHECK.
- [ ] `make proto-gen` output is committed with the proto; `make check-builds` passes.
- [ ] `DAY_PLAN_ORDER_LIMIT` and `day_plan_order` exist; nothing serves them yet.
- [ ] Tests pass (`make test` in insights-service).

## Blocked By
None

## Spec Reference
FS-BQ6GA §Requirements R12–R15, R17, R23, R25, R32, R37, R39; §API surface (gRPC rows).

## TDD Approach
- RED: a migration test (or repository test setup) asserting the new columns, table and kind exist.
- GREEN: 000018.
