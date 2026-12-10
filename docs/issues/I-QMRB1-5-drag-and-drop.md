---
id: I-QMRB1-5
status: open
implements: FS-QMRB1
blocked_by: [I-QMRB1-3, I-QMRB1-4]
labels: [feature]
title: "FS-QMRB1 slice 5: drag sections and widgets into dotted slots in edit mode"
---
Implements FS-QMRB1 §Requirements (R33)

## What to Build

With a mouse, a planner can drag any block by its grip into a dotted slot, including an entry
from the hidden list. The arrows stay the keyboard and touch path.

**Model.** Add `dropAt(layout, id, target)` to `client/src/lib/planLayout.ts`, where a target is
`{ kind: 'between', index }` (above row `index`; `index = rows.length` for the bottom) or
`{ kind: 'beside', row, side }`, plus `slotsFor(layout, draggedId)`, which lists the legal
targets:
- between-row slots take a section or a widget. A section gets a row of its own and leaves any
  widgets it had as a widget row; a widget gets a widget row of its own;
- beside slots are for widgets only, on rows with room: both sides on a section row with no
  widgets (the drop sets `side`), otherwise the row's `side`, joining at the bottom of the column
  or the right of a widget row;
- a hidden id dropped anywhere legal is shown there;
- dropping where the item already is, or outside a slot, returns the layout unchanged.

**UI.** Use `@dnd-kit/core` (already installed; no new dependency) in `PlanLayoutView` in edit
mode: a grip in each `BlockHandle` and on each hidden-list entry, dotted slots rendered from
`slotsFor` while a drag is active, and a pointer sensor only (no touch or keyboard sensor, R33).
A drop goes through `useLayoutSave`. The flat keyed render from slice 2 must survive: a drop
never remounts a section. See `client/src/components/SortableItem.tsx` and
`client/src/lib/sortableCollision.ts` for the house dnd-kit patterns.

Files expected to touch:
- `client/src/lib/planLayout.ts`, `client/src/lib/planLayout.test.ts`
- `client/src/components/planLayout/{PlanLayoutView.tsx,BlockHandle.tsx,EditBar.tsx}`
- `client/src/components/planLayout/LayoutSlot.tsx` (new), `PlanLayoutView.drag.test.tsx` (new)

## Acceptance Criteria

- [ ] Dragging a section into a between-rows slot moves it into its own row; any widgets it had stay as a widget row.
- [ ] Dragging a widget into a beside slot joins that row on that side; into a between-rows slot it gets its own widget row.
- [ ] Beside slots appear only on rows with room, and none is offered while a section is dragged.
- [ ] Dragging a hidden-list entry into a slot shows it there.
- [ ] Dropping in place or outside a slot changes nothing and sends no PUT.
- [ ] Every drop saves through the debounced path; a dropped section keeps its mount count at 1.
- [ ] Every `dropAt` result passes `isValid` (a property-style test over every id × every slot of a few layouts).
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-QMRB1-3 (edit mode, handles, saving) and I-QMRB1-4 (the hidden list a drag can start from).

## Spec Reference

FS-QMRB1 §Requirements R33; §Acceptance Criteria › Client: drag. User story 19.

## TDD Approach

- RED: `slotsFor` while dragging a section offers between-row slots only; while dragging a widget
  it offers beside slots on rows with room.
- GREEN: `slotsFor` and `dropAt`. Then the dnd-kit wiring, tested by firing the drop handler with
  a target rather than simulating pointer motion.
