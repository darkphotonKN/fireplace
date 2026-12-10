---
id: I-BQ6GA-10
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-6, I-BQ6GA-9]
labels: [feature]
title: "FS-BQ6GA slice 10: the Focus style dropdown in both cogs, on a shared options dropdown that HourDropdown becomes a use of"
---
Implements FS-BQ6GA §Requirements R67–R70, §API surface (setFocusStyle)

## What to Build

The user picks Spotlight, Up next, Path or Deck from either cog; the account stores it.

- **Shared dropdown** (`client/src/components/OptionDropdown.tsx`, new): `HourDropdown`'s listbox
  generalised to `options: {value, label}[]` (listbox below the trigger, `aria-activedescendant`,
  Escape / outside `mousedown` close, disabled-closes-with-fallback-focus, only a different value
  reaches `onChoose`). `HourDropdown` becomes a thin use of it over `RESET_HOURS`, behaviour and
  tests unchanged (R68).
- **The block** (`client/src/components/FocusStyleSettings.tsx`, new): quiet card, label "Focus
  style", the dropdown, and S11's one-line description of the chosen style (R67); `SaveFailed` on a
  failed last save.
- **Saving** (`useDayPlans.ts`): a `useSaveQueue<FocusStyle>` whose `send` wraps `setFocusStyle` and
  answers `SettingsSave` with the current settings plus the saved `focusStyle`; `onSaved` goes
  through `settingsSaved`, so Focus re-renders in the new style at once (R69). No 404 path (no plan).
- **Cogs** (`DayPlanSection.tsx`): the block below `DailyResetSettings` in both cogs (FireIntelligence:
  Hours a day, Daily reset, Focus style; My day: Daily reset, Focus style); `clearFailed` on open as
  the others.

Expected files:
- `client/src/components/OptionDropdown.tsx` (new), `HourDropdown.tsx`,
  `FocusStyleSettings.tsx` (new), `FocusStyleSettings.test.tsx` (new)
- `client/src/components/useDayPlans.ts`, `DayPlanSection.tsx`, `DayPlanSection.test.tsx`,
  `DayPlanReset.test.tsx` (HourDropdown regression)
- `client/src/lib/dayPlan.ts` (style labels / lines, if kept there)

Hotspot: `useDayPlans.ts` / `DayPlanSection.tsx`, after I-BQ6GA-9.

## Acceptance Criteria
- [ ] Both cogs show the Focus style block with the current style; choosing another re-renders Focus
      at once and saves through the queue; rapid changes store the last.
- [ ] A failed last save shows `SaveFailed` and the saved style returns.
- [ ] `HourDropdown`'s existing tests pass unchanged.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-BQ6GA-6, I-BQ6GA-9

## Spec Reference
FS-BQ6GA §Requirements R67–R70; User Stories 17–19.

## TDD Approach
- RED: `OptionDropdown` with four options: ArrowDown + Enter calls `onChoose` with the next value.
- GREEN: extract from `HourDropdown`.
