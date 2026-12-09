---
id: I-KK5FT-1
status: done
implements: FS-KK5FT
blocked_by: []
labels: [feature]
title: "FS-KK5FT slice 1: daily reset stored and saved by SetDayPlanReset, day plans carried forward on read when it is off"
---
Implements FS-KK5FT §Requirements R1–R24, R29, §API surface (Plane 2)

## What to Build

Everything server-side in insights-service, end to end through the gRPC surface, with no gateway
or client change yet. A per (user, plan) **daily reset** (`enabled`, `reset_hour` 0–12, default on
at 0) is stored, saved by a new RPC, and returned on every `DayPlanSettings`. With it off, a read
of a key with nothing stored for its kind **carries forward** the kind's most recent stored day,
entries and day ticks, in one transaction. Carried ticks never move the revision ladder.

- **Migration 000016** (`services/insights-service/migrations/000016_*.{up,down}.sql`): table
  `day_plan_resets` (PK (plan_id, user_id), `enabled` BOOLEAN NOT NULL, `reset_hour` SMALLINT NOT
  NULL CHECK 0–12, timestamps with the `update_updated_at_column()` trigger) and `day_ticks.carried`
  BOOLEAN NOT NULL DEFAULT false. Down drops both (R2, R20, R24).
- **The setting** (`internal/dayplan`): `Settings` gains the reset (enabled, hour); a reset store
  (read: default when no row; upsert); `Service.SetDayPlanReset(planID, userID, enabled, hour)`
  refuses an hour outside 0–12 with a new `ErrResetHourInvalid` (`ErrInvalidInput`, so
  `InvalidArgument`), checks access with `GetPlanProfile` as the caller, upserts and returns the
  whole settings (hours + reset). It writes nothing else: no day plan, tick, counter, ledger or
  `day_plan_settings` row (R3–R5). `present` and `SetDayPlanSettings` return the reset beside the
  hours (R6). Wire the store in `config/services.go` (`dayplan.Stores`).
- **Carry forward** (R8–R19): `GetDayPlan` (generated) and `GetCustomDayPlan` (custom), when the
  stored reset is off and `Find` / `FindCustom` find nothing, call one repository carry for
  (key, kind) in one transaction: pick the source (latest `plan_date` strictly before the key's,
  same plan, user, kind); `INSERT INTO day_plans … ON CONFLICT ON CONSTRAINT day_plans_key DO
  NOTHING RETURNING id` with the source's kind, `source`, `generated_at`, `plan_state_hash`, a new
  `draw_id`, `free_draw_used = false`; only if that inserted a row, copy the source draw's entries
  verbatim under the new draw with **fresh entry ids** (same positions, groups, labels, kinds,
  items, parents, texts, reasons, minutes, revision stamps), and copy the source date's day ticks
  for the copied entries' items to the key's date with the copy's entry id and `carried = true`
  (`ON CONFLICT ON CONSTRAINT day_ticks_key DO NOTHING`); when any tick was inserted, move the
  key's other row's `tick_version` in the same transaction (S9). Then read what the key serves. No
  model call, rules draw, ledger row, counter spend or plan-service read in the carry. `PlanMyDay`,
  adds, removes, ticks, unticks and both saves never carry (R16).
- **Carried ticks** (R20–R23): `Repository.Tick` reports when the item's tick for the date already
  exists and is carried, and `TickEntry` then skips its repair climb; `Repository.Untick` reports
  whether the deleted tick was carried (`DELETE … RETURNING carried`), and `UntickEntry` then skips
  `undoLadder`. A later ordinary tick moves the ladder as before.
- **Proto** (`common/api/proto/insights/insights.proto`): RPC `SetDayPlanReset`
  (`SetDayPlanResetRequest{plan_id, user_id, bool enabled, int32 hour}` →
  `SetDayPlanResetResponse{DayPlanSettings settings}`); `DayPlanSettings` gains `bool reset_enabled
  = 3`, `int32 reset_hour = 4`, always filled. `make proto-gen` with `/opt/homebrew/bin` first on
  PATH; never hand-edit the generated Go. Additions only.
