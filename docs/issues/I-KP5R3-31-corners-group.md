---
id: I-KP5R3-31
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-30]
labels: [feature]
title: "FS-KP5R3 slice 31: the Corners group restyles rectangles and sets the next one"
---
Implements FS-KP5R3 §Change: Rounded boxes

## What to Build

Following the Arrowheads pattern (R91–R95) end to end:

- **Panel (R131).** A Corners group in `StylePanel.tsx`, after Arrowheads and before the size
  group: Sharp, Round, Rounder, named "Corners sharp/round/rounder", tooltips "Sharp", "Round",
  "Rounder", `aria-pressed`, each a small CSS square outline with radius 0, 3, 6 px,
  `aria-hidden`.
- **What it shows (R132).** `selectionCorners(shapes, ids)` in `model/restyle.ts`: the rectangles'
  value, `MIXED` when they differ, hidden (`null`) with no rectangle; with nothing selected,
  `DrawingEditor` shows `currentCorners`.
- **Pick and next rectangle (R133).** `recorner(shapes, ids, corners)` changes selected rectangles
  only (no-op keeps `shapes`, so no step and no save); a `pickCorners` action committed-first like
  `pickArrowheads` (`commitFirst`), becoming `currentCorners`, which starts Round on every mount;
  mid-gesture only the Current corners change. A Rectangle draft fixes its corners at the press
  (beside `arrows` in `Draft`), `finishDraft` writes them (Round as absent), and the draft
  preview paints them.

## Acceptance Criteria

- [ ] With nothing selected, Corners shows Sharp, Round, Rounder with Round pressed on a fresh
      mount.
- [ ] A rectangle selected shows its value; a Sharp and a Round rectangle press none; only
      ellipses, lines and text hide the group.
- [ ] Rounder on two rectangles and an ellipse rounds both rectangles, leaves the ellipse, in one
      undo step and one save; Undo restores them.
- [ ] Round on all-Round rectangles changes nothing: no step, no save.
- [ ] After Sharp with nothing selected, the Rectangle tool's preview and the drawn rectangle are
      Sharp; a pick mid-draw leaves the draft's corners.
- [ ] A pick with a text or Label edit open commits the edit first.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-30 (the `corners` field, its radii and the painter).

## Spec Reference

FS-KP5R3 §Change: Rounded boxes: R131–R133.

## Files Expected

- `client/src/drawing/model/restyle.ts`, `restyle.test.ts`
- `client/src/drawing/model/shape.ts` (if `createShape` takes the corners)
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/canvas/paint.ts` (preview corners), `paint.test.ts`
- `client/src/drawing/ui/StylePanel.tsx`, `StylePanel.test.tsx`
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: `recorner([sharpRect, ellipse], {both}, 'rounder')` rounds the rect and returns the
  ellipse unchanged; `recorner` of a no-op returns the same `shapes`.
- GREEN: `recorner`/`selectionCorners`, then `pickCorners` and the draft, then the panel.
