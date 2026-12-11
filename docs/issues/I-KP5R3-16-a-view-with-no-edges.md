---
id: I-KP5R3-16
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 16: a view over a drawing with no edges, zoomed and panned by the wheel"
---
Implements FS-KP5R3 §Change: Room to breathe

## What to Build

The editor gets a **view** (an offset and a zoom, 10%–400%) over a drawing with no edges, driven
by the wheel. This is the foundation the other Room-to-breathe slices build on.

- **No edges (R77).** Remove `clampToCanvas` (`model/geometry.ts`) and the `CanvasExtent` that
  `moveShapes` (`move.ts`), `reshape` (`resize.ts`), `marqueeRect` (`marquee.ts`), paste
  (`paste.ts`) and the editor's `moveUpdate`, `moveEnd`, `paste` and `duplicate` actions carry
  for it. Paste and duplicate land at source plus offset, unclamped.
- **The view (R78).** A small pure module (e.g. `canvas/view.ts`: screen↔drawing, zoom about a
  point, clamp to 10%–400%). `CanvasSurface` converts every pointer point (press, move, release,
  double-click, hover `cursorAt`) to drawing space before dispatching; `DrawingEditor` paints
  the scene through the view's transform. The model never sees screen coordinates.
- **Wheel (R79, R80 wheel part).** A non-passive `wheel` listener on the canvas: Ctrl/⌘+wheel
  (and pinch, which arrives with Ctrl) zooms about the pointer at ~10% a notch, proportional for
  trackpads (a tunable); a plain wheel pans by its delta; Shift+wheel pans sideways; line-mode
  deltas count 16 px a line. `preventDefault` so the page never scrolls or zooms from the canvas.
- **Screen sizes (R85).** Handles and `HANDLE_HIT`, `LINE_HIT_TOLERANCE`, the Marquee threshold,
  the selection dash and width and the Marquee outline stay constant on screen (divided by the
  zoom in drawing space). Strokes, text, heads and halos scale.
- **Overlays (R86).** `TextEditor` and `LabelEditor` sit at their paint's screen position at font
  size × zoom and follow a pan or zoom; panning or zooming never finishes an edit.
- **Paper and grid (R87).** Split `paintPaper`: paper and glow in screen space, unmoved by the
  view; the dot grid through the view, dots 1 px on screen, spacing doubling from 24 drawing px
  until ≥ 12 screen px. The thumbnail still paints the grid through its own fit.
- **Never a change (R89, R90).** The view adds no undo step, no `onChange`, no autosave. The
  browser's ⌘/Ctrl `+`/`−`/`0` is left alone. Both the board and a plan drawing page get it (one
  editor).

Until I-KP5R3-18, the editor opens at 100% with (0, 0) top-left, as today.

## Acceptance Criteria

- [ ] Shapes move, resize, line ends drag and Marquees extend past the canvas edge, unclamped; a
      shape dropped at negative coordinates is stored and reloads there.
- [ ] Paste and duplicate land at source plus offset, unclamped; no model function takes the
      canvas size; `clampToCanvas` is gone.
- [ ] Ctrl+wheel and ⌘+wheel zoom about the pointer (the drawing point under it stays within
      1 px); the zoom stops at 10% and 400%.
- [ ] A plain wheel pans; Shift+wheel pans sideways; a line-mode delta pans 16 px a line; a
      wheel over the canvas never scrolls or zooms the page; over the toolbar or panel it does
      nothing new.
- [ ] At 10% and 400%: handles are 8 px on screen, a line is hit within 6 screen px, the
      selection dash looks as at 100%.
- [ ] At 200%, the text overlay opens over its text at twice its size and follows a pan while
      staying open and focused; the same for the Label editor.
- [ ] Panning moves the grid with the shapes; the paper and glow stay put; at 10% the dots are at
      least 12 px apart on screen.
- [ ] Zooming and panning never call `onChange` or add an undo step.
- [ ] A thumbnail of shapes at negative coordinates frames them all.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Room to breathe: R77, R78, R79, R80 (wheel), R85, R86, R87, R89, R90.

## Files Expected

- `client/src/drawing/canvas/view.ts` (new) and `view.test.ts` (new)
- `client/src/drawing/canvas/CanvasSurface.tsx`, `CanvasSurface.test.tsx`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`
- `client/src/drawing/model/geometry.ts`, `move.ts`, `resize.ts`, `marquee.ts`, `paste.ts`,
  `hitTest.ts` and their tests
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/input/useClipboardKeys.ts` (no canvas extent), its tests
- `client/src/drawing/ui/TextEditor.tsx`, `LabelEditor.tsx` and their tests
- `client/src/drawing/thumbnail.ts` (grid through the split `paintPaper`), `thumbnail.test.ts`
- `client/src/drawing/test/pointerEvents.ts` (wheel helpers, if needed)

## TDD Approach

- RED: `view.test.ts`: zooming 2× about (300, 200) keeps the drawing point under (300, 200);
  zoom clamps at 0.1 and 4.
- GREEN: the pure view module; then `CanvasSurface` converts points through it.
