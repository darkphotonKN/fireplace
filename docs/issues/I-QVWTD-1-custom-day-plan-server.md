---
id: I-QVWTD-1
status: done
implements: FS-QVWTD
blocked_by: []
labels: [feature]
title: "FS-QVWTD slice 1: custom day plan stored and served by insights-service (migration, add, remove, read, candidates RPCs)"
---
Implements FS-QVWTD §Requirements R1–R17, R19–R21, §API surface (Plane 2), §Amendments A1–A3

## What to Build

The whole server side of My day inside insights-service, end to end through storage, service,
proto and gRPC handler, with FireIntelligence's generated plan behaving exactly as before. No HTTP
surface yet (slice 2).

- **Migration 000015** (`services/insights-service/migrations/000015_add_kind_to_day_plans.{up,down}.sql`):
  `day_plans.kind` (`generated` | `custom`, existing rows `generated`); `day_plans_key` becomes
  UNIQUE (plan_id, user_id, plan_date, kind); `source` CHECK gains `custom`, with `kind = custom`
  iff `source = custom`; `day_plan_entries.position` CHECK widens to 0–19; `reason` nullable, CHECK
  NULL or non-blank; the per-draw unique position allows a remove to close the gap (deferrable, or
  renumber in two steps). Down deletes custom rows first and restores every old constraint (R1,
  R2, R8).
- **Repository** (`internal/dayplan/repository.go`): `Find`, `Save`'s insert (conflict target) and
  conditional update are scoped to `kind = generated` (R6). `FindByEntry` reads the joined row's
  kind and returns that kind's plan, so tick / untick of a custom entry work unchanged (R13).
  `bumpTickVersion` stays unscoped across both rows of the key (R7, S8). New custom-plan store
  methods (for example in `custom_repository.go`): find the custom plan for a key; add an entry in
  one transaction that creates the row on first add (one `draw_id` for its life, `source` and
  `kind` custom, empty hash), locks the key's custom row, returns unchanged when the item is
  already there, refuses at 20, and appends at the next position (R3–R5, R9, R11); remove an entry
  by id for the user, closing the gap (R4, R12). Entries carry `reason` NULL (read back as `""`),
  `minutes` NULL, `group_position` 0 and a fixed internal label (S13).
- **Service** (`internal/dayplan`, for example `custom.go`, `candidates.go`): `GetCustomDayPlan`,
  `AddCustomDayPlanEntry`, `RemoveCustomDayPlanEntry`, `ListDayPlanCandidates`. Each checks the
  date rule (`guided.NewDayKey`, D9; candidates take no date, S2) and plan access through
  plan-service as the caller (`GetPlanProfile` → NotFound, R9, R12, R14, R17). Add reads
  `ListPlanItems` and refuses a non-pickable item (R16) with `ErrItemNotPickable`, a full plan with
  `ErrCustomDayPlanFull`; it stamps `revision = N` on a learning plan when revision N is due for the
  date (R10, reuse `dueRevisions` / `stampRevisions`). Read fills `ticked` from `day_ticks` and
  `revisionsEnabled` as `present` does (R14). Candidates are the pickable items in tree order with
  parent id and text for children, filtered by trimmed `q` case-insensitively on item or parent
  text (R17). None of them calls the generator, the rules draw, the refresh counter, the ledger or
  the settings store (R15). `model.go` gains the kind, `SourceCustom` and `MaxCustomEntries = 20`.
- **Errors** (`common/errcode/errcode.go`): `CUSTOM_DAY_PLAN_FULL`, `DAY_PLAN_ITEM_NOT_PICKABLE`
  (R19). `internal/insights/handler.go` maps them with `commongrpc.WithCode(codes.FailedPrecondition, …)`
  like `DAY_PLAN_ENTRY_NOT_TICKABLE`.
- **Proto** (`common/api/proto/insights/insights.proto`): RPCs `GetCustomDayPlan`,
  `AddCustomDayPlanEntry`, `RemoveCustomDayPlanEntry`, `ListDayPlanCandidates`; messages
  `CustomDayPlan`, `DayPlanCandidate` and the request/response pairs (§API surface, Plane 2).
  Additions only. `make proto-gen` at the repo root; never hand-edit the generated Go.
