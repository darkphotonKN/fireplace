---
id: I-KP5R3-36
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-35]
labels: [feature]
title: "FS-KP5R3 slice 36: six papers per theme, remembered per account, picked beside the zoom control"
---
Implements FS-KP5R3 §Change: Paper colours

## What to Build

- **The paper list (R155, R156).** A new `canvas/papers.ts`: per theme, six papers in order with
  name, stable lowercase id and value. Light: Warm, White `#FFFFFF`, Snow `#F7F8FA`, Ivory
  `#F7F3EA`, Mist `#EEEFF0`, Stone `#E3E3E1`. Dark: Warm, Black `#000000`, Midnight `#121A2B`,
  Plum `#1D1626`, Slate `#22262C`, Umber `#2B211A`. Warm is the theme look's own paper (the
  `--drawing-paper` token, so it falls back per theme); the rest are fixed opaque hex. A pure
  helper gives the chosen look: the theme's look with its paper replaced and, on any paper but
  Warm, no glow (R158). Accent, grid, halo and painted ink stay the theme's.
- **Flat papers (R157).** `canvas/paint.ts paintGround` paints a look with no glow flat: the paper
  fill, no gradient created. The dot grid paints as today on every paper.
- **The remembered choice (R159, R160).** A small hook beside `ui/useFinishHint.ts` (e.g.
  `ui/usePaper.ts`): reads and writes `localStorage` key `drawingPaper:<theme>:<user id>`, or
  `drawingPaper:<theme>` with no user, value the paper's id. Missing, unknown, other-theme id, or
  a throwing read means Warm; a throwing write keeps the pick for the open editor only. It follows
  the shown theme (the same `.dark` class `useFireLook` watches), so a theme switch shows that
  theme's record. Picking writes at once (Warm writes `warm`). No `storage` listener.
- **The chosen look everywhere the look goes (R158).** `DrawingEditor.tsx` computes the chosen
  look once and hands it to the canvas paint (paper, glow, grid, handles filled with the paper),
  the text and Label editors (`backdrop`) and the style panel. The selection and Marquee keep the
  theme's accent. A pick is not an editor-state change: no undo step, no `onChange`.
- **The picker (R161).** A new `ui/PaperPicker.tsx`: a "Paper" button (`aria-label` and `title`
  "Paper", `TOOLBAR_BUTTON`, a lucide palette icon, `aria-haspopup`, `aria-expanded`) in its own
  tile, in the zoom control's tile style, directly below the zoom control at the top-right
  (`DrawingEditor.tsx` stacks the two, right-aligned). It opens a popover with the shown theme's
  six papers as a 3-column grid of round bordered swatches painted their colour, each named by
  `aria-label` and `title`, the current one `aria-pressed="true"` with an accent ring. A pick
  applies, remembers and closes; Escape, a second press of Paper, or a press outside closes with no
  change. `onMouseDown` keeps focus (as `ZoomControl`'s `keepFocus`), so an open text or Label
  edit stays open (R86). A theme switch while open shows that theme's papers.
- **Read-only paper (R163).** `DrawingViewer` paints the chosen paper too, with no picker.
  `BoardPage.tsx` (the outer page's loading/failed paper) and `PlanDrawingPage.tsx` (its loading
  paper and the deleted drawing) hand `DrawingEditor` the signed-in user's id in read-only mode
  as well (`useAuth().user?.id`).
- **Unchanged (R162).** `thumbnail.ts` keeps `FALLBACK_LOOK` (light Warm); the clip note and the
  plan mini-map paint no drawing paper. Nothing reaches the drawing document.
- **The guideline (R164).** `client/docs/design-guideline.md`: a "Paper choices" table of the
  twelve papers with names, values and accent contrast (light 3.79/4.02/3.78/3.63/3.49/3.13; dark
  6.24/7.35/6.09/6.15/5.32/5.51), and a bullet: only Warm glows; a per-account browser
  preference per theme, never stored in a drawing; thumbnails always light Warm.

## Acceptance Criteria

- [ ] The paper list holds the twelve papers in order with names and ids; a test holds every
      paper's accent contrast at 3:1 or more and every palette ink's painted colour at 3:1 or more
      on every dark paper.
- [ ] Picking Snow in light paints `#F7F8FA` flat (no gradient created) with the dot grid, writes
      `snow` under `drawingPaper:light:<id>`, and marks Snow `aria-pressed`.
- [ ] Picking Midnight in dark, then switching to light (no light record), paints Warm with its
      glow; switching back paints Midnight, without a reload.
- [ ] With no user, the keys are `drawingPaper:light` / `drawingPaper:dark`; another account starts
      on Warm.
- [ ] `slate` under the light key, `nonsense`, or a throwing read paints Warm; a throwing write
      still applies the pick in the open editor, and a remount opens on Warm.
- [ ] On Black a stored `#000000` stroke paints on the halo and the ink paints `#EADFCF` with no
      halo; rust on Slate has no halo; the text and Label overlays and an unfilled Label agree.
- [ ] Handles fill with the chosen paper; selection and Marquee keep the theme's accent.
- [ ] The Paper button sits below the zoom control, opens the popover of six named swatches;
      Escape, a second press and a press outside close it with no change; a pick closes it.
- [ ] With a text or Label edit open, opening Paper and picking leaves the edit open and focused.
- [ ] A pick adds no undo step, triggers no `onChange`/autosave; a re-save is byte-identical.
- [ ] The read-only paper under the board's and plan drawing's loading line, and a deleted plan
      drawing, paint the chosen paper with no picker.
- [ ] A new thumbnail made on Midnight or Stone paints `#FBF8F3` under the glow.
- [ ] The design guideline has the "Paper choices" table and bullet.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-KP5R3-35 (Warm's new values, the fallbacks and the guideline section this extends).

## Spec Reference

FS-KP5R3 §Change: Paper colours: R155–R161, R162 (where it applies), R163, R164 (the "Paper
choices" table and bullet).

## Files Expected

- `client/src/drawing/canvas/papers.ts`, `papers.test.ts` (new)
- `client/src/drawing/canvas/paint.ts`, `paint.test.ts`
- `client/src/drawing/canvas/fireLook.ts` (only if the glow becomes optional on `FireLook`)
- `client/src/drawing/canvas/ink.test.ts`
- `client/src/drawing/ui/usePaper.ts`, `usePaper.test.ts` (new)
- `client/src/drawing/ui/PaperPicker.tsx`, `PaperPicker.test.tsx` (new)
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`
- `client/src/drawing/BoardPage.tsx`, `BoardPage.test.tsx`
- `client/src/drawing/PlanDrawingPage.tsx`, `PlanDrawingPage.test.tsx`
- `client/src/drawing/thumbnail.test.ts`
- `client/docs/design-guideline.md`

## TDD Approach

- RED: `chosenLook(DARK_FALLBACK_LOOK, 'midnight')` has paper `#121a2b`, no glow, and the dark
  look's accent, grid, halo and painted ink; `paintGround` with it creates no gradient.
- GREEN: the paper list, the chosen-look helper, and `paintGround` skipping a missing glow; then
  the hook, the picker and the editor wiring, each test-first.
