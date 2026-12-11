---
id: I-KP5R3-17
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-16]
labels: [feature]
title: "FS-KP5R3 slice 17: pan by Space+drag and middle-button drag"
---
Implements FS-KP5R3 §Change: Room to breathe

## What to Build

Drag-to-pan, with no hand tool. Holding **Space** and dragging with the primary button, or
dragging with the **middle button**, pans the view with the pointer: `grab` cursor while Space is
held, `grabbing` while dragging. Space pans only while the editor has the keys (R3): in the text
editor, the Label editor or any field it types a space. Space held during a draw, move, resize,
bend or Marquee does nothing until that gesture ends; a pan never starts, ends or cancels a shape
gesture; Space never changes the tool; a handled Space is `preventDefault`ed. A middle-button
press while an edit is open pans and leaves the edit open.

## Acceptance Criteria

- [ ] Space+drag and middle-button drag pan the view with the pointer, with `grab`/`grabbing`
      cursors; neither creates, moves or selects a shape, nor adds an undo step or a save.
- [ ] Space in the text editor, Label editor or a page field types a space; with the editor's
      keys it is prevented and never scrolls the page.
- [ ] Space pressed mid-draw does nothing until the draw ends; the drawn shape is unchanged by it.
- [ ] Releasing Space mid-pan ends the pan; the tool is the same before and after.
- [ ] A middle-button pan with a text edit open keeps the edit open and focused.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-16 (the view)

## Spec Reference

FS-KP5R3 §Change: Room to breathe: R80 (drag part), R81, R86 (middle press with an edit open).

## Files Expected

- `client/src/drawing/canvas/CanvasSurface.tsx`, `CanvasSurface.test.tsx`
- `client/src/drawing/input/spaceKey.ts`, `useSpaceKey.ts` (new) and `spaceKey.test.ts` (new)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: a pure classifier: Space with focus in a textarea is `ignore`; on the canvas with no
  gesture it is `pan`; mid-gesture it is `suppress`.
- GREEN: the classifier and the hook, then the surface's pan gesture.
