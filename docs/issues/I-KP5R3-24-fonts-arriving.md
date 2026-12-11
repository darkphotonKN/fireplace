---
id: I-KP5R3-24
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-23]
labels: [feature]
title: "FS-KP5R3 slice 24: re-measure and repaint once a face loads, without a save"
---
Implements FS-KP5R3 §Change: Three fonts

## What to Build

A canvas can't draw a web font before it has loaded. When the editor mounts it asks for
Fireplace and Hand (`document.fonts.load` with each resolved family) and paints with the fallback
meanwhile. When a face loads, the editor re-measures every text in that face and repaints, once
per face. The re-measure is not a user change: no undo step, no `onChange`, no autosave of its
own; corrected boxes go out with the next real save. Picking a face that hasn't loaded starts its
load and repaints when it arrives. A face that fails to load leaves its shapes in the fallback,
showing nothing. A thumbnail made before a face arrives uses the fallback; the next save remakes
it.

## Acceptance Criteria

- [ ] Opening a drawing with Hand text before Caveat has loaded paints the fallback, then
      repaints in Caveat with a re-measured box, with no undo step and no save.
- [ ] Each face triggers at most one re-measure per mount.
- [ ] A rejected `document.fonts.load` leaves the fallback and logs no user-facing error.
- [ ] The next real change saves the re-measured boxes with it.
- [ ] Picking Hand before Caveat loads repaints when it arrives.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-23 (faces and the per-shape font)

## Spec Reference

FS-KP5R3 §Change: Three fonts: R109 (and R110's fallback thumbnail).

## Files Expected

- `client/src/drawing/canvas/fonts.ts`, `fonts.test.ts` (load and notify)
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts` (an unrecorded re-measure)
- `client/src/drawing/editor/history.ts`, `history.test.ts` (if the re-measure must bypass it)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: dispatching the re-measure action changes a Hand text's box, leaves `past` empty, and
  `onChange` isn't called.
- GREEN: a reducer action outside `withHistory`, and the editor ignores it for `onChange`.
