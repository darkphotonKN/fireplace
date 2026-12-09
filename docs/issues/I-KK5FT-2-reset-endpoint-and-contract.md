---
id: I-KK5FT-2
status: done
implements: FS-KK5FT
blocked_by: [I-KK5FT-1]
labels: [feature]
title: "FS-KK5FT slice 2: setDayPlanReset endpoint, reset fields on DayPlanSettings, contract and client api wrapper"
---
Implements FS-KK5FT §Requirements R25–R28, R30–R32, R44, §API surface

## What to Build

The HTTP surface for the daily reset, through the gateway and the generated client, with no UI
yet.

- **Gateway** (`services/api-gateway/internal/insights/typed_day_plan.go`):
  `DayPlanSettingsResponse` gains `resetEnabled` (boolean) and `resetHour` (integer, minimum 0,
  maximum 12), both always present, no `omitempty` (R28). New typed Huma op `setDayPlanReset`,
  `PUT /api/insights/day-plan/reset`, behind the same `authorize(planId)` as `setDayPlanSettings`:
  body `planId` (uuid, required), `enabled` (boolean, required), `hour` (integer, required,
  minimum 0, maximum 12), writable fields only, identity from the JWT; response `200`
  DayPlanSettings; errors 401, 403, 404, 422, 503 (R25–R27, R32). The description says the setting
  is per user, shared by both plans, never plans or carries, and applies from the next read (R26).
  `DayPlanService` gains `SetDayPlanReset`.
- **Adapter** (`services/api-gateway/internal/gateway/insights/client.go`): the new RPC, and the
  reset fields mapped on every `DayPlanSettings` (getDayPlan, planMyDay, setDayPlanSettings,
  setDayPlanReset).
- **Contract**: `make openapi client` in `services/api-gateway`; commit `openapi.yaml` and
  `client/src/api/generated/` together; `make gates` green with no breaking finding (additive).
  No new error code; no plan-service change; nothing named `dailyReset` (R30, R31).
- **Client api module** (`client/src/api/insights.ts`): `setDayPlanReset(planId, enabled, hour)`
  over the generated client, throwing `ApiError` like `setDayPlanSettings`, documented the same way
  (R44). `DayPlanSettings` picks up the two fields from the generated schema.
- **Fixtures**: every client fixture that builds a `DayPlanSettings` gains `resetEnabled: true,
  resetHour: 0`, so `npm run build`'s type check passes; gateway test fixtures likewise. Mechanical,
  no behaviour change.

Expected files: `services/api-gateway/internal/insights/typed_day_plan.go`,
`services/api-gateway/internal/insights/typed_day_plan_test.go`,
`services/api-gateway/internal/gateway/insights/client.go` (and its test if any),
`services/api-gateway/openapi.yaml`, `client/src/api/generated/schema.d.ts`,
`client/src/api/insights.ts`, `client/src/api/insights.test.ts`, and the fixtures in
`client/src/components/DayPlanSection.test.tsx`, `client/src/app/plan/[planId]/layout.test.tsx`
and `client/src/test/` that build `DayPlanSettings`.

## Acceptance Criteria

- [ ] `PUT /api/insights/day-plan/reset {planId, enabled: false, hour: 4}` returns `200` with
      `{…hours fields, resetEnabled: false, resetHour: 4}`; the next `getDayPlan` carries the same.
- [ ] `getDayPlan`, `planMyDay` and `setDayPlanSettings` responses always carry `resetEnabled` and
      `resetHour` (`true` / `0` for a user who never saved).
- [ ] `hour` −1, 13, 24, `4.5`, a string, a missing `enabled` or `hour`, an unknown member or a
      malformed `planId` return `422 · VALIDATION_FAILED`, never forwarded.
- [ ] A plan the caller can't access returns `404 · NOT_FOUND`; insights unreachable returns
      `503 · SERVICE_UNAVAILABLE`.
- [ ] `setDayPlanReset` in `client/src/api/insights.ts` sends the body and throws an `ApiError`
      carrying the problem's `code` on failure (unit test).
- [ ] `openapi.yaml` and `client/src/api/generated/` are regenerated together, never hand-edited;
      `make gates` is green with no breaking finding; `common/errcode` is unchanged.
- [ ] Tests pass (`make test` in api-gateway; `npm test`, `npm run lint`, `npm run build` in client).

## Blocked By

I-KK5FT-1 (the RPC and the proto fields this slice calls and maps).

## Spec Reference

FS-KK5FT §Requirements R25–R28 (the op, its description, validation, the new fields), R30–R32
(naming, regeneration, common errors), R44 (client wrapper); §API surface; §Amendments A4; Edge
States "Plan not accessible".

## TDD Approach

- RED: a typed handler test that `setDayPlanReset` with `hour: 13` is `422` and never reaches the
  service, and with `{enabled: false, hour: 4}` returns the service's settings with
  `resetEnabled: false, resetHour: 4`.
- GREEN: the request/response types, the registration and the adapter mapping.
