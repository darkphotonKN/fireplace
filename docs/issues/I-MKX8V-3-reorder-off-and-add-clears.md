---
id: I-MKX8V-3
status: in-progress
implements: FS-MKX8V
blocked_by: [I-MKX8V-1]
labels: [feature]
title: "FS-MKX8V slice 3: reorder is off and adding clears the search"
---
Implements FS-MKX8V §Requirements (R19, R20)

## What to Build

The two edits that would be ambiguous or invisible inside a searched subset.

- **Reorder off** (`client/src/components/Todo.tsx`): while a query is active, `canDrag` answers
  false for every item, so no grip starts a drag by mouse, touch or keyboard, in the list and in
  the grid (which takes `canDrag` from `Todo`). `moveProps` offers neither "Move up" nor
  "Move down" (R19, derived half). Clearing the query brings both back.
- **Add clears** (`client/src/components/Todo.tsx`): the shared create path used by the add bar
  and the milestone composer clears the query as the add is made, so the new item lands in the
  unsearched list and FS-0008 R16/R17's page jump takes the view to it (R20). Tab-nesting the
  add bar and choosing the add type do not clear it. Duplicate (FS-F6AEE) does not clear it.

## Acceptance Criteria

- [ ] While searching, list rows and grid cards expose no active drag grip, a keyboard pick-up
      (Space on a grip) does nothing, and the actions panel has no "Move up" / "Move down".
- [ ] After clearing, drag and Move up / Move down are offered again as FS-0009 defines.
- [ ] Checklist reading: with a query active on page 1 of a multi-page list, adding a top-level
      item from the add bar clears the query and lands on the page holding the new item.
- [ ] Checklist reading: Tab-nesting the add bar under a parent while searching keeps the query;
      the add then clears it and jumps to the family's page.
- [ ] Grid: creating a milestone from the composer while searching clears the query and shows
      the new card; its following steps land as today.
- [ ] Duplicating an item while searching keeps the query; the copy shows beside its source.
- [ ] `npm test`, `npm run lint`, `npm run build` pass in `client/`.

## Blocked By

I-MKX8V-1

## Spec Reference

FS-MKX8V §Requirements R19, R20; §User Stories 17, 18; §Edge States (add bar nested, composer
tracing, duplicate while searching).

## Files expected to touch

- `client/src/components/Todo.tsx`
- `client/src/components/ChecklistGrid.tsx` (only if the grid's grip needs the searching flag
  beyond `canDrag`)
- `client/src/components/Todo.search-edits.test.tsx` (new)

## TDD Approach

- RED: `Todo.search-edits.test.tsx` — with a query active, the row's actions panel has no
  "Move up"; add an item from the bar and expect the search box empty and the new row visible.
- GREEN: `canDrag` / `moveProps` gate on the query; the create path clears it.
