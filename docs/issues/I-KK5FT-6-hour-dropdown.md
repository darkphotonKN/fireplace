---
id: I-KK5FT-6
status: done
implements: FS-KK5FT
blocked_by: []
labels: [feature]
title: "FS-KK5FT slice 6: New day starts at becomes an in-app dropdown that opens below its trigger"
---
Implements FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down §Requirements R67–R72

## What to Build

Replace the native `<select>` for **New day starts at** in the Daily reset block with an in-app
dropdown. Behaviour is otherwise unchanged: the same 13 hours, the same save on change through
`useResetSaver`, and the same disabled-while-off. This slice is client-only and needs no contract
change.

- **Trigger** (R67): a `<button type="button">` showing `resetHourLabel(hour)` and a chevron glyph
  (an existing icon import, no new dependency).
  - Padded so neither the text nor the chevron touches the border; fixed to the widest label's width.
  - `aria-labelledby` points at the visible "New day starts at" label (which becomes a non-`<label>`
    element with an id). It carries `aria-haspopup="listbox"` and `aria-expanded`.
- **List** (R68): `role="listbox"` with 13 `role="option"` rows, absolutely positioned **below**
  the trigger inside a `relative` wrapper, left-aligned and at least trigger width.
  - Its `z-index` draws it over the rest of the block, about six rows tall (`max-h` plus
    `overflow-y-auto`).
  - The selected row is marked (`aria-selected` plus a visible mark per
    `client/docs/design-guideline.md`) and scrolled into view on open.
- **Keyboard and pointer** (R69):
  - On the trigger, Enter, Space, ArrowDown and ArrowUp open the list.
  - In the list, the arrows move and stop at the ends, Home and End jump, Enter and Space choose,
    Escape closes, and Tab closes. `aria-activedescendant` tracks the active row.
  - Focus returns to the trigger after a choice or Escape. A click on a row chooses it.
  - Outside `mousedown` and Escape close the list through `document` listeners that exist only while
    it is open, as in `ItemActions.tsx` (`contains()` on both the trigger and list refs).
- **Choosing** (R70): a different hour calls `onChange({ ...reset, hour })`; the same hour only
  closes.
- **Disabled** (R71): while `enabled` is false, the trigger is `disabled`, dimmed, and shows the
  kept hour. Turning the reset off while the list is open closes it.
- **Style** (R72): tokens, `QUIET_CARD`, wraps at narrow widths, `motion-reduce` respected, no new
  dependency, no portal.
- **Tests**: `DayPlanSection.test.tsx` currently drives the hour with `getByRole('combobox')` and
  `userEvent.selectOptions` (around lines 1354–1610). Switch those to the trigger and option roles,
  keeping every assertion about saves, re-reads and reverts. Add focused component tests for the
  dropdown (a new `client/src/components/DayPlanReset.test.tsx`).

`client/src/components/DayPlanReset.tsx` is a single-writer hotspot. This slice and I-KK5FT-7 both
edit it, so I-KK5FT-7 waits for this one.

Expected files: `client/src/components/DayPlanReset.tsx`,
`client/src/components/DayPlanReset.test.tsx` (new) and
`client/src/components/DayPlanSection.test.tsx`.

## Acceptance Criteria

- [ ] The trigger shows the hour's label and a chevron with visible padding on every side, and its
      width doesn't change between hours.
- [ ] A click opens a listbox below the trigger, never over it. It has 13 options, `12am` … `12pm`,
      with the selected one marked and in view, about six rows visible, and scrolls.
- [ ] Enter, Space and the arrow keys open it. The arrows move and stop at the ends, Home and End
      jump, Enter and Space choose and close, Escape closes with no save, and Tab closes. Focus
      returns to the trigger.
- [ ] A click outside closes it with no save. Choosing the current hour closes it with no save, and
      choosing another saves once with the new hour (the existing save, revert and re-read
      assertions still pass).
- [ ] While **Start fresh each day** is off, the trigger is disabled, shows the kept hour and cannot
      open. Switching off while open closes the list.
- [ ] `aria-haspopup`, `aria-expanded`, `aria-labelledby`, `role="listbox"` / `role="option"`,
      `aria-selected` and `aria-activedescendant` are correct.
- [ ] No change to `client/package.json`.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Blocked By

None.

## Spec Reference

FS-KK5FT §Change: Keep the same to-dos, and an hour dropdown that drops down:
- §Requirements R67–R72
- User Stories 33–36
- Edge States: the "Hour list open …" rows and "Narrow width"
- Spec default S26

## TDD Approach

- RED: in `DayPlanReset.test.tsx`, render `DailyResetSettings` at hour 0 and click the "New day
  starts at" button. A listbox appears with `12am` selected. ArrowDown ×4 then Enter calls
  `onChange` with hour 4, and the list closes.
- GREEN: the trigger, the list and the keyboard handling.
