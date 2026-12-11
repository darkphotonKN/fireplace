---
id: I-KP5R3-35
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 35: lighter default papers, nearer white and black, still warm"
---
Implements FS-KP5R3 §Change: Paper colours

## What to Build

- **New default papers (R153).** `--drawing-paper` in `globals.css` becomes `#FBF8F3` (light)
  and `#1B1714` (dark). Glow, grid, accent, halo, ink and painted-ink tokens don't change.
  `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` in `canvas/fireLook.ts` follow (lowercase hex, as
  `readFireLook` returns), so the test holding them equal to the tokens still passes.
- **Contrast holds (R154).** Pin the new figures in tests: accent 3.79:1 light, 6.24:1 dark;
  ink 14.8:1 and rust 4.38:1 on the light paper; painted ink 13.5:1 and every palette ink at 3:1 or
  more on the dark paper (no halo); a stored `#000000` still gets the halo on the dark paper.
- **Thumbnails (R162, R116's rule).** `thumbnail.ts` keeps `FALLBACK_LOOK`, so a new thumbnail
  paints `#FBF8F3` under the glow in either theme; no code change expected beyond test values.
- **The guideline (R164, values only).** In `client/docs/design-guideline.md` "Drawing paper and
  ink": the paper row `#FBF8F3` / `#1B1714`; accent figures 3.8:1 and 6.2:1; the light-paper
  bullet's figures coral 2.8:1, peach 1.8:1, amber 2.1:1, ink 14.8:1, rust 4.4:1. (The "Paper
  choices" table is I-KP5R3-36's.)
- Update any comment or test that names the old `#F5EEE1` / `#26201B`.

## Acceptance Criteria

- [ ] `globals.css` has `--drawing-paper: #FBF8F3` light and `#1B1714` dark; every other
      `--drawing-*` token is unchanged.
- [ ] `FALLBACK_LOOK.paper` is `#fbf8f3`, `DARK_FALLBACK_LOOK.paper` is `#1b1714`, and the
      token-equality test passes.
- [ ] Contrast tests hold R154's figures; on the dark paper the ink paints `#EADFCF` with no halo,
      rust has no halo, and `#000000` gets the halo.
- [ ] With no paper chosen, the light editor paints `#FBF8F3` under the glow and the dark editor
      `#1B1714` under the glow; switching the theme repaints, as today.
- [ ] A new thumbnail made in the dark theme paints `#FBF8F3` under the glow.
- [ ] The design guideline shows the new paper values and contrast figures.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None.

## Spec Reference

FS-KP5R3 §Change: Paper colours: R153, R154, R162 (thumbnails), R164 (values and figures). Amends
R111, R112 and R116's values.

## Files Expected

- `client/src/app/globals.css`
- `client/src/drawing/canvas/fireLook.ts`, `fireLook.test.ts`
- `client/src/drawing/canvas/ink.test.ts`
- `client/src/drawing/canvas/paint.test.ts` (if it names the old paper)
- `client/src/drawing/thumbnail.test.ts`
- `client/docs/design-guideline.md`

## TDD Approach

- RED: `fireLook.test.ts` expects `FALLBACK_LOOK.paper === '#fbf8f3'` and
  `DARK_FALLBACK_LOOK.paper === '#1b1714'`, and `contrastRatio('#D4573B', '#FBF8F3') >= 3`.
- GREEN: change the two tokens and the two fallbacks.
