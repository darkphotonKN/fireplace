---
id: I-KP5R3-30
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 30: rectangles paint with rounded corners, and Sharp/Rounder are stored"
---
Implements FS-KP5R3 §Change: Rounded boxes

## What to Build

- **The model.** A `Corners` type (`'sharp' | 'round' | 'rounder'`) and its radii (Sharp 0, Round
  8, Rounder 20, a tunable) in `model/style.ts` or a small `model/corners.ts`; `BoxShape` gains an
  optional `corners` (absent is Round), meaningful only on a rectangle; a `cornerRadius(shape)`
  helper capping at half the shorter side.
- **Stored (R134).** `drawingDocument.ts`: a rectangle writes `corners` after `fontSize`, before
  `label`, only for Sharp or Rounder; Round writes no key. Read: on a rectangle a present
  `corners` must be sharp/round/rounder or the document is unreadable; `"round"` reads Round and
  is written absent; on any other type it is ignored and dropped. Version stays 3.
- **Painted (R135).** `paint.ts paintShape`: a rectangle's fill and stroke follow one rounded path
  on its box (stroke centred on the edge), radius from the shape; the halo pass and thumbnails
  follow, as they go through the same painter. With no field, every existing rectangle paints
  Round.
- **Unchanged (R136).** Hit test, bounds, selection outline, handles, Marquee, resize, Label
  layout and `clipInsideStroke` stay rectangular; ellipses, lines and text unchanged.

## Acceptance Criteria

- [ ] An existing drawing's rectangles paint Round and re-save to the same string.
- [ ] Sharp stores `"corners": "sharp"`, Rounder `"rounder"`, Round no key; each reads back the
      same.
- [ ] `"corners": "oval"` on a rectangle is unreadable; `"round"` reads Round, written without the
      key; `"corners": "sharp"` on an ellipse is dropped.
- [ ] The path's radius is 8 (Round), 20 (Rounder), 0 (Sharp) on a large box, and 12 on a 24×100
      box at Rounder; fill and stroke use the same path.
- [ ] A press in a Rounder rectangle's cut-off corner hits it; its outline and handles are the
      box's.
- [ ] A new thumbnail paints rectangles with their corners.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Rounded boxes: R134–R136 (and R135's radii).

## Files Expected

- `client/src/drawing/model/style.ts` (or new `model/corners.ts` + `corners.test.ts`),
  `style.test.ts`
- `client/src/drawing/model/shape.ts`
- `client/src/drawing/document/drawingDocument.ts`, `drawingDocument.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/model/hitTest.test.ts` (corner press), `client/src/drawing/thumbnail.test.ts`

## TDD Approach

- RED: `cornerRadius({ type: 'rectangle', width: 24, height: 100, corners: 'rounder' … })` is 12;
  `serializeDrawing([roundRect])` has no `corners` key; `parseDrawing` of `"corners": "oval"` is
  unreadable.
- GREEN: the helper, the document read/write, then the painter's rounded path.
