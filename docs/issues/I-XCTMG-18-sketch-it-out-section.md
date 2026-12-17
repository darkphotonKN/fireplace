---
id: I-XCTMG-18
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-17]
labels: [feature]
title: "FS-XCTMG slice 18: S4 \"Sketch it out.\" with the Drawing board and Plan drawings tiles"
---
Implements FS-XCTMG §Requirements (R60–R68, R74–R76, R78), §Design decisions D28–D30, D34, §Acceptance Criteria (Amendment 4, 2026-12-17)

## What to Build

A fourth feature section after "When the day's done." and before the close, showing the Drawing
board and a drawing clipped into a plan. Both mocks tell one story with the rest of the page (the
persona's Learn microservices) and keep every rule the other tiles keep.

**Section (R60, R61, R63).** In `BentoGrid.tsx`, one more `FeatureSection`: heading "Sketch it
out.", subhead "A board for thinking on paper. Clip what you draw into a plan, right beside its
steps.", grid string identical to S1's (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`). Tiles, in DOM
order:
1. **Drawing board**, `span="lg"`, `captionAt="bottom"`, caption "Draw boxes and arrows to work an
   idea out.";
2. **Plan drawings**, no span, `captionAt="top"`, caption "Clip a drawing into a plan, right next
   to its steps."

Rows: `lg` Drawing board (2) · Plan drawings; `md` side by side; below `md` one column. No empty
cell, no `grid-flow-dense`, no `order-*`. Focus order: …, Review, Notes, Drawing board, Plan
drawings, close CTAs. Update the doc comment's layout table.

**Diagram content (R67).** Extend `SERVICE_MAP` in `content.ts` (slice 17 added its title,
neighbour and `PLAN_DRAWINGS`): start boxes "API gateway", "Plan service", "Postgres" in order;
the note "3 retries, then the DLQ"; the arriving box "Message queue" with its arrow from "Plan
service". Guards throw at import on: a label empty or over 16 characters; the note over 28; a
duplicate label; the arriving arrow leaving from a box not among the start boxes.

**Shared diagram.** One landing-local inline-`svg` diagram component (e.g.
`mocks/ServiceDiagram.tsx`) drawn from `SERVICE_MAP`, scaling by `viewBox`, with a phase or flag
for whether the arriving arrow and box show: used large on the board and small as the thumbnail.
Ink `var(--drawing-ink-painted)`, the note in `var(--font-caveat)` (Plain fallback) and
`var(--drawing-ink-coral)`. Tokens via `var()`, never `hsl()`, no raw hex.

**DRAWING BOARD mock (R64, R65).** `h-full` warm paper `var(--drawing-paper)` with a static
radial-gradient dot grid in `var(--drawing-grid)`, rounded; a minimum height (about 16:10 of its
width) below `md`. Near the top, centred, the floating toolbar: `rounded-tile`, hairline border,
`bg-card/95`, `shadow-tile`; inline glyphs after lucide's `MousePointer2`, `Square`, `Circle`,
`Minus`, `MoveRight`, `Type`, `Pencil`, a divider, `Undo2`, `Redo2`; Arrow pressed (`bg-primary/15`,
static); about 14px glyphs so all nine fit at 320px. No style panel, zoom or chips. Reveal: the
arrow from "Plan service" to "Message queue" arrives, then the box; opacity with at most a small
scale or shift, never a stroke-length animation. Both are laid out from the start, invisible.

**PLAN DRAWINGS mock (R66).** The Microservices card through slice 17's shared card (R69): head,
6/8 bar, hairline, its first three steps and a quiet "N more" line. Straight under it the drawing
tile after `DrawingTile`: `rounded-tile bg-foreground/[0.04] p-2`, a `Paperclip` glyph in
`text-primary` on its top edge, a 16:10 thumbnail on `var(--drawing-paper)` holding the diagram's
**end state**, a pen glyph and "Service map" at `text-sm font-semibold`, then "Edited just now"
and "Clipped from your board" (`text-xs text-muted-foreground`), a static tilt under a degree.
Start state: an **open slot**, a dashed outline the drawing tile's size, in its place. Reveal: the
tile drops in from a little above (translate down to rest, opacity in) and the outline fades out.

**The drop part (R68).** Give `RevealIn` a direction (from above as well as from below) or add a
`RevealDrop` in `reveal.tsx`, keyframes in `bento.module.css`; transform and opacity only, delay
within `REVEAL_MS` − `--reveal-ms` (500ms). No mock adds its own trigger, timer or media query.

**Bands and size (R74–R76).** In S4's row the board's paper fills the height set by Plan drawings
(or the other way round): no large empty band at 768 or 1280. No box changes between start and
end; at 320px the toolbar fits, the drawing title wraps, nothing clips.

Files expected to touch:
- `client/src/components/landing/bento/BentoGrid.tsx`, `BentoGrid.test.tsx`
- `client/src/components/landing/LandingTour.test.tsx`
- `client/src/components/landing/bento/reveal.tsx`, `bento.module.css` (the drop)
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/ServiceDiagram.tsx` (new)
- `client/src/components/landing/mocks/DrawingBoardTileMock.tsx`, `DrawingBoardTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/PlanDrawingsTileMock.tsx`, `PlanDrawingsTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- possibly `bento/BentoTile.test.tsx` if the drop part is tested at the shell

## Acceptance Criteria

- [ ] Logged out, `/` renders chrome, hero, S1, S2, S3, S4, close; S4's `h2` "Sketch it out." and
      subhead match R61 in the shared `FeatureSection` treatment.
- [ ] S4 holds Drawing board (`lg`, `bottom`) then Plan drawings (no span, `top`); no orphan cell
      at `md` (2 columns) or `lg` (3); the captions match R62 verbatim; the R35 caption rule passes
      over all eleven.
- [ ] Tab order runs badge, hero CTAs, the nine earlier tiles, Drawing board, Plan drawings, close
      CTAs.
- [ ] DRAWING BOARD: start shows the toolbar's nine glyphs and divider with Arrow pressed, the three
      boxes, two arrows and the note from `content.ts`; "Message queue" and its arrow show only in
      the end phase.
- [ ] PLAN DRAWINGS: start shows the Microservices card and the open slot, no drawing tile; end
      shows the drawing tile with the clip, the end-state diagram thumbnail, "Service map",
      "Edited just now" and "Clipped from your board".
- [ ] `content.ts` guards throw on each bad input R67 names.
- [ ] Every new part's delay is within `REVEAL_MS` − `--reveal-ms`; transform and opacity only;
      reduced motion shows both end states statically; no tile's box changes between start and
      end.
- [ ] Paper, dots and ink come from `--drawing-*` via `var()`; no raw hex, no `hsl(` around them;
      readable in light and dark.
- [ ] `expectMockContract` and the no-fetch check pass for all eleven mocks; neither new mock
      imports from `@/components` or `@/drawing`.
- [ ] No large empty band in S4 at 768 or 1280; nothing clips at 320px.
- [ ] Nothing outside `client/src/components/landing/**` and landing tests changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

- I-XCTMG-17 (the shared milestone card R69, `SERVICE_MAP` / `PLAN_DRAWINGS` in `content.ts`, and
  the edits to `BentoGrid`, `content.ts` and `tileMocks.test.tsx` this slice builds on).

## Spec Reference

FS-XCTMG §Requirements R60, R61, R62, R63, R64, R65, R66, R67, R68, R74–R76 (for S4), R78;
§Design decisions D28, D29, D30, D34 and the fourth amendment's derived notes ("Clipped from your
board" on a tile, the open slot, the thumbnail shows the board's end state, the note picks up
NOTES, pressed tool); §Edge States "S4 at `lg`", "S4 at `md`", "S4 below `md`", "Board toolbar at
320px", "Hand face not loaded yet", "Board in dark theme", "PLAN DRAWINGS, pointer leaves
mid-drop", "PLAN DRAWINGS with JS off", "S4 under reduced motion", "Screen reader moving by
heading (fourth amendment)". User stories 77–82, 88, 90, 91.

## TDD Approach

- RED: `BentoGrid.test.tsx` expects a fourth section "Sketch it out." with Drawing board and Plan
  drawings (fails: three sections).
- GREEN: add the `FeatureSection` with the two tiles and their mocks.
- Then: `content.ts` diagram and guards; `ServiceDiagram`; the board mock's start/end text; the
  drop part; the Plan drawings mock's start/end text; `LandingTour` order and tab order; the
  shared contract over eleven.
