---
id: I-KP5R3-26
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 26: keys 1–6 choose the tools, and each tool button shows its number"
---
Implements FS-KP5R3 §Change: Number keys for tools

## What to Build

- **Keys (R117).** A tool-key module and hook in `input/`, shaped like the others (a pure
  classifier plus a `useDocumentKeyDown` hook): `event.key` "1"–"6" (top row or numpad, any
  Shift state) chooses Select, Rectangle, Ellipse, Line, Arrow, Text, the toolbar's order, via
  the same `chooseTool` a click sends; a handled digit is `preventDefault`ed. Derive the order
  from one list shared with `Toolbar.tsx`'s `TOOLS`, so the two never drift.
- **Focus rule (R118).** Only while the editor has the keys (R3); a digit in a text input, the
  text editor or the Label editor is typed; Ctrl, ⌘ or Alt held → ignored and not prevented; a
  digit during any pointer gesture (`gestureInProgress`, which covers bend and pan once they
  exist) → ignored; key repeat is harmless.
- **Buttons (R119).** Each tool button shows its number small in its bottom-right corner, muted,
  `aria-hidden`; tooltip "Rectangle (2)"; accessible name stays "Rectangle";
  `aria-keyshortcuts="2"`. Undo and Redo get none. One row at 375 px.

## Acceptance Criteria

- [ ] With the canvas focused, 1–6 choose Select, Rectangle, Ellipse, Line, Arrow, Text; numpad
      digits too; each handled digit is prevented; 7, 8, 9, 0 do nothing and aren't prevented.
- [ ] With a toolbar or style-panel button focused, the digits work.
- [ ] In the text editor, the Label editor, a page title field or a dialog, the digit is typed and
      the tool is unchanged.
- [ ] Ctrl+2, ⌘+2, Alt+2 don't change the tool and aren't prevented.
- [ ] A digit mid-draw leaves the tool and the drawn shape unchanged.
- [ ] Rectangle's tooltip is "Rectangle (2)", its name "Rectangle", `aria-keyshortcuts="2"`, and
      its corner shows 2; Undo and Redo show no number; one row at 375 px.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Number keys for tools: R117–R119.

## Files Expected

- `client/src/drawing/input/toolKeys.ts` (new), `toolKeys.test.ts` (new)
- `client/src/drawing/input/useToolKeys.ts` (new)
- `client/src/drawing/ui/Toolbar.tsx`, `Toolbar.test.tsx`
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: `classifyToolKey({ key: '2', ctrlKey: false, … targetKind: 'other', gestureInProgress:
  false })` is `{ tool: 'rectangle' }`; with `metaKey: true` it is `ignore`.
- GREEN: the classifier, then the hook.
