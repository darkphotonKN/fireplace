---
id: I-BQ6GA-9
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-7]
labels: [feature]
title: "FS-BQ6GA slice 9: Order my day on the card: the nudge, the working state, ordered or kept, order again and the daily limit"
---
Implements FS-BQ6GA §Requirements R53–R58, §API surface (orderCustomDayPlan)

## What to Build

My day's Order my day button, end to end on the client (the server and wrapper exist).

- **Hook** (`useDayPlans.ts`): `orderMyDay()` calls `orderCustomDayPlan(planId, date)`; `ordering`
  state; while it runs My day's ticks, skips and removes are disabled, adds stay (R54). `ordered`
  and `kept` both adopt the returned plan; `kept` sets a one-shot notice cleared by the next order
  or the next day (R55). 429 `DAY_PLAN_ORDER_LIMIT` sets `ordersRemaining` to 0; other failures set
  "Couldn't order your day. Try again."; 404 follows the gone state (R57). Switch on `code`, never
  `detail` (ADR-0004).
- **View** (`MyDay.tsx`, `FocusView.tsx` or a small `OrderMyDay.tsx`): with ≥ 2 unticked entries and
  no why yet, "Not sure where to start?" and the "✦ Order my day" primary pill, under the list
  (List) and under the focus view (Focus) (R53); the working state (three pulsing dots,
  "FireIntelligence™ is working out where to start…"); once any entry has a why, the List footer
  "✦ Ordered by FireIntelligence™ · order again" and Focus's "order again" link; "No more orders
  today" at `ordersRemaining` 0 (R56). The name renders through `FireIntelligence` only.
- FireIntelligence's view has no Order my day (R58).

Expected files:
- `client/src/components/useDayPlans.ts`, `MyDay.tsx`, `FocusView.tsx`,
  `client/src/components/OrderMyDay.tsx` (new, optional), `OrderMyDay.test.tsx` (new) or
  `DayPlanSection.test.tsx`
- `client/src/components/DayPlanSection.tsx` (only to pass the hook's order props through)

Hotspot: `useDayPlans.ts` / `DayPlanSection.tsx`; runs after I-BQ6GA-7, beside I-BQ6GA-8 (which
doesn't touch them) but before I-BQ6GA-10. `FocusView.tsx` is also I-BQ6GA-8's: keep this slice's
change there to one prop and one slot.

## Acceptance Criteria
- [ ] The nudge shows only on My day with ≥ 2 unticked entries and no whys, in both modes.
- [ ] Pressing it shows the working state, then the ordered queue with whys; `kept` shows the kept
      notice and the order unchanged.
- [ ] "order again" after ordering; "No more orders today" at 0 remaining or after a 429.
- [ ] A failure shows the retry line and keeps the button; a 404 hides the section.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-BQ6GA-7

## Spec Reference
FS-BQ6GA §Requirements R53–R58; User Stories 6, 7, 23–26.

## TDD Approach
- RED: a section test where the fake `orderCustomDayPlan` returns `ordered` with swapped entries and
  Focus's current to-do changes to the first ordered one, with its why.
- GREEN: `orderMyDay` and the nudge.