- **gRPC handler** (`internal/insights/handler.go`): the new RPC through the existing `ErrorInfo`
  seam, and the reset fields on every `DayPlanSettings` it maps (GetDayPlan, PlanMyDay,
  SetDayPlanSettings, SetDayPlanReset).

Expected files: `services/insights-service/migrations/000016_*.up.sql` / `.down.sql`;
`internal/dayplan/{model.go, settings.go, settings_repository.go, service.go, custom.go,
repository.go, tick.go, fakes_test.go}` plus new files for the reset and the carry (e.g.
`reset.go`, `reset_repository.go`, `carry.go`, `carry_repository.go`) and their `_test.go`;
`internal/insights/handler.go`, `internal/insights/handler_day_plan_test.go`;
`config/services.go`; `common/api/proto/insights/{insights.proto, insights.pb.go,
insights_grpc.pb.go}`.

## Acceptance Criteria

- [ ] Migration 000016 up creates `day_plan_resets` (its CHECK refuses 13 and −1) and adds
      `day_ticks.carried` default false; down drops both.
- [ ] `GetDayPlan` / `PlanMyDay` for a user who never saved a reset carry `ResetEnabled = true`,
      `ResetHour = 0`, in `not_planned` and `planned` states.
- [ ] `SetDayPlanReset(false, 4)` returns the whole settings (hours unchanged, reset off at 4); the
      next read carries it; `asked` is unchanged; nothing else is written.
- [ ] `SetDayPlanSettings` returns the stored reset too and never writes `day_plan_resets`.
- [ ] An hour outside 0–12 is `InvalidArgument`; a plan the caller can't access is `NotFound`; on a
      shared plan one member's reset doesn't change another's.
- [ ] Reset on: reads of keys with nothing stored are `not_planned` and write nothing (existing tests
      pass unchanged).
- [ ] Reset off: `GetDayPlan` copies the most recent earlier generated plan (same source, groups,
      order, texts, reasons, minutes, stamps; fresh entry ids; free draw unused) and its ticks as
      carried; `GetCustomDayPlan` does the same for the custom kind; nothing stored earlier is
      `not_planned` with nothing written; an existing plan of the kind for the key (an emptied
      custom one included) is never overwritten.
- [ ] Concurrent reads of one uncarried key store one copy and both serve it (repository test
      against a real Postgres).
- [ ] A carry writes no ledger row and leaves the refresh counter untouched; `PlanMyDay` on a
      carried generated plan is not gated, draws, and is the free draw.
- [ ] Tick and untick through a carried entry id find the carried plan.
- [ ] Ticking over a carried tick leaves it carried and the ladder unchanged; unticking it deletes
      it with the ladder unchanged; a fresh tick afterwards moves the ladder.
- [ ] A carry inserting a tick moves the other kind's row's `tick_version`.
- [ ] `PlanMyDay`, add, remove, tick, untick and both saves never carry.
- [ ] The proto Go is regenerated, never hand-edited.
- [ ] Tests pass (`make test` in insights-service; DB tests on a throwaway Postgres container,
      removed after).

## Blocked By

None

## Spec Reference

FS-KK5FT §Requirements R1–R6 (the setting), R7 (the date as sent), R8–R19 (carry forward), R20–R24
(carried ticks, migration), R29 (proto); §API surface Plane 2; §Amendments A1, A3, B1; Edge States
"Reset off, …", "Two tabs read the new day at once", "Plan my day races the carry", "Plan again on a
carried plan", "Untick a carried tick", "Shared plan".

## TDD Approach

- RED: a service test (memStore) that with the reset off, `GetDayPlan` for a date with nothing
  stored and a ticked plan stored two days earlier returns that plan, planned, with new entry ids
  and its entry ticked; with the reset on it returns `not_planned`.
- GREEN: the reset store and the carry path in `GetDayPlan`, then the repository carry against a
  real database.
