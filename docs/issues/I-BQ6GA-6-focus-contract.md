---
id: I-BQ6GA-6
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-2, I-BQ6GA-3, I-BQ6GA-4]
labels: [feature]
title: "FS-BQ6GA slice 6: the gateway contract for order, skip and focus style, regenerated, with the client's API wrappers"
---
Implements FS-BQ6GA §Requirements R33–R38, §API surface

## What to Build

The three operations and four field changes reach HTTP. This is the **only** slice that writes the
generated contract (`openapi.yaml`, `schema.d.ts`) and `client/src/api/insights.ts`.

- **Gateway adapter** (`internal/gateway/insights/client.go`): `OrderCustomDayPlan`,
  `SkipDayPlanEntry`, `SetFocusStyle`, identity injected as every call (ADR-0001); map
  `skipped_at`, `focus_style`, `orders_remaining`.
- **Typed operations** (Huma):
  - `orderCustomDayPlan` `POST /api/insights/day-plan/custom/order`, body `{planId, date}` required,
    `authorize(planId)` first, `200 {outcome: ordered|kept, plan: CustomDayPlanResponse}`; errors
    400/401/403/404/422/429/503 (R33) — in `typed_custom_day_plan.go`.
  - `skipDayPlanEntry` `PUT /api/insights/day-plan/entries/{id}/skip`, no body, entry-scoped like
    the tick, `200 DayPlanEntryResponse` (R34) — in `typed_day_plan.go`.
  - `setFocusStyle` `PUT /api/insights/day-plan/focus-style`, body `{focusStyle}` enum required, no
    authorize, `200 {focusStyle}` (R35) — in `typed_day_plan.go`.
- **Fields** (R36): `DayPlanEntryResponse.skippedAt` (date-time, omitempty);
  `DayPlanSettingsResponse.focusStyle` (enum, no omitempty); `CustomDayPlanResponse.ordersRemaining`
  (0–5, no omitempty). Rewrite the `reason` and `entries` docs per §API surface.
- **Regenerate** in `services/api-gateway`: `make openapi client`, then `make gates
  OASDIFF=/Users/kranti/Documents/Code/Go/fireplace/services/api-gateway/.tools/oasdiff` (additive
  only). Node: `PATH=~/.nvm/versions/node/v22.13.1/bin:$PATH`. Never hand-edit the outputs.
- **Client API** (`client/src/api/insights.ts`, `client.ts`): `orderCustomDayPlan(planId, date)`,
  `skipDayPlanEntry(id)`, `setFocusStyle(style)`, exported types (`FocusStyle`, `OrderOutcome`);
  `DAY_PLAN_ORDER_LIMIT` added to `ErrorCode` and its message map (R37). Update test fixtures that
  build `DayPlanSettings`, `DayPlanEntry` or `CustomDayPlan` so `npm run build` type-checks.

Expected files:
- `services/api-gateway/internal/gateway/insights/client.go`, `client_test.go`
- `services/api-gateway/internal/insights/typed_day_plan.go`, `typed_day_plan_test.go`,
  `typed_custom_day_plan.go`, `typed_custom_day_plan_test.go`
- `services/api-gateway/config/api_test.go` (if it lists operations)
- `services/api-gateway/openapi.yaml` (generated), `client/src/api/generated/schema.d.ts` (generated)
- `client/src/api/insights.ts`, `client/src/api/insights.test.ts`, `client/src/api/client.ts`
- fixtures in `client/src/components/DayPlanSection.test.tsx`, `DayPlanPicker.test.tsx`,
  `DayPlanReset.test.tsx`, `client/src/app/plan/[planId]/layout.test.tsx` as the type-check needs

## Acceptance Criteria
- [ ] The three operations answer per §API surface; `orderCustomDayPlan` 404s an unreachable plan
      before calling insights; a bad `focusStyle` or unknown member is 422 at the gateway.
- [ ] 429 `DAY_PLAN_ORDER_LIMIT` passes through as problem+json with its code.
- [ ] `openapi.yaml` and `schema.d.ts` are regenerated together; `make gates` passes, additive only.
- [ ] Client wrappers call the right paths and surface `ApiError.code`.
- [ ] `go test ./...` in api-gateway, `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-BQ6GA-2, I-BQ6GA-3, I-BQ6GA-4

## Spec Reference
FS-BQ6GA §Requirements R33–R38, §API surface; User Story 33.

## TDD Approach
- RED: a typed-operation test: `PUT /api/insights/day-plan/focus-style` with `{"focusStyle":"grid"}`
  is 422 and never reaches the fake service.
- GREEN: the Huma operation with the enum.
