---
id: I-QMRB1-1
status: done
implements: FS-QMRB1
blocked_by: []
labels: [feature]
title: "FS-QMRB1 slice 1: read and save the plan layout through the gateway, end to end to a typed client function"
---
Implements FS-QMRB1 §Requirements (R1–R13), §API surface

## What to Build

The whole server side of the layout, from a new gateway table to two typed client functions.
After this slice `GET` and `PUT /api/preferences/plan-layout` work for a signed-in user. Nothing
changes in the UI yet: slice 2 renders from the layout.

**No new errcode (R10).** A rule breach or an unknown id is `400 · VALIDATION_FAILED`, built
with `apierr.Refusal(op, errcode.ValidationFailed, detail)`; a malformed body is huma's
`422 · VALIDATION_FAILED`. Nothing in `common/` changes.

**Migration (R6).** `services/api-gateway/migrations/<next>_create_plan_layouts_table.{up,down}.sql`.
**Take the next free number when you land**: I-7VZMC-2 adds a gateway migration too, so whichever
merges second renumbers. The table is `plan_layouts (user_id UUID PRIMARY KEY REFERENCES
users(id) ON DELETE CASCADE, layout JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT
now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`, with the usual `updated_at` trigger.

**Package `services/api-gateway/internal/planlayout` (R1–R12).**
- `model.go`: the ids (R1), the always-on and hideable sets (R2), the layout and row types (R3),
  and `Default()` (R5).
- `validate.go`: `Validate(Layout) error`, the one place the row rule lives (R4 a–f). It returns
  an error naming the first broken clause. Keep it a pure function with a table test per clause.
- `repository.go`: `Get(ctx, userID) (*Layout, bool, error)` and `Upsert(ctx, userID, Layout)`
  (`INSERT … ON CONFLICT (user_id) DO UPDATE`).
- `service.go`: `Get` returns the stored layout, or `Default()` without writing (R7). `Set`
  fills `side` with `right` where omitted, validates, upserts and returns the stored layout (R8).
  A `Validate` failure becomes `apierr.Refusal(op, errcode.ValidationFailed, detail)` (400) and
  nothing is written. Last write wins, with no version check (R11). No DELETE (R12).
- `typed_plan_layout.go`: `RegisterPlanLayoutOperations(api, svc, protect, secured)` registering
  `getPlanLayout` (`GET`) and `setPlanLayout` (`PUT`) at `/api/preferences/plan-layout`, both
  `Secured` behind `protect`. The user id comes from `auth.UserIDFromCtx` (missing →
  `apierr.ErrNoIdentity()`). Request types per §API surface: ids are plain strings with
  `maxLength:"64"`, arrays `maxItems:"16"`, `side` an enum `left,right` with `omitempty`,
  `section` with `omitempty`. No row-rule constraint goes in the schema (R9), and no user id goes
  in the body.

**Wiring.** Add a `PlanLayout` field to `APIDeps` in `config/api.go` and register the operations
in `RegisterAPI`. Build the repository and service from the gateway db in `config/routes.go`.
`cmd/openapi` passes empty deps, so registration must not call the service.

**Contract (R13).** Run `make -C services/api-gateway openapi client`. Never hand-edit
`openapi.yaml` or `client/src/api/generated/`. Then run `make -C services/api-gateway gates`: the
diff adds the two operations and their schemas only.

**Client wrapper.** `client/src/api/planLayout.ts`: `getPlanLayout(): Promise<PlanLayout>` and
`setPlanLayout(layout): Promise<PlanLayout>` through the generated `api.GET` / `api.PUT`, with
`apiErrorFrom` on error, in the style of `client/src/api/insights.ts`. Export the generated
`PlanLayout` and `PlanLayoutRow` types for slice 2's model.

Files expected to touch:
- `services/api-gateway/migrations/<next>_create_plan_layouts_table.up.sql`, `.down.sql` (new)
- `services/api-gateway/internal/planlayout/{model,validate,repository,service,typed_plan_layout}.go` (new)
- `services/api-gateway/internal/planlayout/{validate_test,service_test,typed_plan_layout_test}.go` (new; plus a repository test against the test DB if the package's peers have one)
- `services/api-gateway/config/api.go`, `services/api-gateway/config/routes.go`
- `services/api-gateway/openapi.yaml`, `client/src/api/generated/schema.d.ts` (regenerated)
- `client/src/api/planLayout.ts`, `client/src/api/planLayout.test.ts` (new)

## Acceptance Criteria

- [ ] `GET` with no stored row returns `200` with R5's default and writes no row.
- [ ] `PUT` with a valid layout returns `200` with the stored layout (`side` filled with `right` where omitted); a following `GET` returns the same.
- [ ] A second `PUT` replaces the first; the user still has one row.
- [ ] Nothing in `common/` changes.
- [ ] `PUT` answers `400 · VALIDATION_FAILED` and writes nothing for: three widgets beside a section, a widget row of three, an empty row, an id twice, an always-on section missing from the rows, an always-on section in `hidden`, an unknown id in a row, an unknown id in `hidden`.
- [ ] A layout that leaves out `videos` or a widget entirely is accepted.
- [ ] An unknown body member, a wrong type, a `side` outside the enum or a cap breach answers `422 · VALIDATION_FAILED`.
- [ ] No token answers `401 · UNAUTHENTICATED` on both. At least one error test asserts `Content-Type: application/problem+json`.
- [ ] One user's `PUT` never changes another user's `GET`; deleting a user deletes their row.
- [ ] `openapi.yaml` and the generated client are regenerated; `make -C services/api-gateway gates` passes, additive only.
- [ ] The client wrapper calls only the generated client and throws an `ApiError` carrying `code` on failure.
- [ ] Tests pass (`make test` in api-gateway, `npm test` in client).

## Blocked By

None.

## Spec Reference

FS-QMRB1 §Requirements R1–R13; §API surface (both rows, the schemas, no new errcode);
§Acceptance Criteria › Gateway; §Edge States (no stored layout, user deleted, two devices).
User stories 11, 12, 29, 32.

## TDD Approach

- RED: a `validate_test.go` table, one case per R4 clause, plus the default and a full valid
  layout with widgets on both sides.
- GREEN: `Validate`.
- Then the service (default on no row, side fill, a refusal writes nothing), the typed handler
  tests (status · code for each §API surface row), the wiring, regeneration, gates and the client
  wrapper.
