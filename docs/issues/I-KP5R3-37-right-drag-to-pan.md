---
id: I-KP5R3-37
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 37: right-button drag pans, no context menu on the canvas"
---
Implements FS-KP5R3 §Change: Right-drag to pan

## What to Build

A right-button drag on the editor's canvas pans the view exactly as a middle-button drag does
today, under every tool, and the browser's context menu never opens over the editor's canvas.

- **Right pans (R165).** `canvas/useViewPan.ts` starts a pan on the secondary button
  (`event.button === 2`, held bit `buttons & 2`) as it does on the middle one: only when no draw
  or Select gesture owns a pointer, `grabbing` while dragging, ending on release, cancel, lost
  capture, or when its own held bit is gone. A right press with no drag does nothing.
- **No menu (R166).** `CanvasSurface.tsx` prevents `contextmenu` on the canvas while the view can
  change (`onViewChange` present), which covers a right press, a right-drag's release and the menu
  key. A right press's `mousedown` default is prevented as the middle's is, so focus stays and an
  open text or Label edit stays open. The read-only viewer (no `onViewChange`) handles no right
  button and keeps the browser's menu.
- **One button at a time (R167).** A second button pressed mid-gesture starts nothing (a chorded
  press arrives as a pointer move, so this mostly holds already; check the pan and Select paths).
  A draw, move, resize, bend or Marquee by the primary ends when the primary goes up, even with
  the right still held: in `onPointerMove`, a gesture pointer whose `buttons & 1` is gone while
  other buttons are held is treated as that gesture's release (`drawEnd` / `moveEnd` at that
  point), not a cancel and not a continued drag.
- **Never a change (R168).** No undo step, `onChange` or autosave from any pan.

## Acceptance Criteria

- [ ] A right-drag pans under Select, Rectangle, Line, Arrow and Text with `grabbing`; no shape is
      created, moved or selected; the tool is unchanged.
- [ ] A right press without movement changes nothing.
- [ ] The editor canvas's `contextmenu` default is prevented; the read-only viewer's is not.
- [ ] With a text or Label edit open, a right-drag pans and the edit stays open and focused.
- [ ] Left pressed mid right-drag: no draw or select; the pan goes on until the right release.
- [ ] Right pressed mid-draw: no pan, no menu; releasing the left (right still held) commits the
      shape at that point. The same for a move, a resize and a Marquee.
- [ ] Space+drag and middle-drag pan as before.
- [ ] No undo step, `onChange` or autosave from a right-drag pan.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Right-drag to pan: R165–R168 (amends R80, R86's middle-press rule, R88).

## Files Expected

- `client/src/drawing/canvas/useViewPan.ts`
- `client/src/drawing/canvas/CanvasSurface.tsx`, `CanvasSurface.test.tsx`
- `client/src/drawing/DrawingEditor.test.tsx` (editor-level: edit stays open, no `onChange`)

## TDD Approach

- RED: in `CanvasSurface.test.tsx`, a pointerdown with `button: 2, buttons: 2` and a move pans the
  view by the move's delta and dispatches nothing; a `contextmenu` event on the canvas is
  `defaultPrevented`.
- GREEN: the secondary button and its held bit in `useViewPan`, the canvas's `onContextMenu`.
- Then RED/GREEN the chorded release: left down, right added (move with `buttons: 3`), left up
  (move with `buttons: 2`) dispatches `drawEnd`.
