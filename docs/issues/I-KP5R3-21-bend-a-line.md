---
id: I-KP5R3-21
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 21: bend a line by its middle handle, stored as one optional number"
---
Implements FS-KP5R3 §Change: Bent arrows

## What to Build

A user can bend one selected line into a smooth curve and it saves, reloads, selects and hit-tests
as a curve.

- **The bend (R96).** Optional `bend` on `LineShape`: the signed distance in drawing px from the
  straight midpoint to the curve's middle along `n = (−(y2 − y1), x2 − x1) / length`. The line is
  the quadratic Bézier whose t = ½ point is `midpoint + bend × n` (control `midpoint + 2·bend·n`).
  Put the curve math in one pure module (e.g. `model/curve.ts`).
- **Stored (R97).** `drawingDocument.ts` writes `bend` after `endArrow`, only when non-zero; a
  present `bend` must be finite or the document is unreadable; 0 reads straight. v3 stays.
- **New lines straight (R98).**
- **The handle (R99).** One selected non-zero-length line gets a third handle at the curve's
  middle, same size and look as the end handles, above the Label; `move` cursor over it.
- **Dragging (R100).** Live bend through the pointer's projection on the perpendicular through
  the midpoint; one undo step on release; within 6 screen px of straight it snaps straight and
  drops `bend`; a press without a drag changes nothing (a double-click there still opens the
  Label editor); a lost pointer or cancel reverts; Shift does nothing.
- **Kept (R101).** Move, end drags (with Shift snap), paste, duplicate, undo/redo and style picks
  keep `bend`; a zero-length line shows no bend handle and keeps its `bend`.
- **The curve itself (R102, stroke, hit test, bounds).** The stroke is the curve; the hit test
  measures distance to the curve; `lineBounds` is the curve's tight box (extreme included), so
  the selection highlight, Marquee containment and paste placement follow it.

Arrowheads, Labels and the thumbnail follow the curve in I-KP5R3-22. If I-KP5R3-16 (the view)
has landed, the handle and the 6 px snap are screen sizes (R85).

## Acceptance Criteria

- [ ] One selected line shows three handles; two shapes or a zero-length line show no middle one.
- [ ] Dragging the middle handle bends the line live through it, across the line only.
- [ ] Release adds one undo step; Undo straightens, Redo bends.
- [ ] Release within 6 screen px of straight leaves it straight with no `bend` stored.
- [ ] A press without movement on the handle changes nothing; a double-click there opens the
      Label editor.
- [ ] A bent line reloads the same; a drawing with no bent lines serializes as before.
- [ ] `"bend": "x"` or `null` makes the document unreadable; `"bend": 0` reads straight.
- [ ] Moving, end-dragging, copying, pasting and duplicating keep `bend`.
- [ ] A press within 6 px of the curve selects it; a press on the chord far from it doesn't.
- [ ] The highlight wraps the bulge; a Marquee around the chord only doesn't select it.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Bent arrows: R96–R101, R102 (stroke, hit test, bounds).

## Files Expected

- `client/src/drawing/model/curve.ts` (new), `curve.test.ts` (new)
- `client/src/drawing/model/shape.ts`, `shape.test.ts`
- `client/src/drawing/model/bounds.ts`, `bounds.test.ts`
- `client/src/drawing/model/hitTest.ts`, `hitTest.test.ts`
- `client/src/drawing/model/resize.ts`, `resize.test.ts` (the bend handle and drag)
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/document/drawingDocument.ts`, `drawingDocument.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts` (stroke the curve)
- `client/src/drawing/DrawingEditor.tsx` (handle cursor)

## TDD Approach

- RED: `curvePoint(line with bend 20, 0.5)` is 20 px from the midpoint along `n`;
  `lineBounds` of a horizontal line from (0,0) to (100,0) with bend 20 spans y 0..20.
- GREEN: `model/curve.ts`, then bounds and hit test on it.
