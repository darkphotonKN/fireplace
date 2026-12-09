---
id: I-KK5FT-5
status: done
implements: FS-KK5FT
blocked_by: [I-KK5FT-4]
labels: [feature]
title: "FS-KK5FT slice 5: keepTodos on setDayPlanReset and resetKeepTodos on DayPlanSettings, contract and generated client"
---
Implements FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down §Requirements R58–R61, §API surface

## What to Build

The HTTP surface for keep, through the gateway and the regenerated client, with no UI yet.

- **Gateway** (`services/api-gateway/internal/insights/typed_day_plan.go`):
  - `SetDayPlanResetRequest` gains `KeepTodos bool` with `json:"keepTodos,omitempty"`, optional and
    defaulting to false, with a `doc` saying what keep does with the reset on and that the reset
    off ignores it (R58).
  - `DayPlanSettingsResponse` gains `ResetKeepTodos bool` with `json:"resetKeepTodos"`, always
    present and with no `omitempty`, and a `doc` in the style of `resetEnabled` (R59).
  - The `setDayPlanReset` description adds keep (R58).
  - `DayPlanService.SetDayPlanReset` gains `keep`, and the handler passes `in.Body.KeepTodos`.
- **Adapter** (`services/api-gateway/internal/gateway/insights/client.go`): send `KeepTodos`. In
  `toDayPlanSettings`, map `GetResetKeepTodos()`; the nil default stays keep false (R60).
- **Fakes**: `services/api-gateway/config/api_test.go`'s fake service, and any other implementer of
  `DayPlanService`, takes the new parameter.
- **Contract**: in `services/api-gateway`, run `make openapi client`, then `make gates
  OASDIFF=/Users/kranti/Documents/Code/Go/fireplace/services/api-gateway/.tools/oasdiff`. oasdiff
  must report no breaking change; an optional request member and a response member are additive. If
  it calls the change breaking, stop and escalate (charter). Regenerate `openapi.yaml` and
  `client/src/api/generated/` together and never hand-edit them (R61).
- **Client fixtures only**: every client fixture that builds a `DayPlanSettings` gains
  `resetKeepTodos: false`, so `npm run build` type-checks. Do **not** change
  `client/src/api/insights.ts`'s `setDayPlanReset` signature or anything in
  `client/src/components/DayPlanReset.tsx`; both belong to I-KK5FT-7. The generated body's
  `keepTodos` is optional, so today's call still compiles, and it saves keep off until then.

Expected files:
- `services/api-gateway/internal/insights/typed_day_plan.go` and `typed_day_plan_test.go`
- `services/api-gateway/internal/gateway/insights/client.go` and `client_test.go`
- `services/api-gateway/config/api_test.go`
- `services/api-gateway/openapi.yaml` (generated)
- `client/src/api/generated/schema.d.ts` (generated)
- fixtures in `client/src/components/DayPlanSection.test.tsx` and
  `client/src/app/plan/[planId]/layout.test.tsx`, plus `client/src/api/insights.test.ts` if it
  builds `DayPlanSettings`

## Acceptance Criteria

- [ ] `PUT /api/insights/day-plan/reset {planId, enabled: true, hour: 4, keepTodos: true}` returns
      `200` with `resetKeepTodos: true`, and the next `getDayPlan` carries the same.
- [ ] The same PUT without `keepTodos` forwards `keep_todos = false` and returns `resetKeepTodos:
      false`.
- [ ] `keepTodos: "yes"` returns `422 · VALIDATION_FAILED` and is never forwarded. The existing
      422 cases are unchanged.
- [ ] `getDayPlan`, `planMyDay`, `setDayPlanSettings` and `setDayPlanReset` always carry
      `resetKeepTodos`, false for a user who never saved.
- [ ] `openapi.yaml` declares `keepTodos` as an optional boolean in the request and `resetKeepTodos`
      as a required boolean in `DayPlanSettings`. It and `client/src/api/generated/` are
      regenerated together.
- [ ] `make gates` is green with no breaking finding. `common/errcode` is unchanged and there is no
      new operation.
- [ ] Tests pass: `make test` in api-gateway; `npm test`, `npm run lint` and `npm run build` in
      client.

## Blocked By

I-KK5FT-4 (the proto fields and the RPC parameter this slice sends and maps).

## Spec Reference

FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down:
- §Requirements R58 (the body), R59 (the response field), R60 (the adapter) and R61 (regeneration,
  gates)
- §API surface
- User Story 38
- Edge States "Old client (or any caller) PUTs without `keepTodos`" and "Plan not accessible"

## TDD Approach

- RED: a typed handler test. `setDayPlanReset` with `keepTodos: true` reaches the service with
  keep true and returns `resetKeepTodos: true`; without it, keep false; with `"yes"`, 422 and the
  service is not called.
- GREEN: the field on the request and response types, the handler and the adapter mapping.