- **gRPC handler** (`services/insights-service/internal/insights/handler.go`): the four RPCs,
  identity from metadata and `user_id` (ADR-0001), errors through the existing `ErrorInfo` seam.

## Acceptance Criteria

- [ ] Migration 000015 up/down round-trips on a database holding generated plans; after up, the old
      rows are `generated`; after down, the old constraints hold again.
- [ ] Every existing `internal/dayplan` test passes unchanged; with a custom plan stored on the same
      key, `GetDayPlan` / `PlanMyDay` return the same plan, hash, gate, counter and fallback.
- [ ] `GetCustomDayPlan` with no adds returns `not_planned` and no entries, with no model call.
- [ ] First add creates the plan; adds append in order with the item's text and parent, no reason,
      no minutes; a due revision is stamped.
- [ ] Re-adding an item returns the plan unchanged, even at 20; the 21st distinct add is
      `FailedPrecondition` + `CUSTOM_DAY_PLAN_FULL`; concurrent adds (repository test against the
      real database) never exceed 20 nor store one item twice.
- [ ] A done, archived, note, unknown or other-plan item is refused with `DAY_PLAN_ITEM_NOT_PICKABLE`,
      including a done item with a revision due.
- [ ] Remove deletes and closes the gap; leaves the item's day tick and ladder; a second remove,
      another user's entry and a generated plan's entry are NotFound.
- [ ] Ticking a custom entry through `TickDayPlanEntry` stores the shared tick; the generated plan's
      entry for the same item reads ticked; untick from either removes it; a custom tick moves both
      rows' `tick_version` (an in-flight generated redraw loses).
- [ ] Candidates: tree order, parent id/text on children, `q` case-insensitive on item or parent
      text, blank `q` = all.
- [ ] Out-of-window dates are `BRIEF_DATE_OUT_OF_RANGE`; an inaccessible plan is NotFound on every op;
      shared-plan members have separate custom plans.
- [ ] No ledger row and no counter change from any of the four RPCs.
- [ ] Proto Go regenerated, never hand-edited; `make build-all` / `make check-builds` green (the
      gateway still compiles against the widened client).
- [ ] Tests pass (`make test` in insights-service).

## Blocked By

None

## Spec Reference

FS-QVWTD §Requirements R1–R17 (storage, add/remove/read, pickable items), R19–R21 (codes, proto,
naming), §API surface Plane 2, §Amendments A1–A3, §Edge States (server rows), §Spec defaults S2,
S3, S5–S8, S12–S15. User stories 2, 5, 8–11, 13, 15–18, 22–28, 31.

## TDD Approach

- RED: a repository test that stores a generated plan and a custom plan for one key and reads each
  back by kind (fails on the old unique key).
- GREEN: migration 000015 plus kind-scoped `Find` / `Save` and the custom add.
- Then service tests with the fakes in `fakes_test.go`: idempotent add before cap, full, not
  pickable, revision stamp, remove leaves the tick, candidates order and filter.

## Expected files

- `services/insights-service/migrations/000015_add_kind_to_day_plans.up.sql`, `.down.sql` (new)
- `services/insights-service/internal/dayplan/repository.go`, `repository_test.go`
- `services/insights-service/internal/dayplan/custom.go`, `custom_test.go`,
  `custom_repository.go`, `custom_repository_test.go`, `candidates.go`, `candidates_test.go` (new;
  names indicative)
- `services/insights-service/internal/dayplan/model.go`, `service.go` (store interfaces),
  `fakes_test.go`, `tick_test.go` / `tick_repository_test.go` (custom-entry and shared-tick cases)
- `services/insights-service/internal/insights/handler.go`, `handler_day_plan_test.go`
- `services/insights-service/config/services.go` (only if wiring changes)
- `common/api/proto/insights/insights.proto` and its regenerated Go under `common/api/proto/insights/`
- `common/errcode/errcode.go`
