---
id: I-KP5R3-40
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-38]
labels: [feature]
title: "FS-KP5R3 slice 40: bound ends follow box moves and resizes, and come loose on line move, delete and copy"
---
Implements FS-KP5R3 §Change: Arrows stick to boxes

## What to Build

Every edit that touches a bound box or a bound line keeps the binds right, in the same change as
the edit.

- **Follow (R176).** Moving or resizing a box re-aims every end bound to it at the box's new
  centre, for every bound line, selected or not, live during the drag (the scene's lines follow
  the move or resize preview) and committed with the box: one undo step, one autosave. `bend`
  kept. Two boxes sharing a centre leave a zero-length line that keeps its binds.
- **Loose on a line move (R177).** In a move, a line's end keeps its bind only if its box is in
  the same move; any other bound end is freed at its painted place (I-KP5R3-38's piece), then moved
  with the line; `bend` kept. A move never binds. A move with no displacement changes nothing.
- **Delete (R178).** Deleting (Delete, Cut) a box frees every end bound to it at its painted
  place in the same change; `bend` kept. Undo restores the box and the binds.
- **Copy, paste, duplicate (R180).** `copiedShapes` (which sees the whole drawing) frees, in the
  copy, every end whose box isn't copied, at its painted place; `placeCopies` remaps binds to the
  copied boxes' new ids. The original is untouched.
- **Undo and the rest (R181).** Snapshot undo covers it; style, arrowhead, corner and Label picks
  and the bend drag keep binds (check `model/restyle.ts` and `model/label.ts` keep the fields).
- Where: `model/move.ts` (or the bind module) gains a drawing-aware step that re-aims and frees;
  `editor/editorState.ts`'s `moveUpdate`/`moveEnd` for a move and a box `resize`, `deleteShapes`,
  `paste`, `duplicate`; `sceneShapes` shows the followed lines live.

## Acceptance Criteria

- [ ] Moving a bound box moves the bound ends with it live; release is one undo step restoring box
      and line; a bent line keeps its `bend`.
- [ ] Resizing a bound box re-aims at its new centre, live and in one step.
- [ ] A line bound to a moved box that isn't selected follows.
- [ ] Moving the line alone frees both ends at their painted places; with both boxes keeps both
      binds; with one keeps that end and frees the other.
- [ ] A click on a bound line changes nothing and adds no step.
- [ ] Deleting a bound box frees the end at its painted place in one step; Undo restores both.
- [ ] Copy+paste and duplicate of a box and its bound arrow give an arrow bound to the copy box;
      the arrow alone gives a free copy whose end sits at the original's painted end.
- [ ] Picking a style, arrowheads or a Label, and bending, keep binds.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-38 (the bind model, stored binds and the painted piece)

## Spec Reference

FS-KP5R3 §Change: Arrows stick to boxes: R176–R178, R180, R181.

## Files Expected

- `client/src/drawing/model/move.ts`, `move.test.ts`
- `client/src/drawing/model/bind.ts`, `bind.test.ts`
- `client/src/drawing/model/deleteShape.ts`, `deleteShape.test.ts`
- `client/src/drawing/model/paste.ts`, `paste.test.ts`
- `client/src/drawing/input/useClipboardKeys.ts`, `useClipboardKeys.test.ts` (if the copy
  signature changes)
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/model/restyle.test.ts` (binds kept)

## TDD Approach

- RED: `editorState.test.ts`: a box and an arrow bound to it; move the box by (50, 0) and release:
  the arrow's bound end is the box's new centre, and one undo restores both.
- GREEN: the re-aim on move, then resize, then the line-move freeing, delete, copy and paste.
