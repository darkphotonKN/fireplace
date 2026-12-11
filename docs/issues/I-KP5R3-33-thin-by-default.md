---
id: I-KP5R3-33
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 33: new shapes start thin (1px)"
---
Implements FS-KP5R3 §Change: Thin by default

## What to Build

- **Thin default (R144).** `model/style.ts` `DEFAULT_STYLE.strokeWidth` becomes 1 (the thin
  choice of `STYLE_PALETTE.widths`), so `DEFAULT_CURRENT_STYLE` and a fresh editor start thin and
  the Width group presses thin. Update the doc comment ("the ink, 2px, …").
- **Stored widths untouched (R145).** No document or reader change.
- **Nothing retuned (R146).** `LINE_HIT_TOLERANCE`, `ARROWHEAD_LENGTH` and corner radii stay;
  tests confirm a 1px line is still hit within 6 screen px and its heads are 10px.
- Move tests that assumed a 2px default to 1px. Where a test needs a stored 2px shape, give it
  2px explicitly rather than through `DEFAULT_STYLE`.

## Acceptance Criteria

- [ ] `DEFAULT_STYLE.strokeWidth` is 1; a fresh mount's Current style is 1px and thin is pressed.
- [ ] New rectangles, ellipses, lines and arrows store `strokeWidth: 1`; picking medium then
      drawing stores 2; a remount starts thin.
- [ ] A stored drawing with 2px and 4px shapes paints as stored, presses medium and thick, and
      re-saves byte-identical.
- [ ] A new 1px line is hit within 6 screen px; a new 1px arrow's heads are 10px.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None. It shares `ui/StylePanel.test.tsx` with I-KP5R3-32 (overlapping file, no dependency).

## Spec Reference

FS-KP5R3 §Change: Thin by default: R144–R146.

## Files Expected

- `client/src/drawing/model/style.ts`, `style.test.ts`
- `client/src/drawing/editor/editorState.test.ts`
- `client/src/drawing/ui/StylePanel.test.tsx`
- Tests that build shapes from `DEFAULT_STYLE` and assert 2px (e.g. `DrawingEditor.test.tsx`,
  `thumbnail.test.ts`, `document/drawingDocument.test.ts`, `input/useClipboardKeys*.test.ts`),
  only where they break

## TDD Approach

- RED: `DEFAULT_STYLE.strokeWidth === 1`; a fresh editor state's `currentStyle.strokeWidth` is 1;
  the panel with the default Current style presses "Stroke width thin".
- GREEN: the one constant, then the moved tests.
