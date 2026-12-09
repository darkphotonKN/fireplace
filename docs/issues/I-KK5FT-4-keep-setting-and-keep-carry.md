---
id: I-KK5FT-4
status: done
implements: FS-KK5FT
blocked_by: []
labels: [feature]
title: "FS-KK5FT slice 4: keep to-dos stored and saved by SetDayPlanReset, and the keep carry (entries, no ticks) on read"
---
Implements FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down §Requirements R46–R57, R60, §API surface (Plane 2)

## What to Build

insights-service learns **Keep to-dos**. It stores the value, saves it through `SetDayPlanReset`,
returns it on every `DayPlanSettings`, and, with the reset on and keep on, carries the last stored
day's entries forward on read without their ticks. Nothing reaches HTTP yet.

- **Migration 000017**
  (`services/insights-service/migrations/000017_add_keep_entries_to_day_plan_resets.{up,down}.sql`):
  `ALTER TABLE day_plan_resets ADD COLUMN keep_entries BOOLEAN NOT NULL DEFAULT false`. The default
  is a constant, so there is no rewrite. The down migration drops the column. Comment it the way
  000016 is commented (R47).
- **Proto** (`common/api/proto/insights/insights.proto`, single writer): `SetDayPlanResetRequest`
  gains `bool keep_todos = 5`, and `DayPlanSettings` gains `bool reset_keep_todos = 5`, each with a
  comment in the style of the neighbouring fields (R60). Regenerate with `make proto-gen` from the
  repo root, with `PATH=/opt/homebrew/bin:$PATH`, and never hand-edit `insights.pb.go` /
  `insights_grpc.pb.go`. The gateway must still build: it doesn't read the new fields until
  I-KK5FT-5.
- **The setting** (`internal/dayplan/settings.go`, `settings_repository.go`):
  - `Reset` gains `Keep bool`, and `DefaultReset` keeps it false (R46).
  - `resetRow`, `DayPlanReset` and `SaveDayPlanReset` read and upsert `keep_entries` together with
    `enabled` and `reset_hour` (R47).
  - `Service.SetDayPlanReset` gains `keep` and saves all three (R48). Its hour check, plan access
    and "writes nothing else" are unchanged.
- **The keep carry** (`internal/dayplan/carry.go`, `carry_repository.go`):
  - `Service.carries` answers which carry a read makes: none (reset on, keep off), full (reset off,
    whatever keep holds) or keep (reset on, keep on) (R50).
  - `findCarried` and `findCarriedCustom` pass that answer to `Repository.CarryForward`, which takes
    whether to copy ticks. Without ticks it skips the other row's `FOR UPDATE` lock, the `day_ticks`
    copy and the `tick_version` bump. Source, row, entries and the once-per-key insert are unchanged
    (R51).
  - Update the doc comments (the carry is no longer reset-off only).
- **Handler** (`internal/insights/handler.go`): `SetDayPlanReset` passes `req.GetKeepTodos()`, and
  `toPBSettings` fills `ResetKeepTodos` (R60). The `DayPlanService` interface there gains the
  parameter.
- **Fakes and tests**: `fakes_test.go`'s reset store keeps `Keep`; extend `settings_test.go`,
  `settings_repository_test.go`, `carry_test.go`, `carry_repository_test.go` and
  `handler_day_plan_test.go`.

Expected files:
- `services/insights-service/migrations/000017_add_keep_entries_to_day_plan_resets.up.sql`
- `services/insights-service/migrations/000017_add_keep_entries_to_day_plan_resets.down.sql`
- `common/api/proto/insights/insights.proto`, `insights.pb.go`, `insights_grpc.pb.go` (generated)
- `services/insights-service/internal/dayplan/` `settings.go`, `settings_repository.go`,
  `settings_repository_test.go`, `settings_test.go`, `carry.go`, `carry_repository.go`,
  `carry_repository_test.go`, `carry_test.go` and `fakes_test.go`
- `services/insights-service/internal/insights/` `handler.go` and `handler_day_plan_test.go`

Postgres for repository tests: a throwaway container only, never `fireplace_postgres*`.

## Acceptance Criteria

- [ ] Migration 000017 up adds `keep_entries` NOT NULL DEFAULT false. Existing rows read false, and
      the down migration drops it.
- [ ] `DayPlanReset` with no row returns on / 0 / keep false. `SaveDayPlanReset` upserts and returns
      all three.
- [ ] `SetDayPlanReset(…, enabled: true, hour: 4, keep: true)` returns settings with keep true. The
      next read's settings carry it. Nothing is written to `day_plans`, `day_plan_entries`,
      `day_ticks`, the counter, the ledger or `day_plan_settings`. Hour 13 is still
      `ErrResetHourInvalid`.
- [ ] Reset on, keep on: `GetDayPlan` on a key with no generated plan, with one stored three days
      earlier with ticks, stores a copy. The copy has the same source, groups, labels, order, texts,
      reasons, minutes and revision stamps, fresh entry ids and `free_draw_used` false, and every
      entry reads unticked. No `day_ticks` row is written and the other row's `tick_version` is
      unchanged.
- [ ] Reset on, keep on: `GetCustomDayPlan` does the same for the custom kind.
- [ ] Reset on, keep on, the item already ticked on the key's date: that entry reads ticked.
- [ ] Reset on, keep off: `not_planned`, nothing written. Reset off with keep on or off: the full
      carry, ticks marked carried, as before.
- [ ] Keep carry with nothing earlier: `not_planned`, nothing written. Keep carry with the key already
      holding the kind: no carry.
- [ ] Two concurrent keep-carry reads of one key store one copy.
- [ ] A tick on a keep-carried entry is an ordinary tick (`carried` false) and climbs the ladder; an
      untick undoes it.
- [ ] `PlanMyDay`, add, remove, tick, untick, `SetItemRevisions` and both saves never carry.
- [ ] gRPC `SetDayPlanReset` with `keep_todos` absent stores false. `DayPlanSettings.reset_keep_todos`
      is filled on every response that carries settings.
- [ ] No model call, no ledger row, no refresh spent on any carry.
- [ ] `make check-builds` (repo root) green; `make test` in insights-service passes.

## Blocked By

None.

## Spec Reference

FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down:
- §Requirements R46–R49 (the setting), R50–R57 (the keep carry) and R60 (proto, handler)
- §API surface, Plane 2
- User Stories 21–23, 26–30 and 37
- Edge States: the "Reset on, keep on" rows, "Keep toggled on while the reset is off", "Reset turned
  on with keep already on", the kept item archived / deleted / done rows, "Item ticked today through
  the other plan", tick / untick of a kept entry, the revision stamp row, Plan again, two tabs,
  Plan my day races

## TDD Approach

- RED: a `carry_test.go` case: reset on, keep on, a stored generated plan two days back with a tick.
  `GetDayPlan` for today serves the copy with every entry unticked, and the fake store's
  `CarryForward` was asked for no ticks.
- GREEN: `Reset.Keep`, `carries` answering the keep carry, and `CarryForward`'s ticks flag.
- Then a `carry_repository_test.go` case against Postgres: the keep carry writes entries and no
  `day_ticks`, and leaves the other row's `tick_version` unchanged.
