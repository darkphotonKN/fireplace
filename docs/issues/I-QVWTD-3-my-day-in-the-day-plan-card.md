---
id: I-QVWTD-3
status: done
implements: FS-QVWTD
blocked_by: [I-QVWTD-2]
labels: [feature]
title: "FS-QVWTD slice 3: My day, the picker and the FireIntelligence switch in the Day plan card"
---
Implements FS-QVWTD §Requirements R23–R38, §Amendments A4–A5

## What to Build

The client side of My day in the plan page's Day plan card (`DayPlanSection`), using the api
wrappers from slice 2.

- **Reads** (R24): on mount and on a local-date change, `getDayPlan`, `getCustomDayPlan` and the
  checklist together; one quiet retry for the whole card on failure; `404` hides the card.
- **Unplanned card** (R25, R27, R28, A4): a short line and two actions, **Cook up my day** (calls
  `planMyDay`; when `settings.asked` is false it first shows the existing hours ask, with a quiet
  **Build it myself** still offered; disabled with no ask at `refreshesRemaining` 0) and **Build it
  myself** (My day with the picker open; nothing written; a quiet Back to the unplanned card while
  My day has no entry).
- **Plan switch** (R26): "FireIntelligence" | "My day" in the card header once either plan exists;
  defaults to the existing one, else the last choice in `localStorage` (one key), else
  FireIntelligence; stores each choice. Hide/Show hides both; the hours cog shows only on the
  FireIntelligence side (R29).
- **FireIntelligence view** (R29): today's section unchanged, except its not-planned card offers
  only Cook up my day when My day exists.
- **My day view** (R30–R32): one card of entries in order, reusing the entry row (milestone name,
  text, "Revision N", day tick, Also mark done, Don't revise on learning plans) without reason,
  minutes, Add or dismiss, plus **Remove** (optimistic; a `404` counts as removed; never unticks)
  and **Add to-dos**; the day-progress readout without minutes; entries resolved against loaded
  items (archived/deleted hidden, done shown completed). A tick or untick in either view updates the
  same item's row in the other without a reload.
- **Picker** (R33–R38): search box focused, scrollable list from one `listDayPlanCandidates` call
  per open, filtered locally on item or parent text, grouped by milestone (`parentText`; a
  top-level item first in its own group); click adds (pending state, the returned plan replaces My
  day's), added rows show **Added**; stays open; closes on Done, Escape or outside click; full and
  not-pickable handled by `code`; the empty and no-match lines; keyboard-operable; design
  guideline and FS-49CQ2 widths. Never calls `planMyDay`, never creates an item.

## Acceptance Criteria

- [ ] Unplanned day: one card, Cook up my day + Build it myself, no switch.
- [ ] Cook up my day plans as Plan my day did, asks hours first when never asked, is disabled with
      no redraws left.
- [ ] Build it myself opens My day with the picker; no request until the first add; Back returns.
- [ ] Switch appears once either plan exists; default and remembered choice as R26.
- [ ] The name renders as "FireIntelligence™" through one shared component (the switch label and
      the Cook up my day action at least; R23, D1).
- [ ] My day rows: tick, Also mark done, Don't revise (learning only), Revision N, Remove; no reason,
      no minutes, no Add, no dismiss.
- [ ] Remove is optimistic, reverts on failure except `404`, and leaves the tick.
- [ ] Picker loads once per open, filters locally, groups by milestone, marks added, adds on click,
      stays open, handles `CUSTOM_DAY_PLAN_FULL` and `DAY_PLAN_ITEM_NOT_PICKABLE` by `code`, shows
      the empty / no-match lines.
- [ ] A tick in one view shows in the other without a reload.
- [ ] Nothing in My day or the picker calls `planMyDay`.
- [ ] Existing `DayPlanSection` tests still pass (with "Plan my day" → "Cook up my day" on the
      unplanned card), and new tests cover the above (vitest, the existing harness).
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Blocked By

I-QVWTD-2

## Spec Reference

FS-QVWTD §Requirements R23–R38 (card, switch, views, picker), §Amendments A4–A5, §Edge States
(client rows), §Spec defaults S3, S4, S6, S9–S11, S14, S16. User stories 1, 3–7, 9, 12–14, 16–21,
24, 27, 28.

## TDD Approach

- RED: a `DayPlanSection.test.tsx` case where both reads are `not_planned` and the card shows Cook
  up my day and Build it myself with no switch.
- GREEN: the unplanned card; then the switch, My day view, Remove, the picker, shared ticks, one
  test at a time.

## Expected files

- `client/src/components/DayPlanSection.tsx`, `DayPlanSection.test.tsx`
- `client/src/components/MyDay.tsx`, `MyDay.test.tsx`, `DayPlanPicker.tsx`,
  `DayPlanPicker.test.tsx` (new; names indicative)
- `client/src/components/DayPlanHours.tsx` (only if the hours ask's entry point moves)
- `client/src/app/plan/[planId]/layout.test.tsx` (only if the mounted card's reads change what it
  asserts)
