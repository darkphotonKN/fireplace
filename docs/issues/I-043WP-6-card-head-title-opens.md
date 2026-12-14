---
id: I-043WP-6
status: done
implements: FS-043WP
blocked_by: []
labels: [enhancement]
title: "FS-043WP slice 6: a tidy card head, the title opens the page, the meter row folds"
---
Implements FS-043WP §Requirements (R5–R7 as revised 2026-12-14, R41–R48), §Edge States

## What to Build

The card head was too full: an open icon, the grip, "..." and the collapse chevron all sat after
the title, with the chevron in the top right corner. This slice clears it. Client only, all in
`renderCard` of `client/src/components/ChecklistGrid.tsx`. It applies to every card the grid
draws: milestone cards and note cards.

**Head order (R41, H1).** Left to right: checkbox (milestones only), title, ✦ when traced, grip
(on hover, as today), then `ItemActions` ("...") as the last thing in the head. Remove the
`Maximize2` open link and the `ChevronRight` button from the head.

**The title opens the page (R5–R7, R42, R43, H2–H4, G16–G18, G21).** On a milestone card with a
page (`openHref` is set), the title renders as a Next `<Link>` to `openHref`, named "Open
‹title›" (`aria-label`), so cmd-, ctrl- and middle-click open a new tab. It keeps the title's look
(size, weight when it has steps, wrapping, line-through and fade when done), tints primary on
hover and focus, shows a focus ring on keyboard focus, and is never underlined. Inside the link,
after the text, a lucide `ArrowUpRight` (↗), `aria-hidden`, fades in on `group-hover/card` or on
the link's focus and stays hidden under `(hover: none)`. A click on the title never calls
`startEdit`, and there is no double-click rename. While `editingId === item.id` (Rename chosen
from the menu), `renderInput` takes the link's place as it takes the span's today. "Open" stays
the first entry in the card's menu (it already is; pin it in a test).

**No page, no link (R47, H6).** Task step rows, and a task card with no `openHref` (an archived
milestone, or a grid given no `milestoneHref`), keep `renderText`'s click-to-rename. Note cards
keep `renderNoteText` and their stretched link unchanged; note rows keep their link (FS-PGG2N
R12, R13). `MilestonePage`'s own title is not touched (R15).

**The meter row folds (R44–R46, H5, G19, G20).** When the card has steps (`children.length > 0`)
and the grid is not `searching`, the meter row (progress meter or "N notes", then the date chip)
becomes one `<button type="button">` with `aria-expanded={!collapsed}`, the label "Collapse
‹title›" / "Expand ‹title›" (`itemName(item)`), and `onClick={() => onToggleCollapsed(item.id)}`.
The chevron sits at its right end, muted, always visible, rotated 90° when open, as today. Enter
and Space come free with the button. While searching, the row renders as today with no chevron
and no toggle. A card with no steps has no meter row and keeps its date chip as today. The row
needs `relative z-10` so that on a note card it sits above the stretched link: a click on the row
toggles and does not open the note.

**Unchanged (R48).** The done chip and its Show / Hide toggle, the collapse state, its per-device
memory and Collapse all / Expand all (FS-0007 R6, R7), the list view (R8), `Todo.tsx`'s props.

Files expected: `client/src/components/ChecklistGrid.tsx` + `ChecklistGrid.test.tsx`;
`client/src/components/ItemActions.test.tsx` (pin Open as the first entry). `ItemActions.tsx`
should need no change.

## Acceptance Criteria

- [ ] A milestone card's title is a link to `/plan/<planId>/m/<id>` named "Open ‹title›"; there
      is no other open link in the head.
- [ ] Clicking a milestone card's title does not rename; menu Rename renames inline on the card
      (Enter or blur saves, Esc cancels); a double-click does not rename.
- [ ] The head's controls read checkbox, title, ✦ (when traced), grip, "..." with "..." last; no
      open icon and no chevron in the head.
- [ ] A ↗ is inside the title link, `aria-hidden`, not a tab stop of its own, shown on card hover
      or link focus.
- [ ] A card with steps: the meter row is a button named "Collapse ‹title›" / "Expand ‹title›"
      with `aria-expanded`, its chevron at the right end; clicking it calls
      `onToggleCollapsed(id)` and never `onToggleDone`, `onRename` or navigation.
- [ ] While searching, there is no row toggle and no chevron.
- [ ] A card with no steps has no toggle.
- [ ] On a note card with steps, the row toggles; the note's "Open note: ‹first line›" link and
      its text are unchanged.
- [ ] Task steps, archived milestone cards and cards with no `milestoneHref` rename on a click of
      their text and show no title link.
- [ ] "Open" is the first entry in a milestone card's menu.
- [ ] The done chip and its Show / Hide toggle behave as before.
- [ ] The existing FS-043WP R5–R7 tests are updated to the revised R5–R7, not deleted; the
      FS-MKX8V "no chevron while searching" test still passes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

None.

## Spec Reference

FS-043WP §Requirements R5–R7 (revised 2026-12-14: the title is the way in, rename from the menu
or the page), R41–R48 (the card head). §Edge States: the 2026-12-14 rows (cmd-click, menu
Rename, double-click, no page, no steps, collapsed, Collapse all, searching, note card row,
touch, traced). Charter defaults H1–H6 (the card-drawings charter's C1–C6); gap defaults G5
(revised), G16–G21. User stories 4–5 (revised), 32–38.

## TDD Approach

- RED: in the FS-043WP way-in block, clicking "Learn Go" calls neither `onRename` nor starts an
  input, and the title is the `Open Learn Go` link; `chooseAction('Learn Go', 'Rename')` then
  typing renames. A new block: the head's last button is the item menu; the meter row is a
  button "Collapse Learn Go" with `aria-expanded="true"` whose click calls
  `onToggleCollapsed('p1')`.
- GREEN: the title link, the head reorder and the row toggle in `renderCard`.
- Then: note card row toggles without the note link being the target; searching drops the
  toggle; a grid with no `milestoneHref` keeps click-to-rename.
