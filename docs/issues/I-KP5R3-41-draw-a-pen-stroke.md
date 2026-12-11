---
id: I-KP5R3-41
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 41: the Pen tool draws, stores and paints a stroke"
---
Implements FS-KP5R3 §Change: Pen

## What to Build

A seventh Tool, Pen, that draws freehand strokes which are stored in the v3 document and painted
everywhere a drawing is painted.

- **Tool and key (R184).** `pen` joins `Tool` and goes last in `input/toolKeys.ts TOOL_ORDER`, so
  its key is 7 and the toolbar shows it last with the lucide `Pencil` icon, name "Pen", tooltip
  "Pen (7)", `aria-keyshortcuts="7"`. R118's rules hold for 7. Crosshair cursor
  (`canvas/CanvasSurface.tsx CURSORS`). The toolbar stays one row at 375 px: tighten the spacing
  between buttons (seven tools measure about 361 px against 359 px available), never the 36 px
  buttons.
- **Pen stays Pen (R185).** `drawEnd` for a Pen draft adds the stroke and leaves the Tool Pen with
  an empty Selection (every other tool still switches to Select). 1 and Escape behave as for other
  draw tools; undo/redo unchanged.
- **Style panel (R186).** Under Pen with nothing selected, the panel shows the Current style's
  Stroke and Width groups only; a selection of only Pen strokes shows Stroke and Width (add `pen:
  ['stroke', 'strokeWidth']` to `model/restyle.ts STYLE_KEYS`, which also gives R194's restyle).
  One Current style for every tool.
- **Sampling (R187).** The Draft holds the stroke's points. `CanvasSurface` passes each move's
  coalesced positions (`getCoalescedEvents` where present) in order; a point under 1 / zoom drawing
  px from the last kept one is dropped; at `MAX_PEN_POINTS` = 5,000 the stroke stops growing.
  Shift does nothing. Pan/zoom mid-stroke carries it on (R78); cancel or lost capture discards it.
- **Release (R188).** Ramer–Douglas–Peucker at 0.5 / zoom drawing px, round to 0.1, merge
  consecutive equal points; one new `pen` shape in the Current style's stroke and width, one undo
  step, one autosave. No minimum: a click makes a one-point dot. Put sampling, simplifying and
  rounding in a new pure `model/pen.ts`.
- **Painting (R189).** `canvas/paint.ts` paints a stroke smoothed (quadratic through midpoints,
  two points a segment, one point a filled circle of diameter = width), round caps and joins,
  fixed width, through `strokeInk`/`withHalo` so R137's painted ink and R8's halo apply. The draft
  preview paints the same way. `model/bounds.ts shapeBounds` gives a stroke its points' box, so
  `paintedBounds` (grown by half the width), the fit (R83) and thumbnails (R49) include it.
- **Stored (R190).** `model/shape.ts` gains `PenShape { id, type: 'pen', points: number[], stroke,
  strokeWidth }`. `document/drawingDocument.ts` writes those fields in that order (no font, no
  label); reads a stroke as valid only with a non-empty id, an even-length (≥ 2) array of finite
  numbers, a colour stroke and a positive finite width, else the document is unreadable; any other
  key on a stroke is ignored, not validated (exempt it from the font-size/label/font checks), and
  not written. Points read as stored. Version stays 3.
- **Everything else that narrows on `type`** must compile and stay safe for a `pen` shape: until
  I-KP5R3-42, a stroke under Select may be inert (not hit, no handles), but nothing may crash or
  treat it as a box or line. Not a bind target (`model/bind.ts isTarget` already excludes it).

## Acceptance Criteria

- [ ] Pen shows last in the toolbar with "7", tooltip "Pen (7)", name "Pen",
      `aria-keyshortcuts="7"`; the toolbar is one row at 375 px.
- [ ] 7 chooses Pen with the canvas focused; typed in a text field; ignored with Ctrl/⌘/Alt and
      mid-gesture; 8, 9, 0 do nothing.
- [ ] A drag under Pen adds one `pen` shape in the Current style; the Tool stays Pen, nothing is
      selected; three strokes are three shapes and three undo steps.
- [ ] Under Pen the panel shows only Stroke and Width, thin pressed on a fresh mount; thick then a
      stroke stores `strokeWidth: 4`; choosing Line keeps thick.
- [ ] Points under 1 screen px from the last kept point are dropped (0.5 drawing px at 200%); all
      coalesced positions are taken; 6,000 moves give a stroke capped at 5,000 points, kept.
- [ ] A straight 100-point drag simplifies to its two ends; stored coordinates have at most one
      decimal; a click with no movement stores a one-point dot.
- [ ] The stroke paints smoothed with round caps/joins; a dot paints a circle the width across;
      ink on the dark paper paints `#EADFCF` on its halo; the preview paints the same.
- [ ] The read-only viewer, the fit and the thumbnail include strokes.
- [ ] A stroke serializes as `{"id","type":"pen","points":[...],"stroke","strokeWidth"}`; a
      drawing without strokes serializes to the same string as before.
- [ ] Odd-length, empty or non-numeric `points`, a bad colour or a non-positive width makes the
      document unreadable; `fill`, `label` or `font` on a stroke is dropped on read.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Pen: R184–R190, and R186's panel side of R194 (amends R2, R117–R119, the
finished-draw switch to Select, and R4's shape types).

## Files Expected

- `client/src/drawing/model/shape.ts`, `shape.test.ts`
- `client/src/drawing/model/pen.ts`, `pen.test.ts` (new)
- `client/src/drawing/model/bounds.ts`, `bounds.test.ts`
- `client/src/drawing/model/paintedBounds.ts`, `paintedBounds.test.ts`
- `client/src/drawing/model/restyle.ts`, `restyle.test.ts`
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/input/toolKeys.ts`, `toolKeys.test.ts`
- `client/src/drawing/ui/Toolbar.tsx`, `Toolbar.test.tsx`
- `client/src/drawing/ui/StylePanel.tsx`, `StylePanel.test.tsx` (if the Pen filter lives there)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`
- `client/src/drawing/canvas/CanvasSurface.tsx`, `CanvasSurface.test.tsx`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/document/drawingDocument.ts`, `drawingDocument.test.ts`
- `client/src/drawing/thumbnail.test.ts`
- Any other `model/` module that narrows on `type` (`hitTest`, `move`, `resize`, `selection`,
  `marquee`, `paste`, `label`) only as far as compiling and staying safe needs

## TDD Approach

- RED: `editorState.test.ts`: under Pen, `drawStart` at (0,0), `drawMove` to (10,0) and (20,0),
  `drawEnd` at (30,0): `shapes` gains one `pen` shape with `points` [0,0,30,0], the Current
  style's stroke and width; `tool` is still `pen` and `selectedIds` is empty.
- GREEN: a Pen draft holding points, `finishDraft` simplifying and rounding through `model/pen.ts`,
  and `drawEnd` keeping the Tool for `pen`.
