---
id: I-KP5R3-25
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 25: warmer paper and a softer, even ember glow"
---
Implements FS-KP5R3 §Change: Warm paper, softer glow

## What to Build

The owner's override: the glow stays, softer and even. Not flat paper.

- **Paper (R111).** `--drawing-paper` `#F5EEE1` light, `#26201B` dark in
  `client/src/app/globals.css`; grid, accent, halo and inks unchanged.
- **Glow (R113, R114).** `--drawing-glow` `#EC9B5F14` light, `#E07A5F1A` dark. `paintPaper`
  replaces the radial gradient with one vertical linear gradient: the token's alpha at the
  bottom edge, 70% of it at the top edge, the token's colour throughout; no radial centre.
- **Fixed to the view (R115).** Paper and glow paint in screen space under everything. If
  I-KP5R3-16 has landed, keep its split (grid through the view); if not, nothing else changes.
- **Fallbacks, thumbnails, guideline (R116).** `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` equal the
  new tokens; thumbnails paint the new light paper and glow. In `client/docs/design-guideline.md`
  "Drawing paper and ink": new paper and glow values, the glow row "Ember glow (even, a little
  warmer toward the bottom)", accent contrast 3.5:1 light and 5.6:1 dark.
- **Contrast (R112).** A test pins the R112 ratios and that every ink keeps its halo class.

## Acceptance Criteria

- [ ] The light and dark `--drawing-paper` and `--drawing-glow` tokens have the new values; the
      other `--drawing-*` tokens are unchanged.
- [ ] `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` equal the tokens (the existing equality test).
- [ ] `paintPaper` creates one vertical linear gradient (bottom = token alpha, top = 70% of it)
      and no radial gradient; mid-height alpha is between the two; columns are equal.
- [ ] On dark paper the ink still gets the halo and rust and the lighter inks don't; the accent
      is at least 3:1 on both papers.
- [ ] A new thumbnail's background is `#F5EEE1` under the glow in either theme.
- [ ] The design guideline shows the new values, the glow's description and the contrasts.
- [ ] A theme switch repaints with the new look.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Warm paper, softer glow: R111–R116.

## Files Expected

- `client/src/app/globals.css`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/canvas/fireLook.ts`, `fireLook.test.ts`
- `client/src/drawing/canvas/ink.test.ts`
- `client/src/drawing/thumbnail.test.ts`
- `client/src/drawing/test/browserTokens.ts` (it pins the browser-reported paper and glow, so it
  changes with them)
- `client/src/drawing/test/fakeCanvasContext.ts` (records a linear gradient, if it doesn't yet)
- `client/docs/design-guideline.md`

## TDD Approach

- RED: `paintPaper` on a fake context records `createLinearGradient(0, height, 0, 0)` with stops
  at the token and at 70% of its alpha, and no `createRadialGradient`.
- GREEN: the new gradient in `paintPaper`, then the tokens.
