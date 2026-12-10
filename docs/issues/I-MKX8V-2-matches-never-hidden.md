---
id: I-MKX8V-2
status: in-progress
implements: FS-MKX8V
blocked_by: [I-MKX8V-1]
labels: [feature]
title: "FS-MKX8V slice 2: matches are never hidden while searching"
---
Implements FS-MKX8V §Requirements (R12, R13)

## What to Build

While a query is active, every shown group draws open, so a match is never found and then
hidden. Display only: what the user collapsed is remembered and comes back when the query
clears.

- **List reading** (`client/src/components/Todo.tsx`): while searching, `isCollapsed` answers
  "open" for every shown group without touching `collapsedIds` or calling `saveCollapsedIds`.
  The per-row chevrons and the header's "Collapse all / Expand all" are not offered (R13).
- **Grid reading** (`client/src/components/ChecklistGrid.tsx`): a `searching` flag (or an
  effective open set handed in by `Todo`) makes every card draw its steps; a bounded milestone
  card skips `fitCard` and draws every row, with no done-steps chip and no "N more" line (R12).
  The card chevron is not offered while searching. `lib/boundedCard.ts` itself does not change.
- Clearing the query restores each group exactly as `collapsedIds` remembers it, and each
  card's Show / Hide chip state as it was.

## Acceptance Criteria

- [ ] List: a collapsed group whose child matches shows the child, washed, while searching.
- [ ] Grid: a collapsed milestone card whose step matches shows its steps while searching.
- [ ] Grid: a milestone with more rows than `CARD_ROW_BUDGET` draws every row while searching,
      with no chip and no "N more" line.
- [ ] While searching, no collapse chevron and no "Collapse all / Expand all" is rendered.
- [ ] Clearing the query: every group collapsed before is collapsed again; the bounded card is
      bounded again.
- [ ] Searching writes nothing to the `collapsedGroups` storage key (spy on `saveCollapsedIds`
      or `localStorage.setItem`).
- [ ] `npm test`, `npm run lint`, `npm run build` pass in `client/`.

## Blocked By

I-MKX8V-1

## Spec Reference

FS-MKX8V §Requirements R12, R13; §User Stories 5, 6; §Acceptance Criteria (collapse and bounded
cards while searching).

## Files expected to touch

- `client/src/components/Todo.tsx`
- `client/src/components/ChecklistGrid.tsx`
- `client/src/components/ChecklistGrid.test.tsx`
- `client/src/components/Todo.search-open.test.tsx` (new)

## TDD Approach

- RED: `Todo.search-open.test.tsx` — collapse a group, search its child's title, expect the
  child visible; clear, expect it hidden again and storage untouched.
- GREEN: an effective-open rule in `Todo` that ignores `collapsedIds` while a query is active.
