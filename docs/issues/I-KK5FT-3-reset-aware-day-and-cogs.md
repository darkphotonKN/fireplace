---
id: I-KK5FT-3
status: done
implements: FS-KK5FT
blocked_by: [I-KK5FT-2]
labels: [feature]
title: "FS-KK5FT slice 3: the card's day follows the reset hour, rolls over on time, and both cogs set the daily reset"
---
Implements FS-KK5FT §Requirements R33–R43, R45

## What to Build

The Day plan card on the plan page picks its day from the daily reset, rolls over at the reset hour,
and lets the user set the reset from either plan's cog.

- **The plan date** (R33, `client/src/lib/dayPlan.ts`): a pure function from `{enabled, hour}` and
  a local `Date` to `YYYY-MM-DD`: reset on at H, the local date, a day earlier before H:00 local;
  reset off, the plain local date; computed on the local wall clock. Beside it, the next boundary
  instant (next local H:00 on, next local midnight off) and the hour labels `12am`…`12pm`. Unit
  tests cover H = 0, H = 4 at 3:59 and 4:00, reset off, and a daylight-saving day.
- **The cache** (R34): `localStorage` `dayPlanReset:<planId>` = `{enabled, hour}`; absent or
  unreadable → on at 0. The first read's date comes from it.
- **Reads** (R35, `client/src/components/useDayPlans.ts`): `localDay()` gives way to the plan date
  from the cached setting. Each read writes `dayPlan.settings`' reset to the cache; when it gives a
  different plan date from the one just read, both plans and the items are read again at once for
  that date, once per setting.
- **Rollover** (R36): the focus / `visibilitychange` re-read, the check in `startPlanning` and the
  late-add guard compare with the reset-aware date; a timer armed for the next boundary while the
  card is mounted starts the new day when it fires on a visible page (hidden: left to the visibility
  check), re-armed after firing and on every setting change.
- **The cog everywhere** (R38, R39, `client/src/components/DayPlanSection.tsx`): `SettingsCog` shows
  in My day's view too. From My day it opens a settings view with "Back to day plan" and only the
  Daily reset block; from FireIntelligence's view and the unplanned card, the Hours a day row as
  today and the Daily reset block under it.
- **The Daily reset block** (R40, R45; beside `HoursSettings` in `DayPlanHours.tsx` or a new
  `DayPlanReset.tsx`): a `role="switch"` "Start fresh each day" and a native `<select>` "New day
  starts at" (13 options, 12am–12pm), the select disabled while off and keeping its value, one quiet line ("Your
  day plans start fresh at <hour>." / "Your day plans carry over to the next day."), on
  `QUIET_CARD`, wrapping at narrow widths, keyboard operable.
- **Saving** (R41–R43): every change calls `setDayPlanReset(planId, enabled, hour)` optimistically,
  queued one after another so the last change is stored (as `useHoursSaver` queues hours); a failure
  reverts to the last saved setting and shows "Couldn't save. Try again."; a 404 follows FS-02JBZ
  R70; switch on `code`. A success replaces `dayPlan.settings`, writes the cache, re-arms the timer,
  and re-reads both plans when the plan date changed, or when the reset was turned off while either
  plan on screen is `not_planned`. Never calls `planMyDay` or adds.
- **Home** (R37): `useHomeData.ts` is unchanged (plain local date).

Expected files: `client/src/lib/dayPlan.ts` (+ its test), `client/src/components/useDayPlans.ts`,
`client/src/components/DayPlanSection.tsx`, `client/src/components/DayPlanHours.tsx` and/or a new
`client/src/components/DayPlanReset.tsx`, `client/src/components/DayPlanSection.test.tsx`.

## Acceptance Criteria

- [ ] With no cache the card reads the plain local date; with the reset on at 4am, at 2am local it
      reads yesterday's date and at 4am today's; with the reset off, the plain local date.
- [ ] A read whose settings change the plan date re-reads both plans at once for the new date and
      writes the cache; otherwise it only writes the cache.
- [ ] The timer fires at the next boundary and the card reads the new day; focus, tab switch and the
      check before a draw use the reset-aware date (fake timers in tests).
- [ ] My day's view shows the cog, and it opens only the Daily reset block; FireIntelligence's view
      and the unplanned card open Hours a day and then the block.
- [ ] The switch and the select save on change, one after another; a failed save reverts and shows
      the quiet error; a 404 hides the card; errors matched by `code`.
- [ ] The select is disabled while the switch is off and keeps its value.
- [ ] A save that changes the plan date re-reads both plans; a save turning the reset off while a plan
      is `not_planned` re-reads; otherwise the plans on screen stay.
- [ ] No save calls `planMyDay` or adds to My day; home's roll-up still reads the plain local date.
- [ ] Existing tests for local-midnight behaviour still pass with the default setting.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Blocked By

I-KK5FT-2 (the `setDayPlanReset` wrapper and the reset fields on `DayPlanSettings`).

## Spec Reference

FS-KK5FT §Requirements R33–R37 (the plan date, cache, reconciling, rollover, home), R38–R43, R45
(the cogs, the block, saving); §Amendments A2, A5, B2, B3; Edge States "Reset on at 4am, …", "Reset
turned off …", "Reset turned on mid-day", "Reset hour moved …", "Cache says …", "Second device",
"Save fails", "Rapid changes", "Daylight-saving change"; Open items O2 (the timer).

## TDD Approach

- RED: a `lib/dayPlan` test that the plan date for `{enabled: true, hour: 4}` at 03:59 local is
  yesterday and at 04:00 is today, and for `{enabled: false, hour: 4}` at 03:59 is today.
- GREEN: the pure date function, then the hook's reads and the section's cog in that order.
