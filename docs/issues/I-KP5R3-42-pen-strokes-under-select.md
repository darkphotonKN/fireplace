---
id: I-KP5R3-42
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-41]
labels: [feature]
title: "FS-KP5R3 slice 42: Pen strokes select, move, scale, copy, delete and restyle"
---
Implements FS-KP5R3 §Change: Pen

## What to Build

Under Select a Pen stroke behaves as a shape: it is hit, selected, moved, scaled by its corner
handles, copied, deleted and restyled, and it is never a line-end target or a Label holder.

- **Hit test (R191).** `model/hitTest.ts`: a stroke is hit within `strokeWidth / 2 +
  LINE_HIT_TOLERANCE / zoom` of the polyline through its stored points (a dot: of its point);
  topmost wins. Selection highlight and Marquee containment use `shapeBounds` (its points' box,
  from I-KP5R3-41), so `model/selection.ts` and `model/marquee.ts` need only tests.
- **Move, copy, delete, select-all (R192).** `model/move.ts translate` moves every point and rounds
  to 0.1 (R190); `model/paste.ts placeCopies` then gives copies, pastes and duplicates the paste
  step and new ids. Delete and Cut remove strokes; deleting a stroke loosens nothing.
- **No Label (R192).** `doubleClickAt` on a stroke and `editSelected` (Enter) with a lone stroke
  open nothing, and the double-click makes no new text; the stroke stays selected.
- **Scaling (R193).** `model/resize.ts`: a lone selected stroke shows the four corner handles on
  its selection highlight (no side, end or bend handles). Dragging one resizes its points' box as
  `resizeBox` does (fixed opposite corner, `MIN_SHAPE_SIZE` on a scaled axis, flipping mirrors)
  and maps each point linearly from the old box to the new, rounded to 0.1, width unchanged.
  Shift keeps proportions (the larger scale on both axes). An axis with no extent isn't scaled; a
  dot's handles change nothing. One undo step on release; cancel or lost capture reverts.
- **Restyle (R194).** Stroke and Width picks set selected strokes (from I-KP5R3-41's `STYLE_KEYS`);
  Fill, Font size, Font, Arrowheads and Corners leave them alone; a mixed Selection shows the
  union of groups.
- **Not a target (R195).** A line end drawn or dragged over a stroke stays free; moving,
  resizing or deleting a stroke changes no line.

## Acceptance Criteria

- [ ] A press within half the width + 6 screen px of a stroke's path selects it; 10 screen px off
      a thin stroke doesn't; on a dot, within that distance of its point.
- [ ] Shift-click toggles a stroke; the Marquee selects it only when its points' box is fully
      inside; select-all includes strokes.
- [ ] Moving a selected stroke shifts every point by the displacement, one undo step; a click with
      no movement adds no step.
- [ ] Copy/paste and duplicate give a stroke with the same points (offset by the paste step),
      colour and width, and a new id; Delete and Cut remove it, one undo step each.
- [ ] Double-click and Enter on a lone stroke open nothing and add no text.
- [ ] A lone selected stroke shows exactly four corner handles; dragging the south-east one to
      double the box doubles every point's distance from the north-west corner, width unchanged;
      Shift keeps proportions; dragging past the fixed corner mirrors it; a horizontal stroke
      scales along x only; a dot's handles change nothing.
- [ ] A Stroke or Width pick restyles selected strokes in one step; a Fill or Font pick leaves
      them alone; strokes with boxes selected show the union of groups.
- [ ] A line end released on a stroke is free.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-41 (the `pen` shape, its bounds, storage and painting)

## Spec Reference

FS-KP5R3 §Change: Pen: R191–R195 (R192 and R193 under Select; R194 picks; R195 no bind).

## Files Expected

- `client/src/drawing/model/hitTest.ts`, `hitTest.test.ts`
- `client/src/drawing/model/move.ts`, `move.test.ts`
- `client/src/drawing/model/resize.ts`, `resize.test.ts`
- `client/src/drawing/model/pen.ts`, `pen.test.ts` (scaling)
- `client/src/drawing/model/selection.test.ts`, `marquee.test.ts`, `paste.test.ts`,
  `deleteShape.test.ts`, `restyle.test.ts`, `bind.test.ts`
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/DrawingEditor.test.tsx`

## TDD Approach

- RED: `hitTest.test.ts`: a 1 px stroke through (0,0), (100,0): a press at (50,6) hits it at zoom
  1, (50,7) doesn't; at zoom 2, (50,3.5) hits and (50,4) doesn't.
- GREEN: a `pen` case in `contains` measuring distance to the stroke's polyline.
