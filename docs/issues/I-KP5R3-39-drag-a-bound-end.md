---
id: I-KP5R3-39
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-38]
labels: [feature]
title: "FS-KP5R3 slice 39: dragging a line end binds, rebinds or frees it"
---
Implements FS-KP5R3 §Change: Arrows stick to boxes

## What to Build

Dragging a lone selected line's end handle snaps to box centres as drawing does, and dragging a
bound end away frees it.

- **From the painted end (R172).** The drag starts from where the end is painted (its handle's
  place, I-KP5R3-38), so the grab never jumps; the end follows the pointer's displacement, Shift's
  45° included (relative to the other end's stored point), then the target is found from there.
- **Bind, rebind, free (R172).** In reach of a target, the end shows on its centre, bound, with the
  target's accent outline (R175); dropped there it binds (same box or another). Beyond reach of
  every target it is free where dropped and its bind is removed. The release is one undo step and
  one change; a press without movement changes nothing; a cancel or lost capture reverts binds
  included. The bend handle's drag keeps binds as they are.
- `model/resize.ts`'s `reshape`/`dragEnd` (or the bind module) gains the drawing and the zoom it
  needs; `editor/editorState.ts`'s `moveUpdate`/`moveEnd` for a line-end `resize` carry the target
  for the outline; `canvas/paint.ts` paints that outline as for a draft.

## Acceptance Criteria

- [ ] Grabbing a bound end's handle and moving 1 px moves the painted end 1 px, with no jump.
- [ ] Dropped 30 screen px from every centre, the end is free there and no bind is stored.
- [ ] Dropped near another box's centre it binds there; near its own box's centre it stays bound.
- [ ] Never binds to the box the other end holds.
- [ ] The target outline shows while in reach and goes on release and cancel.
- [ ] One undo step restores the earlier bind; a click on the handle adds no step.
- [ ] Bending a bound line keeps both binds.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-38 (the bind model, stored binds, painted ends and handles)

## Spec Reference

FS-KP5R3 §Change: Arrows stick to boxes: R172, R175 for the end drag (amends the line-end drag of
R77 and R101).

## Files Expected

- `client/src/drawing/model/resize.ts`, `resize.test.ts`
- `client/src/drawing/model/bind.ts`, `bind.test.ts`
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/DrawingEditor.tsx`

## TDD Approach

- RED: `editorState.test.ts`: a line bound at its end to box A; `pressAt` on its end handle,
  `moveEnd` 100 screen px away from every centre: the line's `endBind` is gone and its end is the
  painted end plus the displacement.
- GREEN: the end drag from the painted end with unbinding, then binding and rebinding.
