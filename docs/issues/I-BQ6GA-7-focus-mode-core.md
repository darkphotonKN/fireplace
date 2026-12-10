---
id: I-BQ6GA-7
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-6]
labels: [feature]
title: "FS-BQ6GA slice 7: Focus mode on the Day plan card: the List | Focus switch, the focus queue, the three actions and the Path style"
---
Implements FS-BQ6GA §Requirements R20, R40–R52, R61, R63–R66

## What to Build

The card gets Focus mode end to end on both plans, in the default style, Path. The other three
styles (I-BQ6GA-8), Order my day (I-BQ6GA-9) and the style picker (I-BQ6GA-10) build on this.

- **The queue** (`client/src/lib/dayPlan.ts`): a pure `focusQueue(entries, {dismissed})` per R20
  (unticked and not dismissed; not-skipped by position, then skipped by `skippedAt` oldest first)
  and `focusCounter` per R43 ("k of N", "Start here" / "Now"). Unit-tested in `dayPlan.test.ts`.
- **The mode switch** (`client/src/components/useFocusMode.ts`, new): `localStorage` key
  `dayPlanMode` (`list` | `focus`), default Focus, one key across plans and views, storage-blocked
  safe, loaded in an effect like `usePlanSwitch` (R40).
- **Actions** (`useDayPlans.ts`):
  - `doneForToday(entry)`: the existing tick without the ask (R47); on an unbound new step,
    `addStep` then tick with the binding (R49).
  - `doneForGood(entry)`: tick, then `markDone` unless the item is already done (R48).
  - `skip(entry)`: optimistic `skipDayPlanEntry`, entry to the end with `skippedAt` now; roll back
    on failure, quiet re-read on 404 (R50).
  - Disabled during a redraw and while the entry's own tick, add or skip is in flight (R51).
- **The view** (`client/src/components/FocusView.tsx`, new): takes the queue, the plan's entries,
  the counter, the actions and the row state; renders "That's the day" (R63) when the queue is
  empty, else the style for `settings.focusStyle` — this slice ships only Path
  (`FocusPath.tsx`, new, R61), and every style value renders Path until I-BQ6GA-8. Shared
  `FocusActions` (R46) and the skipped cues (R52). Region "Focus", polite announcement, focus moved
  to the new current to-do's primary action (R65). Fits 375px (R66). No new dependency.
- **Wiring** (`DayPlanSection.tsx`): the List | Focus pill beside `PlanSwitch` when the view has
  entries (R40); Focus replaces the grouped cards / `MyDay` list body; the Basic plan line and
  `PlanBar` stay (R45); empty states unchanged (R64). FireIntelligence's dismissed entries are
  excluded.

Expected files:
- `client/src/lib/dayPlan.ts`, `client/src/lib/dayPlan.test.ts`
- `client/src/components/useFocusMode.ts` (new), `FocusView.tsx` (new), `FocusPath.tsx` (new),
  `FocusActions.tsx` (new), `FocusView.test.tsx` (new)
- `client/src/components/useDayPlans.ts`, `DayPlanSection.tsx`, `DayPlanSection.test.tsx`,
  `MyDay.tsx` (only if its body must split from its add controls)

Hotspot: `DayPlanSection.tsx` and `useDayPlans.ts` (single writer at a time; I-BQ6GA-9 and -10 also
write them).

## Acceptance Criteria
- [ ] The switch shows when the view has entries, defaults to Focus, remembers the last choice.
- [ ] Focus serves the R20 queue on FireIntelligence and on My day; ticking the current to-do brings
      the next; unticking in List restores order; a skipped entry comes back after the rest with its cue.
- [ ] Done for today ticks without the ask; Done for good ticks and marks done; on a new step both
      add the item first; a failed add ticks nothing.
- [ ] Skip moves the entry to the end at once and persists; a failed skip moves it back.
- [ ] "That's the day" shows when all are ticked; empty plans keep today's empty states.
- [ ] Path renders per R61 with "↳ <why>" links and the current step open in place.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-BQ6GA-6

## Spec Reference
FS-BQ6GA §Requirements R20, R40–R52, R61, R63–R66; User Stories 1, 5, 8–16, 20–22, 27, 29, 30.

## TDD Approach
- RED: `focusQueue` puts a skipped entry after an unskipped later one, and two skipped by skip time.
- GREEN: the pure function; then the section test for Done for today advancing the current to-do.
