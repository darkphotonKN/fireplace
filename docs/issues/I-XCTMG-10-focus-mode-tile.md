---
id: I-XCTMG-10
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-9]
labels: [feature]
title: "FS-XCTMG slice 10: the Focus mode tile, Up next with the next to-do sliding in"
---
Implements FS-XCTMG §Requirements (R30, R31, R33, R34, R36–R39)

## What to Build

The sixth tile: **Focus mode** (FS-BQ6GA), shown in its **Up next** focus style on the same
Tuesday the TODAY tile plans.

**Content (R34).** In `mocks/content.ts`, derive, never type, the focus queue from `DAY_PLAN`: its
unticked entries in plan order, and the counter "k of N" (N = entries in `DAY_PLAN`, k = ticked +
1). Today that gives "2 of 4" at start and "3 of 4" at end. Eyebrow "Now". The why is each entry's
`reason`. A test pins these derived values against `DAY_PLAN`.

**Mock (R33, R37).** `FocusTileMock`, styled after `FocusUpNext.tsx` and `FocusActions.tsx`: the
eyebrow "Now" (`text-primary`, small caps tracking) and "2 of 4" on one row; the milestone name
(Database) small and faded; the current to-do "Advanced SQL Queries Practice" large; its why in
italic; the three actions drawn as non-interactive pills ("Done for today", "Done for good", "Skip
for now →"); an "Up next" label over two numbered faded rows, "DLQ setup" and "Kafka review", on
hairlines. Scaled to the tile, same tokens. No imports from `@/components`.

**Reveal (R33, R36).** The current to-do ticks; it leaves and "DLQ setup" slides up into its place
with its milestone and why (`RevealSwap`); the counter cross-fades to "3 of 4"; the Up next list
ends holding "Kafka review" alone, with the second row's space kept. Every `delay` ≤ 500ms
(`REVEAL_MS` − `--reveal-ms`). Transform/opacity only.

**Tile (R30, R31).** In `BentoGrid.tsx`, after Calendar: label "Focus mode" (the glossary's full
name), no span, caption "Work one to-do at a time, with the next two lined up below." Add the mock
to `tileMocks.test.tsx` and the tile to the grid's order test.

Files expected to touch:
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/FocusTileMock.tsx` (new)
- `client/src/components/landing/mocks/FocusTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`

Hotspots: `BentoGrid.tsx`, `BentoGrid.test.tsx`, `content.ts` and `tileMocks.test.tsx` are shared
with I-XCTMG-11..13. Land one tile slice at a time, each tile in its R30 slot. Until all four
land, the `lg` and `md` grids show a transient gap in the last row; R31's full rows hold once
I-XCTMG-13 is in.

## Acceptance Criteria

- [ ] The sixth tile is "Focus mode", a sign-up link named "Focus mode Try it" with its caption as
      description.
- [ ] Start: "Now", "2 of 4", current "Advanced SQL Queries Practice" (Database, its reason), Up
      next "DLQ setup", "Kafka review". End: "3 of 4", current "DLQ setup", Up next "Kafka
      review".
- [ ] Queue and counter come from `DAY_PLAN`; changing a tick there changes them.
- [ ] End state reached on hover, `:focus-visible`, once on view with `(hover: none)`, and
      statically under reduced motion; only `transform`/`opacity` animate; no delay over 500ms.
- [ ] The tile's box doesn't change between start and end; nothing clips at 320px.
- [ ] `expectMockContract` and the no-fetch check pass; no product component imported.
- [ ] Database 1/5 and Microservices 6/8 still agree across tiles.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-XCTMG-9 (the caption prop every new tile passes, and the layout plan).

## Spec Reference

FS-XCTMG §Requirements R30–R31 (slot, label), R33 (FOCUS MODE row), R34 (focus queue), R36–R39
(reveal, fidelity, size, tests); §Design decisions D13–D15, D17 and the derived notes on "Focus
mode" and "current to-do"; §Edge States "FOCUS MODE and TODAY both revealed". User stories 39,
40, 46, 49, 50, 53.

## TDD Approach

- RED: the derived focus queue from `DAY_PLAN` is ["Advanced SQL Queries Practice", "DLQ setup",
  "Kafka review"] with counters "2 of 4" → "3 of 4".
- GREEN: the derivation in `content.ts`.
- Then: the mock renders start and end content; the grid holds "Focus mode Try it" sixth.
