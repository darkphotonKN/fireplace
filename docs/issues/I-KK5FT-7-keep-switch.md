---
id: I-KK5FT-7
status: done
implements: FS-KK5FT
blocked_by: [I-KK5FT-5, I-KK5FT-6]
labels: [feature]
title: "FS-KK5FT slice 7: Keep the same to-dos switch in the Daily reset block, saved with the reset"
---
Implements FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down §Requirements R62–R66

## What to Build

The **Keep the same to-dos** switch, from both cogs, saved with the reset. Nothing else about the
card's day changes.

- **Domain** (`client/src/lib/dayPlan.ts`): `DailyReset` gains `keep`, `DEFAULT_RESET` keeps it
  false, and `resetOf` reads `resetKeepTodos`.
  - `parseCachedReset` accepts a cached value with or without `keep` (absent means false).
  - `planDate`, `nextBoundary` and the "did the date change" checks never read it (R66).
  - `sameReset` decides whether the timer re-arms, so it either keeps comparing `enabled` and `hour`
    only, or the re-arm moves to a date-relevant comparison. Either way a keep-only change re-arms
    nothing.
- **API wrapper** (`client/src/api/insights.ts`): `setDayPlanReset(planId, enabled, hour, keep)`
  always sends `keepTodos` (R64).
- **The block** (`client/src/components/DayPlanReset.tsx`, single writer, after I-KK5FT-6):
  - A third control under **New day starts at**: a `role="switch"` labelled **Keep the same
    to-dos**, styled like **Start fresh each day**, and disabled and dimmed while the reset is off,
    keeping its value (R62).
  - The quiet line has three states (R63).
  - `useResetSaver` sends all three fields on every change (R64).
- **After a save** (`client/src/components/useDayPlans.ts`, `resetSaved`): a save that changes only
  keep makes no read and leaves the plans on screen, `not_planned` included. The existing branches
  (a date change, and the reset turned off while `not_planned`) still key on `enabled` / `hour`
  (R65).
- **Tests**: extend `DayPlanSection.test.tsx` (the block in both cogs, the switch, the line, saves,
  revert, no re-read), `dayPlan.test.ts` (`parseCachedReset` with and without `keep`, `resetOf`) and
  `insights.test.ts` (the wrapper sends `keepTodos`).

Expected files: `client/src/lib/dayPlan.ts`, `client/src/lib/dayPlan.test.ts`,
`client/src/api/insights.ts`, `client/src/api/insights.test.ts`,
`client/src/components/DayPlanReset.tsx`, `client/src/components/DayPlanReset.test.tsx`,
`client/src/components/useDayPlans.ts`, `client/src/components/useDailyReset.ts` (only if the re-arm
comparison moves) and `client/src/components/DayPlanSection.test.tsx`.

## Acceptance Criteria

- [ ] Both cogs' Daily reset block shows **Start fresh each day**, **New day starts at** and **Keep
      the same to-dos**, in that order.
- [ ] Keep is a `role="switch"` with `aria-checked` and a visible label. It is disabled and keeps its
      value while **Start fresh each day** is off.
- [ ] Line: on at 4am with keep on reads "Your to-dos stay; their progress resets at 4am." On with
      keep off reads "Your day plans start fresh at 4am." Off reads "Your day plans carry over to the
      next day."
- [ ] Toggling keep calls `setDayPlanReset(planId, true, 4, true)`, and changing the hour or the
      reset sends the current keep too. Saves go one after another and the last one wins.
- [ ] A failed keep save reverts the switch and shows "Couldn't save. Try again." A `404` follows
      FS-02JBZ R70.
- [ ] A save that changes only keep triggers no `getDayPlan` / `getCustomDayPlan` call, even with a
      plan `not_planned`, and re-arms no timer.
- [ ] A cached `dayPlanReset:<planId>` of `{enabled, hour}` (no `keep`) still parses, and the plan
      date is unaffected by `keep`.
- [ ] No save calls `planMyDay` or adds to My day.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Blocked By

- I-KK5FT-5: the generated `keepTodos` / `resetKeepTodos` this slice sends and reads.
- I-KK5FT-6: `DayPlanReset.tsx` is single-writer, and this slice builds on its dropdown.

## Spec Reference

FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down:
- §Requirements R62–R66
- User Stories 21–25, 31, 32 and 38
- Edge States: "Never saved a reset", "Keep toggled on while the reset is off", "Keep turned on
  mid-day …" (both rows), "Keep turned off mid-day", "Save fails", "Rapid toggles", "Cached reset
  from before this change"
- Spec defaults S22, S24, S25 and S27

## TDD Approach

- RED: in `DayPlanSection.test.tsx`, open My day's cog with settings `{resetEnabled: true,
  resetHour: 4, resetKeepTodos: false}` and click **Keep the same to-dos**. `setDayPlanReset` is
  called with `(planId, true, 4, true)`, the line reads "Your to-dos stay; their progress resets at
  4am.", and no read follows the save.
- GREEN: `DailyReset.keep`, the wrapper's fourth argument, the switch and the line.
