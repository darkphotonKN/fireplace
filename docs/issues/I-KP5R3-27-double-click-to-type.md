---
id: I-KP5R3-27
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 27: double-click empty space under Select opens new text there"
---
Implements FS-KP5R3 §Change: Double-click to type

## What to Build

- **Empty space opens new text (R120).** In `editorReducer`'s `doubleClickAt`, where today no
  handle and no topmost hit returns `state` unchanged, open a new-text edit instead: `{ id:
  null, at: action.point, text: '', ...newTextStyle(state.currentStyle) }`, the same edit a
  Text-tool press makes (`textPress`), with the Selection cleared. Keep the existing guards
  (Select only, no open edit, no gesture).
- **Hits unchanged (R121).** A handle, a text, a box or line stroke and a label box still go to
  `openEditorOn` as today. Other tools are untouched (`CanvasSurface.onDoubleClick` already only
  dispatches under Select); update its comment, which says the dblclick only opens a text or a
  Label.
- **An ordinary edit (R122).** The tool stays Select; `commitText` already finishes to Select
  with the new text selected, blank makes nothing, and one non-blank commit is one step. No new
  action type is needed unless a test shows otherwise.

## Acceptance Criteria

- [ ] Under Select, a double-click on empty canvas opens the text editor with its top-left at
      the point, in the Current stroke, size and font; with a rectangle selected it also clears
      the Selection.
- [ ] Typing and clicking away adds one text there, selected, tool Select, one undo step;
      finishing blank adds nothing (no step, no save).
- [ ] A double-click on a text, a box stroke, a box's label area, a line, a line's Label or a
      selected box's handle still edits that shape; none opens new text.
- [ ] Other tools: a double-click on empty canvas opens nothing new.
- [ ] At 200% after a pan, the new text's top-left is the drawing point under the double-click.
- [ ] With Space held, a double-click pans and opens nothing.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Double-click to type: R120–R122.

## Files Expected

- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/canvas/CanvasSurface.tsx` (comment only)
- `client/src/drawing/DrawingEditor.test.tsx` (overlay at the point; use the centred fixture
  coordinates the fitted open needs, R83)

## TDD Approach

- RED: from `initialEditorState([rect])` with the rect selected, `doubleClickAt` at an empty
  point gives `editing: { id: null, at: point, text: '' … }` and an empty Selection.
- GREEN: the empty-space branch in `doubleClickAt`.
