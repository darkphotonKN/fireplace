---
id: I-FSFEC-8
status: done
implements: FS-FSFEC
blocked_by: [I-FSFEC-7]
labels: [enhancement]
title: "FS-FSFEC §Change slice 8: a step ticked or added this visit stays on its bounded card"
---
Implements FS-FSFEC §Change: bounded milestone card (R56, R57)

## What to Build

`ChecklistGrid.tsx` remembers, in component state, the ids of steps touched on this grid during
the visit and passes them to the I-FSFEC-7 helper as kept ids, so they are drawn (struck through
when done) and left out of the done and overflow counts. A step is kept when its checkbox is
ticked or unticked on the card (record the id where the grid calls `onToggleDone` for a step), or
when it is added: by the card's "+ add step", by the new-milestone composer's filling (FS-FSFEC
R32), or by Duplicate. All three already flag the new id in the `arriving` prop through
`markArriving` in `Todo.tsx`, for about a second, so the grid records every id it sees with
`arriving[id]` true; no change to `Todo.tsx` is needed. The memory lives as long as the grid is
mounted: paging keeps it; reload, leaving the plan, or switching to list view and back clears it.
No storage. Ticking a window step lets the next open row in (the window counts open rows only),
so the overflow count drops by one.

## Acceptance Criteria

- [ ] Ticking a step in the window leaves it drawn, struck through; the next hidden open row appears; "+N more" drops by one; the done line count does not change.
- [ ] Unticking a kept step leaves it drawn as an open row.
- [ ] A failed tick reverts as today and the step stays drawn.
- [ ] A step added by the card's "+ add step" to a card with 5 open rows is drawn and not in the overflow count; the same for a step added by the composer's filling and for a duplicated step (via the `arriving` prop).
- [ ] Kept steps stay drawn after the grid's `groups` change to another page and back (rerender, same mount).
- [ ] After a remount, kept steps are forgotten: done ones fold and extra open ones hide.
- [ ] Moving a step with Move up/down does not keep it (R61).
- [ ] Flag off: no change from I-FSFEC-7's pinned off state.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client`.

## Blocked By

I-FSFEC-7. It builds the helper with its kept-ids input and the bounded card this slice feeds.

## Files expected to touch

- `client/src/components/ChecklistGrid.tsx`: kept-ids state, recorded from step ticks and from `arriving`
- `client/src/components/ChecklistGrid.test.tsx`: kept-step cases (tick, untick, add via the card composer, add via `arriving`, rerender, remount)
- Possibly `client/src/components/Todo.milestone-composer.test.tsx` or `Todo.duplicate.test.tsx` for an end-to-end add case. `Todo.tsx` is not touched.

## Spec Reference

FS-FSFEC §Change: bounded milestone card: R56 (kept steps), R57 (ticking lets the next row in);
Acceptance Criteria on ticking, adding and remounting; Edge States "Step ticked in the window",
"Kept step unticked again", "Tick fails", "Step added to a full card", "Traced milestone filling
past 5 open rows", "Paging away and back", "Reload, or list view and back".

## TDD Approach

- RED: in `ChecklistGrid.test.tsx`, a milestone with 7 open steps; tick the first; rerender with it done. It is still drawn, struck through, the sixth step now shows, and "+1 more →" reads where "+2 more →" did.
- GREEN: record the ticked id in grid state and pass the set to the helper. Then the `arriving` case and the remount case.
