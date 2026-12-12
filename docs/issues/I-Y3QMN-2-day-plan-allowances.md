---
id: I-Y3QMN-2
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-1]
labels: [feature]
title: "FS-Y3QMN slice 2: per-role allowances on Plan my day and Order my day"
---
Implements FS-Y3QMN §Requirements (R17–R19), §Edge States (allowance rows)

## What to Build

A role with a numeric limit gets that many AI day plan draws and custom day plan orders per UTC
day, counted in the gateway on top of insights' own caps. Members (unlimited) are untouched.

In the `planMyDay` and `orderCustomDayPlan` handlers, after the existing plan-access check and
before the insights call, reserve one through slice 1's allowance store when the caller's role has
a numeric limit for the operation's allowance (`day_plan_generations_per_day`,
`custom_day_plan_generations_per_day`); none left → `429 · ALLOWANCE_EXHAUSTED`, insights not
called. Give back per R18: any insights error; `source: rules`; `generatedAt` earlier than the
reservation; outcome `kept`. A failed give-back is logged only. Unlimited reserves nothing.

The handlers receive a small seam (an `Allowances` interface in `internal/insights`, satisfied by
`internal/entitlements`) through `APIDeps`, so registration with nil deps still works.

**No contract change:** don't edit operation descriptions or `Errors` (429 is already documented on
both; slice 3 owns the contract). `make -C services/api-gateway openapi` must produce no diff.
No insights-service change (R19, charter Bounds).

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Allowances" (all six).
- [ ] Insights' own `429 · BRIEF_REFRESH_LIMIT_REACHED` / `DAY_PLAN_ORDER_LIMIT` pass through
  unchanged and give the allowance back.
- [ ] Nil `Allowances` in `APIDeps` = no counting (registration and existing tests unchanged).
- [ ] `make -C services/api-gateway openapi` produces no diff; `make test` passes.

## Blocked By
I-Y3QMN-1

## Spec Reference
FS-Y3QMN §Requirements R17–R19; User Stories 5–9, 27; ADR-0024 Decision 5; ADR-0019.

## TDD Approach
- RED: guest fake role, limit 2, fake insights returning `source: ai` → third call 429 and the
  fake sees two calls.
- GREEN: reserve/give-back around the forward.

Files expected to touch:
- `services/api-gateway/internal/insights/typed_day_plan.go`
- `services/api-gateway/internal/insights/typed_day_plan_test.go`
- `services/api-gateway/internal/insights/typed_custom_day_plan.go`
- `services/api-gateway/internal/insights/typed_custom_day_plan_test.go`
- `services/api-gateway/internal/insights/allowance.go` (new: the seam)
- `services/api-gateway/internal/entitlements/allowance.go` (adapter to the seam, if needed)
- `services/api-gateway/config/api.go` (`APIDeps.Allowances`, pass to the two registrations)
- `services/api-gateway/config/routes.go` (wiring)
