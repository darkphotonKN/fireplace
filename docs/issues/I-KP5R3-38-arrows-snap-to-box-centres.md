---
id: I-KP5R3-38
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 38: drawn line ends snap to box centres, are stored bound, and paint to the outline"
---
Implements FS-KP5R3 §Change: Arrows stick to boxes

## What to Build

The foundation, end to end for drawing: a Line or Arrow drawn with an end near a box's centre is
stored bound to that box and painted stopping at its outline; it saves and reloads bound.

- **The bind model (R169, R170, R173).** A new pure module beside `model/curve.ts` (e.g.
  `model/bind.ts`): `BIND_REACH = 24` screen px (a tunable); the target for a point (rectangles
  and ellipses only, within `BIND_REACH / zoom` of the box centre, nearest then topmost, skipping
  the box the other end holds); and the **painted piece** of a line given the drawing: the stored
  curve trimmed at each bound end where, followed from that end, it first leaves the box's outline
  grown by half the box's stroke width (rectangle: its box, corners ignored; ellipse: its
  ellipse), as a `CurvePiece` (`curvePiece`). No trim when the stored end isn't inside its box;
  untrimmed when the two trims meet or cross.
- **The shape and the document (R179).** `LineShape` gains optional `startBind?: string` and
  `endBind?: string`. `document/drawingDocument.ts` writes each only when set, after `bend` and
  before `stroke`; reads a present bind as a non-empty string or the document is unreadable;
  drops a bind naming no shape, a text or a line (itself included), and an `endBind` naming the
  `startBind`'s box; ignores and doesn't write a bind on a box or text. No re-aim on read.
- **Snapping while drawing (R171).** `editor/editorState.ts`: `drawStart` binds the start when in
  reach; `drawMove` / `setShift` resolve the end live (Shift's 45° first, then the target); the
  draft carries the binds and the target being snapped; `drawEnd`'s line carries `startBind` /
  `endBind` with its ends exactly on the centres; the minimum length is checked on the final
  ends. The actions need the view's zoom (as `pressAt` takes `zoom`).
- **Painting (R173, R175).** `canvas/paint.ts`: a line with a bound end strokes its painted piece,
  heads at its painted ends along the tangent there, shaft to each head's base (the arrowhead
  helpers work on the piece). The draft preview paints the same. While the draft's end snaps, its
  target gets a solid accent outline, 2 screen px wide, 4 screen px outside the box (a rectangle's
  rectangle, an ellipse's ellipse). Thumbnails and the read-only viewer paint trimmed through the
  same painter.
- **Hit test, handles, selection (R174).** For a line with a bound end: `hitTest` measures to the
  painted piece; `shapeHandles` puts the end handles on the painted ends (bend handle and Label at
  the stored middle); `selectionBox` and Marquee containment use the painted piece's box. These
  need the drawing to resolve binds: thread it through (`DrawingEditor.tsx`'s scene, `cursorAt`,
  `pressAt`). Fit and thumbnail framing stay as they are.
- **Edits that don't yet follow.** Moving, resizing or deleting a box, moving the line and
  copy/paste don't update binds until I-KP5R3-40; dragging a bound end doesn't snap until
  I-KP5R3-39. Ship 38–40 together.

## Acceptance Criteria

- [ ] With the Arrow tool, a press 20 screen px from a rectangle's centre and a release 10 screen
      px from an ellipse's centre make an arrow stored exactly on both centres with `startBind` /
      `endBind`; at 200% the reach is 12 drawing px; 30 screen px away an end is free.
- [ ] Nearest centre wins; a tie goes to the topmost; the start's box is never the end's target.
- [ ] Text and lines never take a bind; Shift's 45° is applied before the snap.
- [ ] While drawing within reach, the target shows the accent outline; it goes on leaving reach,
      release and cancel.
- [ ] A bound arrow's tip sits on the grown outline of a rectangle, a Rounder rectangle and an
      ellipse, straight and bent; nothing of it paints inside the box; overlapping boxes whose
      trims cross paint the line untrimmed.
- [ ] A press inside a bound box over the hidden part hits the box; the lone selected line's end
      handles sit on its painted ends; its highlight and Marquee containment follow the painted
      piece.
- [ ] A drawing with no binds serializes as before; a bound line round-trips; `"startBind": 5` or
      `""` is unreadable; a bind to a missing id, a text, a line or itself is dropped, as is an
      `endBind` naming the `startBind`'s box; a bind on a box is ignored and not written.
- [ ] A thumbnail paints a bound arrow trimmed.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Arrows stick to boxes: R169–R171, R173–R175, R179 (amends R102 for bound
lines).

## Files Expected

- `client/src/drawing/model/bind.ts` (new), `bind.test.ts` (new)
- `client/src/drawing/model/shape.ts`, `arrowhead.ts`, `hitTest.ts`, `resize.ts` (handle places),
  `selection.ts`, `marquee.ts` and their tests
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/document/drawingDocument.ts`, `drawingDocument.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/canvas/CanvasSurface.tsx` (zoom on draw actions, if needed)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`
- `client/src/drawing/thumbnail.test.ts`

## TDD Approach

- RED: `bind.test.ts`: the target for a point 20 px from a rectangle's centre at zoom 1 is that
  rectangle; at 30 px, none; a text is never one.
- GREEN: the target finder. Then the painted piece (a straight line from a 100×100 box's centre
  trims at its edge plus half the stroke), then the document round-trip, then the draft.
