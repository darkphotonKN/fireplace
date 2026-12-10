---
id: I-BQ6GA-2
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-1]
labels: [feature]
title: "FS-BQ6GA slice 2: Skip for now on day plan entries in insights-service (SkipDayPlanEntry, skippedAt on every entry)"
---
Implements FS-BQ6GA §Requirements R15–R22, §Edge States, §API surface (gRPC SkipDayPlanEntry)

## What to Build

insights-service stores and serves a skip on an entry of either plan kind. Nothing reaches HTTP yet.

- **Reads** (`internal/dayplan/repository.go`): `find`'s entry select reads `e.skipped_at`;
  `entryRow` and `toGroups` carry it to `Entry.SkippedAt`, so `Find`, `FindCustom` and
  `FindByEntry` serve it on generated and custom entries (R17).
- **The operation** (`internal/dayplan/skip.go`, new; `Store` gains `SkipEntry`): `Service.SkipDayPlanEntry(entryID,
  userID)` finds the entry through the caller's current draws (the `FindByEntry` lookup), applies
  the date rule to its plan date, checks plan access with `GetPlanProfile` as the caller, sets
  `skipped_at = NOW()` on that entry in that draw, and returns the entry as served (tick, revisions
  switch, `SkippedAt`) (R16). Not found anywhere current → `ErrEntryNotFound` (R18). It writes
  nothing else: no tick, no `tick_version`, no ladder, counter or ledger (R19).
- **Copies start unskipped** (R22): assert, don't change, that `CarryForward`'s insert and `Save`'s
  entry insert never copy `skipped_at` (add tests; touch the SQL only if they do).
- **Handler** (`internal/insights/handler.go`): `SkipDayPlanEntry` RPC, `toPBEntry` fills
  `skipped_at`; errors through the existing mapper (404, date out of range).
- **Fakes**: `fakes_test.go` store keeps skips.

Expected files:
- `services/insights-service/internal/dayplan/skip.go` (new), `skip_test.go` (new),
  `repository.go`, `repository_test.go`, `service.go` (Store interface), `fakes_test.go`,
  `carry_repository_test.go`, `tick_repository_test.go` (redraw pin unskipped)
- `services/insights-service/internal/insights/handler.go`, `handler_day_plan_test.go`

Hotspot: `handler.go`, `fakes_test.go` and `service.go` are also written by I-BQ6GA-3 and -4; in a
shared worktree run them one after another, or keep each edit to its own functions.

## Acceptance Criteria
- [ ] Skipping a generated and a custom entry sets `skippedAt`; skipping again moves it later.
- [ ] Another user's, a removed custom, or a replaced-draw entry is NotFound; a plan date outside
      the window is `BRIEF_DATE_OUT_OF_RANGE`; a lost plan access is NotFound.
- [ ] A skip leaves ticks, `tick_version`, revisions, counters and the ledger untouched.
- [ ] Carry, keep and redraw-pinned copies read `skippedAt` unset.
- [ ] Tests pass.

## Blocked By
I-BQ6GA-1

## Spec Reference
FS-BQ6GA §Requirements R15–R22; User Stories 10–14; §Edge States (skip rows).

## TDD Approach
- RED: `SkipDayPlanEntry` on a fake custom entry returns it with `SkippedAt` set.
- GREEN: the service method and the store's `SkipEntry`.
