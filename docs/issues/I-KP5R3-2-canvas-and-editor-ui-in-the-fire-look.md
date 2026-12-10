---
id: I-KP5R3-2
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-1]
labels: [feature]
title: "FS-KP5R3 slice 2: the canvas, toolbar, style panel and label/text editors in the fire look, composed into one DrawingEditor"
---
Implements FS-KP5R3 §Requirements (R1–R3, R6–R8)

## What to Build

A working editor component with no server. `DrawingEditor` takes an initial document and
reports every change through one callback. The board (slice 5) and the plan drawing page
(slice 12) host it. It has no route of its own. It is tested through its interface.

- **`canvas/`** from sketch: `CanvasSurface`, `canvasSize`, `canvasTextMeasurer`, `ink`, `paint`,
  `windowExtent`, with their tests. `paint.ts` drops `theme/cosmicThemes` (R7): the paper colour,
  dot grid, glow and ink come from Fireplace tokens, read once per theme change.
- **`ui/`** from sketch: `Toolbar`, `StylePanel`, `LabelEditor`, `TextEditor`, with their tests.
  Restyle them with the client's existing primitives and tokens, not sketch's CSS. Not
  `SaveStatus`, `useLeaveGuard` or `loadTexts`: the hosting pages own saving (R6).
- **`DrawingEditor.tsx`**: canvas + toolbar + style panel + editors, wired to `editor/` and
  `input/` (slice 1). Props: `initial: Drawing`, `onChange(next: Drawing)`, `readOnly?: boolean`.
  No knowledge of boards, plans or versions (R6).
- **Fire tokens (R7, R8):** in `client/src/app/globals.css`, light and dark: `--drawing-paper`,
  `--drawing-grid` (ember dots), `--drawing-glow`, and the ink palette `#E07A5F`, `#F2A98A`,
  `#B9583F`, `#EC9B5F` plus an ink tone per theme, offered by `StylePanel` as the palette. Stored
  colours are the palette values, so a drawing reads the same in either theme. `ink.ts`'s halo
  maps to the dark paper. Document the tokens in `client/docs/design-guideline.md` beside "Note
  paper".

## Acceptance Criteria

- [ ] The ported canvas and ui tests pass. A `DrawingEditor` test draws a rectangle, labels it,
      restyles it, undoes, and sees `onChange` called with the expected shapes.
- [ ] Shortcuts don't fire while the label or text editor, or any outer input, has focus (R3).
- [ ] No `cosmicThemes` import. The canvas reads the fire tokens, and switching the theme repaints.
- [ ] The tokens are documented in `client/docs/design-guideline.md`.
- [ ] At 375px wide the toolbar and style panel fit without horizontal scroll.
- [ ] `npm test`, `npm run lint`, `npm run build` pass. No new runtime dependency.

## Blocked By

- I-KP5R3-1 (model, editor, input modules)

## Expected files

- `client/src/drawing/canvas/*` (new, with tests)
- `client/src/drawing/ui/{Toolbar,StylePanel,LabelEditor,TextEditor}.tsx` + tests (new)
- `client/src/drawing/DrawingEditor.tsx` + test (new)
- `client/src/app/globals.css`
- `client/docs/design-guideline.md`

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R1–R3, R6–R8; §User Stories 4–9; §Acceptance Criteria "Editor and look".

## TDD Approach

- RED: a `DrawingEditor` test that picks the rectangle tool, drags, and expects `onChange` with one
  rectangle.
- GREEN: port canvas and ui, compose them, and swap the theme lookups for tokens.
