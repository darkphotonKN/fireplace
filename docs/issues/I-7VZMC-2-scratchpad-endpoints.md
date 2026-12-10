---
id: I-7VZMC-2
status: open
implements: FS-7VZMC
blocked_by: []
labels: [feature]
title: "FS-7VZMC slice 2: the shared scratchpad per plan, GET and PUT with a version check, end to end in api-gateway"
---
Implements FS-7VZMC §Requirements R19–R26, §API surface

## What to Build

A plan's scratchpad can be read and saved through the gateway contract, with the stale-save
refusal. No UI yet (slice 3).

**Storage.** One migration (next free number in `services/api-gateway/migrations/`; FS-QMRB1's
layout table may land one too, so take whatever is free when you land) creating
`plan_scratchpads` per R19: `plan_id` UUID PK (no FK), `text` TEXT NOT NULL, `version` BIGINT
NOT NULL, `updated_at` TIMESTAMPTZ NOT NULL DEFAULT NOW(). The down migration drops it.

**Package** `services/api-gateway/internal/scratchpad/` beside `internal/notes` (model,
repository, service, typed operations). The save is one atomic compare-and-set (R22): insert
with version 1 when the request version is 0 and no row exists, otherwise update `WHERE
version = $requested`; no row affected means stale. Unchanged text at the current version is a
no-op (R23). Length 0–10,000 code points, stored untrimmed; over the limit or a NUL → 400
`VALIDATION_FAILED`, decided here, with no `maxLength` in the schema (R24). No row → `{text: "",
version: 0, updatedAt: null}` and nothing written (R20).

**Access.** Both operations ask the existing owner-or-member seam first, exactly as the notes
operations do (`PlanAccess.RequireMember` from `deps.PlanAccess`): a stranger or a missing plan
gets 404 `NOT_FOUND`; a nil checker fails closed (R21).

**Errors.** Add `VersionConflict Code = "VERSION_CONFLICT"` to `common/errcode/errcode.go`
(additive, with a doc comment in the file's style; nothing else in `common/` changes). Add a
409 helper in `internal/apierr` beside `Refusal` that answers a problem with a chosen code
(R26).

**Contract.** Register `getPlanScratchpad` and `putPlanScratchpad` (Huma) at
`/api/plans/{id}/scratchpad` per §API surface, wire the service in `config/routes.go` and
`config/api.go`, then run `make openapi client` and `make gates`. Never hand-edit
`openapi.yaml` or `client/src/api/generated/`.

## Acceptance Criteria

- [ ] The migration creates the table per R19; down drops it.
- [ ] GET with no row → 200 empty state, no row written.
- [ ] PUT v0 with no row → 200 v1; PUT from the current version → v+1; PUT of unchanged text at
      the current version → 200, version unchanged.
- [ ] PUT stale (lower or higher), or v0 when a row exists → 409 `VERSION_CONFLICT`, nothing
      written; two concurrent PUTs from one version → one 200 and one 409 (repository test
      against Postgres).
- [ ] Exactly 10,000 code points (multi-byte included) is stored; 10,001 → 400; a NUL → 400;
      `""` is stored.
- [ ] Missing or mistyped `text` or `version`, a negative `version`, an unknown member → 422.
- [ ] Owner and member read and write the same row; stranger and missing plan → 404 on both
      operations; unauthenticated → 401.
- [ ] The 409 and one 400 asserted as `application/problem+json` with their codes.
- [ ] `make openapi client` regenerates; `make gates` and `make test` pass.
- [ ] No change to plan-service, insights-service, or `common/` beyond the one constant; no
      existing endpoint's shape changes.

## Blocked By

None

## Spec Reference

FS-7VZMC §Requirements R19–R26; §API surface; §User Stories 11, 13, 18; §Acceptance Criteria
"Scratchpad (api-gateway)"; §Edge States scratchpad server rows.

## Predicted files

`services/api-gateway/migrations/0000NN_create_plan_scratchpads.{up,down}.sql`,
`services/api-gateway/internal/scratchpad/{model.go, repository.go, service.go,
typed_scratchpad.go}` and their tests, `services/api-gateway/internal/apierr/problem.go` (+ test),
`services/api-gateway/config/{routes.go, api.go}`, `common/errcode/errcode.go`,
`services/api-gateway/openapi.yaml` (regenerated), `client/src/api/generated/*` (regenerated).

## TDD Approach

- RED: typed-operation test: a PUT with a version below the stored one answers 409 with code
  `VERSION_CONFLICT`, and the stored text is unchanged.
- GREEN: the conditional update plus the 409 helper.
