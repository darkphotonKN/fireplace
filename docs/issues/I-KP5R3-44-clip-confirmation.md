---
id: I-KP5R3-44
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-43]
labels: [enhancement]
title: "FS-KP5R3 slice 44: say when a drawing is clipped to a new card: toast \"Clipped ‹drawing› to ‹card›\" and a brief highlight in its new place, on every move that changes its neighbour"
---
Implements FS-KP5R3 §Change: Margin drags that land, and a margin toggle (§Requirements R213 announcement, R215, R216, §Acceptance Criteria, §Edge States)

## What to Build

After a drawing's reorder write **succeeds**, if its neighbour (G25, `neighbourOf` in
`lib/margin.ts`) differs from before the move, `Todo.tsx` shows the toast "Clipped ‹drawing› to
‹card›" (card by `itemName`), or "Moved ‹drawing› to the top of the margin" for the lead row, with
no Undo, and highlights the drawing in its new place with G32's arrival highlight (`ring-2
ring-primary/60`, `ARRIVAL_HIGHLIGHT_MS`), reusing the highlight already passed to tiles and list
rows. The screen-reader announcement reads the toast words instead of "moved to position n of m"
for such a move.

Applies to every drawing move that changes its neighbour: a drop in the margin reading, the narrow
fold or the list, and Move up / Move down. A move within its row, and a row's own move, show
nothing new. A failed write keeps today's rollback and "Could not move that item" with no clip
toast (R216). Under reduced motion the highlight is a steady ring (R214).

Keep the toast words in one helper so slice 47 shows the same words.

## Acceptance Criteria

- [ ] A drag into another row (margin, fold, list) or Move up/down across rows: toast "Clipped
      ‹drawing› to ‹card›" after the write succeeds, and a 2 s highlight on the drawing.
- [ ] Into the lead row: "Moved ‹drawing› to the top of the margin".
- [ ] Within its row, or a row's move: no toast, no highlight.
- [ ] A failed write: order put back, "Could not move that item", no clip toast or highlight.
- [ ] The announcement uses the toast words for a re-clip.
- [ ] Tests in `components/Todo.drawings.test.tsx` (and `Todo.reorder.test.tsx` for the failure
      path); `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-43 (the drop wiring in `Todo.tsx` it reports on; serial on the same file)

## Spec Reference

FS-KP5R3 §Change: Margin drags that land, and a margin toggle: R215, R216, R213's announcement,
R214's steady ring.

Files expected: `client/src/components/Todo.tsx` (`commitOrder`), `client/src/lib/margin.ts` (a
toast-words helper beside `besidePhrase`), `client/src/components/ChecklistGrid.tsx` /
`client/src/components/DrawingTile.tsx` (only if the highlight needs to be told apart from the
arrival), `client/src/components/Todo.drawings.test.tsx`, `client/src/components/Todo.reorder.test.tsx`.

## TDD Approach

- RED: in `Todo.drawings.test.tsx`, Move down on the last drawing of row A (carrying it into row
  B) with a resolving reorder → expect the toast "Clipped D to B".
- GREEN: compare `neighbourOf` before and after inside `commitOrder`'s success path.
