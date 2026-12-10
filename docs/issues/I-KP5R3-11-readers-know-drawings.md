---
id: I-KP5R3-11
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-8]
labels: [feature]
title: "FS-KP5R3 slice 11: every client reading knows the drawing type, so none draws or counts one as a task, and a drawing's menu is cut to D12"
---
Implements FS-KP5R3 §Requirements (R55–R58, R60)

## What to Build

Once plan-service can return `type: "drawing"`, the plan page and home must not misread it. Today
`ChecklistGrid` would draw it as a milestone card, and `lib/homeWork.ts` would count it as work.
This slice makes every reader explicit. It **doesn't** present drawings in the plan: that is
slice 15, unblocked by the owner's pick (D16) and still behind its issue blockers. Until then the grid and list skip them (G19).

- Item types: `ItemType` in `client/src/api/checklists.ts` and `ChecklistItemType` in
  `client/src/services/api.ts` gain `"drawing"`. The test harness types follow.
- `lib/homeWork.ts`: `isWork` becomes task-only (`=== "task"`), not "not a note" (R56). Check the
  completion nudge and any other done/undone count the same way. `lib/milestones.ts` and
  `lib/nesting.ts` are already task-only, so pin them with a drawing in their tests.
- `ChecklistGrid.tsx`, `Todo.tsx` (list reading, add bar, type filter counts), `MilestonePage.tsx`:
  skip `drawing` items in what they render, page and count. Paging and "add jumps to page" count
  only rendered items (G19). **Reorder:** plan-service's reorder demands a permutation of the
  whole sibling set (`assertPermutation`), so a reorder of the visible items must send the full
  top-level id list with each hidden drawing kept at its current relative position. Otherwise
  every move in a plan with a drawing is refused. This is client-only, with no server change.
- Archived list: an archived drawing shows its title as plain text, not a link, with unarchive
  as for any item (G19).
- `ItemActions.tsx`: for a drawing, only Rename, Move up, Move down, Archive and Delete (R58, G17).
- `lib/noteText.ts` / one-line labels: a drawing's label is its description.

## Acceptance Criteria

- [ ] With a fixture plan holding a task, a note and a drawing: the grid and list render no drawing
      card or row, no milestone count includes it, and home's counts and Next up ignore it.
- [ ] Move up/down and drag in a plan that has a drawing send the full sibling permutation with the
      drawing in place, and succeed.
- [ ] An archived drawing shows as text in the archived list and can be unarchived.
- [ ] `ItemActions` for a drawing lists exactly Rename, Move up, Move down, Archive, Delete.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-8 (the generated `ChecklistItemResponse.type` gains `drawing`)

## Expected files

- `client/src/api/checklists.ts`, `client/src/services/api.ts`
- `client/src/lib/homeWork.ts` (+ test), `client/src/lib/milestones.test.ts`,
  `client/src/lib/nesting.test.ts`
- `client/src/components/ChecklistGrid.tsx`, `Todo.tsx`, `MilestonePage.tsx`, `ItemActions.tsx`
  (+ their tests)
- `client/src/components/CompletionNudge.tsx` (if it counts by "not a note")
- `client/src/lib/noteText.ts`
- `client/src/test/todoHarness.tsx`

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R55–R58, R60; §Decisions G16, G17, G19; §User Stories 29–30; §Acceptance
Criteria "Plan drawing page and readings" (readers, menu); §Edge States "A plan with only
drawings".
