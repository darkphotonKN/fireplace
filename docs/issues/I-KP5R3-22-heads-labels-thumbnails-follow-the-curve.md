---
id: I-KP5R3-22
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-21]
labels: [feature]
title: "FS-KP5R3 slice 22: arrowheads, Labels and thumbnails follow a bent line"
---
Implements FS-KP5R3 §Change: Bent arrows

## What to Build

The rest of R102 on top of I-KP5R3-21's curve:

- **Arrowheads.** Each head's tip is on its end of the curve and points along the tangent there
  (from the control point toward the end: `arrowheadPoints(end, control, width)`); the shaft
  stops at the head's base, so a thick stroke never pokes past the tip, for one head or two.
- **Labels.** A line's Label is centred on the curve's middle (the t = ½ point), unrotated, with
  its gap clipped out of the curve as today; the Label editor opens there
  (`layoutLineLabel`, `lineLabelEditorLayout`); the Label's hit box moves with it.
- **Thumbnails.** `paintedBoxes` includes the curve's tight bounds and its heads' corners, so a
  bent arrow is fitted with its bulge, and the thumbnail paints the curve (R49).

Not blocked by §Change: Arrowheads: the heads already exist through the Arrow tool; whichever
ends a line has, they follow the curve.

## Acceptance Criteria

- [ ] A bent arrow's head points along the curve at its end; its shaft never passes the tip, with
      one head and with two.
- [ ] A straight line's heads and shaft are exactly as before (existing tests unchanged).
- [ ] A Label on a bent line sits at the curve's middle with the curve gapped under it; a press on
      that Label selects the line; the Label editor opens there.
- [ ] The thumbnail of a drawing with a deep bent arrow shows the curve, fitted with its bulge.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-21 (the bend and the curve module)

## Spec Reference

FS-KP5R3 §Change: Bent arrows: R102 (arrowheads, Labels, thumbnails).

## Files Expected

- `client/src/drawing/model/arrowhead.ts`, `arrowhead.test.ts`
- `client/src/drawing/model/label.ts`, `label.test.ts`
- `client/src/drawing/model/hitTest.ts`, `hitTest.test.ts` (Label box on a curve)
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/thumbnail.ts`, `thumbnail.test.ts`
- `client/src/drawing/DrawingEditor.tsx` (Label editor placement, if not already through
  `label.ts`)

## TDD Approach

- RED: for a horizontal line (0,0)→(100,0) with bend 20 and an end head, the head's tip is
  (100,0) and its axis points from (50,40) to (100,0).
- GREEN: curve-aware `lineShaft` and head placement.
