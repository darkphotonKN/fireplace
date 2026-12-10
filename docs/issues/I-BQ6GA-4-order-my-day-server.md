---
id: I-BQ6GA-4
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-1]
labels: [feature]
title: "FS-BQ6GA slice 4: Order my day in insights-service (one bounded structured call, the stored order, the cap of 5, the rule fallback)"
---
Implements FS-BQ6GA §Requirements R1–R14, R21, §Edge States, §API surface (gRPC OrderCustomDayPlan)

## What to Build

`OrderCustomDayPlan(planId, userId, date)` orders the caller's My day with one cheap call, stores
it, and degrades to "kept" whenever the call can't be used (ADR-0019). Nothing reaches HTTP yet.

- **The call** (`internal/dayplan/order.go`, `order_prompt.go`, `order_schema.go`, new):
  - The called set is the unticked entries at read (R2); fewer than 2 → `kept`, nothing spent.
  - Spend one order (R3, R12), then exactly one `Generator.Generate` with
    `ai.Call{Kind: ai.KindDayPlanOrder, PlanID, UserID}` through the existing day plan generator
    (same `ai.DayPlanConfig()` model and ceiling) (R4).
  - Prompt (R5): a byte-identical system message (flow order, prerequisites first, near-random is
    fine, one why under 15 words saying why it sits there); the user message is plan type and focus
    plus one JSON line per called entry `{ref: "e1", text, milestone}` (parent's text from
    `ListPlanItems`, or none).
  - Schema `{order: [{ref, why}]}` strict, `maxItems` 20; `Accept` parses and checks R6 (every
    given ref exactly once, no unknown ref, non-blank trimmed why). Invalid → failed generation.
- **Apply** (`custom_repository.go`, `CustomStore` gains `ApplyOrder`): one transaction holding the
  custom row's `FOR UPDATE` lock; positions rewritten dense in R7's order (ticked-at-read first,
  model order, then entries added since), `reason` = why on ordered entries, their `skipped_at`
  cleared (R21); removed entries simply absent. Mind the deferrable position constraint.
- **Cap** (`custom_repository.go`): `SpendOrder` (conditional `UPDATE day_plans SET orders_used =
  orders_used + 1 … AND kind='custom' AND orders_used < 5`, none updated → `ErrOrderLimitReached`)
  and `ReturnOrder` (never below 0). `FindCustom` reads `orders_used` so `presentCustom` fills
  `OrdersRemaining` (R14) on read, add and order responses (5 with no row).
- **Fallback** (R9): `ai.ErrBudgetExhausted`, provider failure or invalid output → nothing written,
  the order returned (detached context + short timeout, as `returnRefresh`), outcome `kept`. Never
  surface `LLM_BUDGET_EXHAUSTED` from this op.
- **Handler**: `OrderCustomDayPlan` RPC returning `{outcome, plan}`; `ErrOrderLimitReached` →
  `ResourceExhausted` + `errcode.DayPlanOrderLimit`; `toPBCustom` fills `orders_remaining`.
- **Tests** use the existing fake generator: never a real model call.

Expected files:
- `services/insights-service/internal/dayplan/order.go`, `order_prompt.go`, `order_schema.go`,
  `order_test.go`, `order_prompt_test.go` (new), `custom.go`, `custom_repository.go`,
  `custom_repository_test.go`, `model.go` (if a type moves), `fakes_test.go`
- `services/insights-service/internal/insights/handler.go`, `handler_day_plan_test.go`
- `services/insights-service/internal/dayplan/testdata/` (golden prompt, if prompt tests use one)

Hotspot: shares `handler.go`, `fakes_test.go`, `custom.go` with I-BQ6GA-2 and -3.

## Acceptance Criteria
- [ ] Valid output rewrites positions and reasons per R7 and returns `ordered`; one ledger call of
      kind `day_plan_order`; one order spent.
- [ ] Missing / duplicate / unknown ref, blank why, or non-schema output → `kept`, nothing written,
      order returned.
- [ ] Budget exhausted and provider failure → `kept`, order returned, no `LLM_BUDGET_EXHAUSTED`.
- [ ] 0 or 1 unticked entries, or no plan → `kept`, no call, nothing spent.
- [ ] The 6th order is `DAY_PLAN_ORDER_LIMIT` with no call; concurrent orders never pass 5
      (repository test).
- [ ] An add or remove between the read and the apply lands per R7 (repository test).
- [ ] `ordersRemaining` is right on read, add and order.
- [ ] Tests pass.

## Blocked By
I-BQ6GA-1

## Spec Reference
FS-BQ6GA §Requirements R1–R14, R21; User Stories 6, 7, 23–26, 31, 32; §Edge States (ordering rows).

## TDD Approach
- RED: `OrderCustomDayPlan` with a fake generator returning `[e2, e1]` swaps two entries and fills
  their reasons.
- GREEN: called set, prompt, parse/validate, `ApplyOrder`.
