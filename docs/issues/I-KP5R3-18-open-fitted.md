---
id: I-KP5R3-18
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-16]
labels: [feature]
title: "FS-KP5R3 slice 18: drawings open fitted to their content, the read-only viewer too"
---
Implements FS-KP5R3 §Change: Room to breathe

## What to Build

The view isn't saved, so every mount fits. Once the canvas has a size, the editor centres the
painted extent of every shape (strokes, arrowheads, Labels: the same measure as the thumbnail's
`paintedBoxes`, moved somewhere both can share) with a 32 px screen margin at the largest zoom
that shows it all, never above 100% or below 10%. An empty drawing opens at 100% with (0, 0)
top-left. A remount (Load theirs, R22) fits again. Resizing the canvas keeps the zoom and the
top-left drawing point. The read-only viewer (`DrawingEditor readOnly`: loading, and a deleted
plan drawing) opens fitted the same way, with no wheel, Space or middle-button handling. Expose
the fit as one function the zoom control's Fit button (I-KP5R3-19) calls.

If I-KP5R3-21 (bent lines) has landed, the painted extent includes each curve's bulge through
the shared bounds; no extra work here.

## Acceptance Criteria

- [ ] Shapes spanning 3000 × 2000 on a 1200 × 800 canvas open all visible, centred, 32 px margin,
      below 100%; a small drawing opens centred at 100%; an empty board at 100%, (0, 0) top-left.
- [ ] A drawing larger than 10% can show opens centred at 10%.
- [ ] A canvas with no size yet fits once it gets one.
- [ ] Load theirs after a conflict opens fitted.
- [ ] Resizing the window keeps the zoom and the top-left drawing point.
- [ ] A deleted plan drawing with shapes at negative coordinates shows them all, fitted; a wheel
      over the read-only viewer scrolls the page.
- [ ] The thumbnail's fit is unchanged (its tests still pass).
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-16 (the view)

## Spec Reference

FS-KP5R3 §Change: Room to breathe: R83, R84, R88.

## Files Expected

- `client/src/drawing/canvas/view.ts`, `view.test.ts` (the fit)
- `client/src/drawing/model/bounds.ts` or a new `model/paintedBounds.ts` (shared painted extent),
  its test
- `client/src/drawing/thumbnail.ts`, `thumbnail.test.ts` (reuse the shared extent)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx` (editor and viewer)
- `client/src/drawing/canvas/CanvasSurface.tsx` (first-size and resize hooks, if needed)

## TDD Approach

- RED: `fitView(bounds, canvas)` for a 3000 × 2000 extent on 1200 × 800 gives zoom
  `min(1, (1200 − 64) / 3000, (800 − 64) / 2000)`, centred; for no shapes, zoom 1 at (0, 0).
- GREEN: the pure fit, then the editor calls it on first size.
