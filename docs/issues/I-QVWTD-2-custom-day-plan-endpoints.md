---
id: I-QVWTD-2
status: done
implements: FS-QVWTD
blocked_by: [I-QVWTD-1]
labels: [feature]
title: "FS-QVWTD slice 2: typed gateway endpoints for the custom day plan and pickable items, contract and client api regenerated"
---
Implements FS-QVWTD §Requirements R18–R22, §API surface

## What to Build

The HTTP surface of My day, through the gateway, the generated contract and the client's api
module. No UI (slice 3).

- **Gateway client** (`services/api-gateway/internal/gateway/insights/client.go`): the four new
  insights RPCs, returning domain errors untouched for `apierr` (as the day plan calls do).
- **Typed Huma ops** (`services/api-gateway/internal/insights/typed_day_plan.go`, or a sibling
  `typed_custom_day_plan.go` registered beside `RegisterDayPlanOperations`):
  - `getCustomDayPlan` `GET /api/insights/day-plan/custom` (`planId`, `date`), guarded by the same
    `authorizer` as `getDayPlan`;
  - `addCustomDayPlanEntry` `POST /api/insights/day-plan/custom/entries` (body `planId`, `date`,
    `itemId`, all required), same `authorizer`;
  - `removeCustomDayPlanEntry` `DELETE /api/insights/day-plan/custom/entries/{id}`, entry-scoped
    like `untickDayPlanEntry`, `204`;
  - `listDayPlanCandidates` `GET /api/insights/day-plan/candidates` (`planId` required, `q`
    optional, maxLength 200), same `authorizer`.
  Response types `CustomDayPlanResponse` (`planId`, `date`, `status` enum, `entries`
  `DayPlanEntryResponse[]` never null) and `DayPlanCandidatesResponse` / `DayPlanCandidateResponse`
  (§API surface). `DayPlanEntryResponse.reason`'s doc adds that it is empty on custom entries; its
  shape does not change (S1). Each op's `Errors` lists 400 / 401 / 403 / 404 / 422 / 503 as
  §API surface says, and its description names the codes.
- **Contract**: `make openapi client` in `services/api-gateway`; commit `openapi.yaml` and
  `client/src/api/generated/` together; `make gates` green with no breaking finding (additive).
- **Client api module** (`client/src/api/insights.ts`): `CustomDayPlan` and `DayPlanCandidate`
  types from the generated schema, and `getCustomDayPlan(planId, date)`,
  `addCustomDayPlanEntry(planId, date, itemId)`, `removeCustomDayPlanEntry(entryId)`,
  `listDayPlanCandidates(planId, q?)` wrappers that throw the problem's `code` like their siblings.

## Acceptance Criteria

- [ ] The four ops exist as typed Huma handlers; request types carry writable fields only; identity
      from the JWT.
- [ ] `addCustomDayPlanEntry` maps `CUSTOM_DAY_PLAN_FULL` and `DAY_PLAN_ITEM_NOT_PICKABLE` to `400`
      with those codes; out-of-window dates to `400 · BRIEF_DATE_OUT_OF_RANGE`.
- [ ] A plan the caller can't access is `404 · NOT_FOUND` on get, add and candidates (authorizer
      test like `typed_insights_access_test.go`); remove of an entry that isn't the caller's is
      `404`.
- [ ] Malformed uuid/date, a missing `itemId`, an unknown member, or `q` over 200 characters are
      `422 · VALIDATION_FAILED` and never reach insights-service.
- [ ] `openapi.yaml` and `client/src/api/generated/` are regenerated, never hand-edited; `make gates`
      is green with no breaking finding.
- [ ] The client wrappers round-trip against the generated types (unit tests in the style of the
      existing `insights.ts` tests, if any).
- [ ] Tests pass (`make test` in api-gateway; `npm test` in client).

## Blocked By

I-QVWTD-1

## Spec Reference

FS-QVWTD §Requirements R18–R22, §API surface (all rows and schemas), §Spec defaults S1, S2, S6,
S12. User stories 29, 30.

## TDD Approach

- RED: `typed_day_plan_test.go`-style test that `GET /api/insights/day-plan/custom` returns a
  `CustomDayPlan` from a fake service, and that `400 · CUSTOM_DAY_PLAN_FULL` surfaces from add.
- GREEN: the handlers and client methods.

## Expected files

- `services/api-gateway/internal/gateway/insights/client.go`, `client_test.go`
- `services/api-gateway/internal/insights/typed_day_plan.go` (or new `typed_custom_day_plan.go`),
  `typed_day_plan_test.go`, `typed_insights_access_test.go`
- `services/api-gateway/config/routes.go` (only if registration moves)
- `services/api-gateway/openapi.yaml` (regenerated)
- `client/src/api/generated/` (regenerated)
- `client/src/api/insights.ts`
