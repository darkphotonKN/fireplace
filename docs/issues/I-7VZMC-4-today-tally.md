---
id: I-7VZMC-4
status: open
implements: FS-7VZMC
blocked_by: [I-7VZMC-1]
labels: [feature]
title: "FS-7VZMC slice 4: the Today tally: today's ticks from the Day plan section plus today's focus rounds"
---
Implements FS-7VZMC §Requirements R35–R39

## What to Build

The `today_tally` widget. Client only: no new endpoint, no second read.

- **Publish the ticked set** from the Day plan section: `useDayPlans` (behind
  `DayPlanSection`) already holds both resolved plans. Publish, for the plan and its plan date,
  the set of distinct ticked keys (item id, else entry id) across FireIntelligence's plan and My
  day, plus a loading / failed status. Use a page-level channel in the style of
  `client/src/lib/planItemsChanged.ts`, or a small store with a subscription, keyed by plan id.
  Optimistic ticks show and roll back with the section (R36, R38).
- **The widget** (`client/src/components/widgets/TodayTally.tsx`, given the plan id): title
  "Today", "N ticked" and "N focus rounds" ("1 focus round"), not summed (R35). Focus rounds come
  from slice 1's Pomodoro state module, live through its subscription and the `storage` event
  (R38, R51). "–" ticked while loading or failed; "0 ticked" on an empty day (R39). Ticks follow
  the plan date, rounds the local date (R37).
- Register `today_tally` in slice 1's registry.

## Acceptance Criteria

- [ ] The same item ticked on both plans plus one other ticked entry on each → "3 ticked".
- [ ] A tick or untick in the section moves the tally with no network request from the tally
      (request log asserted).
- [ ] A round counted in this tab or another moves "focus rounds".
- [ ] Loading or failed → "–" ticked with rounds shown; an empty day → "0 ticked"; "1 focus
      round" singular.
- [ ] The Day plan section's behaviour and its existing tests are unchanged.
- [ ] Renders at 300px and full width; `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-7VZMC-1 (widget kit and the Pomodoro state module)

## Spec Reference

FS-7VZMC §Requirements R35–R39; §User Stories 19–22; §Acceptance Criteria "Today tally";
§Edge States tally rows.

## Predicted files

`client/src/components/useDayPlans.ts`, a new `client/src/lib/dayTally.ts` (+ test),
`client/src/components/widgets/{TodayTally.tsx, TodayTally.test.tsx, registry.ts}`.

## TDD Approach

- RED: with one item ticked in both plans and one other in each, the published set has size 3.
- GREEN: the de-duplicating publish from `useDayPlans`.
