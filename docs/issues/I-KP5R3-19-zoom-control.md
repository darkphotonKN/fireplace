---
id: I-KP5R3-19
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-16, I-KP5R3-18]
labels: [feature]
title: "FS-KP5R3 slice 19: the zoom control: −, percent, +, Fit"
---
Implements FS-KP5R3 §Change: Room to breathe

## What to Build

A small cluster in the editor's top-right corner, opposite the style panel and clear of the clip
note and status chips: **−**, the zoom as a whole percent, **+**, **Fit**. − and + step along 10,
25, 50, 75, 100, 125, 150, 200, 300, 400% about the view's centre and are disabled at their end
stops; clicking the percent resets to 100% about the centre; Fit applies I-KP5R3-18's fit. The
buttons are named "Zoom out", "Reset zoom to 100%", "Zoom in" and "Fit to drawing", with
tooltips, focusable and styled like the toolbar's. It is the editor's, so `/board` and a plan
drawing page both show it; the read-only viewer doesn't.

## Acceptance Criteria

- [ ] The control sits top-right in the editor on `/board` and a plan drawing page, named and
      with tooltips; the percent shows the zoom rounded.
- [ ] − and + step along the stops about the centre; − disabled at 10%, + at 400%; from 110%,
      − gives 100% and + gives 125%.
- [ ] Clicking the percent gives 100% about the centre; Fit fits the current shapes.
- [ ] The percent updates as the wheel zooms.
- [ ] At 375 px wide the control, the toolbar and the style panel don't overlap.
- [ ] None of it adds an undo step or a save.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-16 (the view), I-KP5R3-18 (the fit)

## Spec Reference

FS-KP5R3 §Change: Room to breathe: R82 (and R83 through Fit).

## Files Expected

- `client/src/drawing/ui/ZoomControl.tsx` (new), `ZoomControl.test.tsx` (new)
- `client/src/drawing/canvas/view.ts`, `view.test.ts` (the stops)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: `nextStop(1.1, 'down')` is 1 and `nextStop(1.1, 'up')` is 1.25; `nextStop(4, 'up')` is null.
- GREEN: the stop ladder, then the control.
