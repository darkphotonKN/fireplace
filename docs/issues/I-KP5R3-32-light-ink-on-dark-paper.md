---
id: I-KP5R3-32
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 32: the ink paints warm off-white on the dark paper, with no halo"
---
Implements FS-KP5R3 §Change: Light ink on dark paper

## What to Build

- **A painted-ink token (R141).** `--drawing-ink-painted` in `globals.css`: `#2B211C` light,
  `#EADFCF` dark. `FireLook` gains it; `readFireLook` reads it (falling back per theme);
  `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` mirror it. `--drawing-ink` and `--drawing-halo`
  don't change.
- **One display seam (R137, R140).** A pure helper in `canvas/ink.ts` (e.g. `paintedColour(stored,
  look)`): a colour `sameColour` with the ink `#2B211C` becomes the look's painted ink, anything
  else is returned as stored. `inkHalo` and `labelInk` run on painted colours, so on the dark
  paper the ink (`#EADFCF`) gets no halo while the rule stays as it is for every other colour.
  The backdrop the painters and overlays receive needs the painted ink (extend `Backdrop`, or
  pass the `FireLook`).
- **Wherever the ink is painted (R139).** `canvas/paint.ts`: strokes, arrowheads, fills, text and
  Labels, on the canvas, preview and read-only view, with `labelInk` decided on the painted
  stroke and fill. `ui/TextEditor.tsx` and `ui/LabelEditor.tsx`: the overlay's `color` and
  `text-shadow` from the painted colour.
- **The panel's ink swatch (R142).** `ui/StylePanel.tsx` takes the look (from
  `DrawingEditor.tsx`) and paints the Stroke and Fill groups' ink swatch in the painted ink; its
  name and the stored pick stay `#2B211C`.
- **Never stored (R138).** No change to `model/`, `document/` or the clipboard; a re-save is
  byte-identical.
- **Thumbnails and the guideline (R143).** `thumbnail.ts` keeps `FALLBACK_LOOK`, so the ink stays
  dark in thumbnails. `client/docs/design-guideline.md`: add the painted-ink row and reword the
  ink-palette bullet. Update the stale "every ink paints in its stored colour" comments in
  `canvas/ink.ts`.

## Acceptance Criteria

- [ ] `--drawing-ink-painted` is `#2B211C` light and `#EADFCF` dark; the fallbacks equal the tokens.
- [ ] Dark theme: ink strokes, arrowheads, fills, text and unfilled Labels paint `#EADFCF` with no
      halo pass; lower-case `#2b211c` too. Light theme: `#2B211C`, as today.
- [ ] Dark theme: a Label on an ink fill takes black or white by contrast with `#EADFCF`; an ink
      Label on an ink fill takes black.
- [ ] Coral, peach, rust and amber keep their halo decision; a stored `#000000` stroke on the dark
      paper still gets the halo.
- [ ] The text and Label editors on ink show `#EADFCF` with no `text-shadow` in the dark theme.
- [ ] The Stroke and Fill ink swatches paint `#EADFCF` dark and `#2B211C` light, follow a theme
      switch, keep the names "Stroke ink" and "Fill ink", and a pick stores `#2B211C`.
- [ ] A drawing with ink shapes re-saves byte-identical; a new thumbnail made in the dark theme
      paints the ink `#2B211C`.
- [ ] The design guideline has the painted-ink row and the reworded bullet.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None. It shares `ui/TextEditor.tsx`, `ui/LabelEditor.tsx` and `ui/StylePanel.test.tsx` with
I-KP5R3-33 and I-KP5R3-34 (overlapping files, no dependency). Rebase whichever lands second.

## Spec Reference

FS-KP5R3 §Change: Light ink on dark paper: R137–R143 (amends R8 for the ink alone).

## Files Expected

- `client/src/app/globals.css`
- `client/src/drawing/canvas/fireLook.ts`, `fireLook.test.ts`
- `client/src/drawing/canvas/ink.ts`, `ink.test.ts`
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/ui/StylePanel.tsx`, `StylePanel.test.tsx`
- `client/src/drawing/ui/TextEditor.tsx`, `TextEditor.test.tsx`
- `client/src/drawing/ui/LabelEditor.tsx`, `LabelEditor.test.tsx`
- `client/src/drawing/DrawingEditor.tsx` (the look to the panel)
- `client/src/drawing/thumbnail.test.ts`
- `client/docs/design-guideline.md`

## TDD Approach

- RED: `paintedColour('#2b211c', DARK_FALLBACK_LOOK)` is `#eadfcf` and `inkHalo` of it on the
  dark backdrop is `null`; `paintedColour('#E07A5F', DARK_FALLBACK_LOOK)` is unchanged;
  `readFireLook` reads `--drawing-ink-painted`.
- GREEN: the token and look field, the helper, then paint.ts, the overlays and the swatch.
