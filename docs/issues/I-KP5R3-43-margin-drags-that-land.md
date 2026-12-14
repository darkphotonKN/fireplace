---
id: I-KP5R3-43
status: done
implements: FS-KP5R3
blocked_by: []
labels: [bug]
title: "FS-KP5R3 slice 43: margin drags that land: a row's card and margin take the drop, an overlay follows the pointer, the target row lights and an open slot shows where it lands"
---
Implements FS-KP5R3 §Change: Margin drags that land, and a margin toggle (§Requirements R210–R214, §Acceptance Criteria, §Edge States)

## What to Build

Dragging a drawing tile in the margin reading (wide grid, All filter) lands where the user aims
and shows where before the drop. Client only.

- **Placement** (`lib/marginOrder.ts`): a pure helper for "last in row `headId`'s margin" (after
  its last drawing; null when already there), and one for "at slot `i` of row `headId`" (null when
  the order is unchanged). Both return the whole top-level permutation (FS-0009), as the existing
  helpers do. Change: Create a drawing from a card (slice 47) reuses the end-of-row helper.
- **Targets** (R210): every row with an item is one droppable spanning its card and its margin
  (`PlanMargin.tsx` rows, data `containerId: MARGIN_SET`), plus the lead row's margin; these
  replace the empty-margin-only `margin:<itemId>` droppable. A collision rule used only when the
  dragged item is in `MARGIN_SET` (a new `lib/marginCollision.ts`, or a branch in
  `closestInSameSet`): the row under the pointer, else the vertically nearest row inside the
  margin reading's box, else none; with no pointer (keyboard), the row nearest the overlay's
  centre. Card and step drags keep `closestInSameSet` unchanged.
- **Where it lands** (R211): over the card → last in the row; over the margin → the slot before
  the first tile whose vertical centre is below the pointer, else last. `dropItem` in `Todo.tsx`
  turns that into the order and calls `commitOrder` as today; an unchanged order sends nothing.
- **What it shows** (R212): a `DragOverlay` (from the installed `@dnd-kit/core`) with a copy of
  the tile and a caption "beside ‹card›" / "at the top of the margin" (`besidePhrase`); the
  original stays at 0.4 opacity; the target row's margin rule turns primary over a faint wash and
  its card takes a faint primary outline; a dashed slot a tile's height opens at the landing place
  and only that row's lower tiles slide. No tile in another row moves (the shared
  `rectSortingStrategy` displacement across rows goes for the margin set). Settle on drop, return
  on cancel.
- **Inputs and motion** (R213, R214): today's mouse, touch and keyboard sensors; under
  `prefers-reduced-motion` no slide or settle.

Not here: the clip toast and highlight (slice 44), the toggle (slice 45), the narrow fold and the
list reading's drags (Out of Scope: they keep G28 as before).

If any of this needs dnd-kit replaced, or a collision change outside the margin set, stop and
escalate (charter standing order).

## Acceptance Criteria

- [ ] Over a row's card: that row's margin and card light, a slot opens last in its margin, and
      a release lands the drawing there with one whole top-level order.
- [ ] Over another row's margin: the slot opens before the first tile whose centre is below the
      pointer; over an empty margin it is the first; a release lands it there.
- [ ] Between two rows the nearer row stays lit; outside the margin reading nothing is lit and a
      release sends nothing.
- [ ] No tile outside the target row moves during the drag; the overlay follows the pointer with
      its caption; the original stays at 0.4 opacity.
- [ ] A release on its own place, or on its own row's card when already last, sends nothing.
- [ ] Card drags are unchanged: cards move among cards with their drawings.
- [ ] Keyboard Space/arrows/Space moves a drawing to another row with the same cues; Escape
      cancels and sends nothing.
- [ ] Reduced motion: slot and lit row show with no slide or settle.
- [ ] Tests: `lib/marginOrder.test.ts` (end-of-row and slot helpers), a new collision-rule test,
      `components/ChecklistGrid.test.tsx`, `components/Todo.drag.test.tsx`; `npm test`,
      `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Margin drags that land, and a margin toggle: R210, R211, R212, R213 (inputs;
its announcement words land in slice 44), R214; amends G28 and R69.

Files expected: `client/src/lib/marginOrder.ts`, `client/src/lib/marginOrder.test.ts`,
`client/src/lib/sortableCollision.ts` and/or a new `client/src/lib/marginCollision.ts` (+ test),
`client/src/components/PlanMargin.tsx`, `client/src/components/ChecklistGrid.tsx`,
`client/src/components/ChecklistGrid.test.tsx`, `client/src/components/DrawingTile.tsx`,
`client/src/components/SortableItem.tsx` (if the margin set needs its own strategy or overlay
hook), `client/src/components/Todo.tsx` (`DndContext` handlers, `dropItem`, `DragOverlay`),
`client/src/components/Todo.drag.test.tsx`.

## TDD Approach

- RED: `marginOrder.test.ts`: dropping drawing D (row A) on row B's card puts D after B's last
  drawing and leaves every other id in place; already last → null.
- GREEN: the end-of-row helper; then the collision rule's test (pointer over card → row B; in the
  gap → nearer row), then the drop wiring in `Todo.drag.test.tsx`.
