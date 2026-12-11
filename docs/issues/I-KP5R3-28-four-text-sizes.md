---
id: I-KP5R3-28
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 28: four text sizes S 12, M 16, L 24, XL 36, Medium by default"
---
Implements FS-KP5R3 §Change: Four text sizes

## What to Build

- **Four sizes (R123).** `TEXT_SIZES = { S: 12, M: 16, L: 24, XL: 36 }` in `model/text.ts`;
  `STYLE_PALETTE.fontSizes` follows from it. In `ui/StylePanel.tsx`, `SIZE_WORDS` gains `XL:
  'Extra large'`; the buttons read S, M, L, XL, named "Font size …". Caption unchanged; the
  panel still fits 375 px.
- **Medium default (R124).** `DEFAULT_STYLE.fontSize` stays `TEXT_SIZES.M`, now 16; fix comments
  in `model/style.ts` that say S/M/L.
- **Stored px kept (R125).** No document or migration change; the panel presses by px equality,
  as today.
- **Label floor (R126).** `MIN_LABEL_SIZE` stays 12; add a test that a Small Label too long for
  its box wraps at 12 and ends with the ellipsis.
- Move tests that assumed the 24px default (or 16 = S) to the new values.

## Acceptance Criteria

- [ ] The size group shows S, M, L, XL with tooltips Small, Medium, Large, Extra large; M pressed
      on a fresh mount.
- [ ] New text, a new rectangle's Label and a new line's Label are 16px on a fresh mount.
- [ ] XL on a selected text makes it 36px and re-measures its box in one undo step.
- [ ] A stored 24px text paints at 24px and reads L; 16px reads M; 20px presses none; re-saving
      changes no `fontSize`.
- [ ] A Small Label too long for its box wraps at 12px with the ellipsis, never below 12px.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Four text sizes: R123–R126.

## Files Expected

- `client/src/drawing/model/text.ts`, `text.test.ts`
- `client/src/drawing/model/style.ts` (comments), `style.test.ts`
- `client/src/drawing/model/label.test.ts`
- `client/src/drawing/ui/StylePanel.tsx`, `StylePanel.test.tsx`
- Tests elsewhere under `client/src/drawing/` that hard-code the old 24px default (e.g.
  `editor/editorState.test.ts`, `ui/TextEditor.test.tsx`, `DrawingEditor.test.tsx`), only where
  they break

## TDD Approach

- RED: `STYLE_PALETTE.fontSizes` equals `[S 12, M 16, L 24, XL 36]`; the panel has a "Font size
  XL" button titled "Extra large".
- GREEN: the new `TEXT_SIZES` and `SIZE_WORDS`.
