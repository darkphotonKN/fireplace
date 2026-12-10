---
id: I-XCTMG-9
status: done
implements: FS-XCTMG
blocked_by: []
labels: [feature]
title: "FS-XCTMG slice 9: a caption under every tile's label, and the nine-tile layout plan"
---
Implements FS-XCTMG §Requirements (R30–R32, R35, R39), §Design decisions D16

## What to Build

Every tile says in one plain line what it does for you. This is the foundation the four new tile
slices (I-XCTMG-10..13) build on.

**Caption prop (R32).** `BentoTile` takes an optional `caption: string`. When given, it renders in
the footer **under the label row** (label left, "Try it →" right, unchanged), on its own line
across the full footer width: sentence case, `text-sm`, `text-muted-foreground`, or
`text-secondary-foreground/70` on the inverted tile. It wraps freely and is never clamped or
truncated. It is the link's **accessible description** (`aria-describedby`, via `useId`); the
accessible name stays label plus "Try it" (R23), so the caption must not leak into the name
(name the link from the label and "Try it" with `aria-labelledby`, or an equivalent that keeps
the name). Static: no reveal touches it, and the tile's box stays fixed between start and end.
Without `caption`, the footer renders exactly as it does today.

**Captions on the first five (R35).** In `BentoGrid.tsx`, beside each label (captions are product
copy, not the invented story, so they do not go in `content.ts`):

| Tile | Caption |
|---|---|
| Plan | Break a big goal into milestones, then tick off the steps. |
| Today | Ask for a day plan and get a short list of what to do. |
| Review | Close the day with a few lines on what got done and what slipped. |
| Milestones | See how far the whole plan has come, one bar per milestone. |
| Calendar | Put dates on steps and see the month ahead. |

The owner will `/unslop` these later; any rewrite inside R35's rule needs no FS change.

**Layout plan for nine (R31).** No class change is needed: the grid stays `grid-cols-1
md:grid-cols-2 lg:grid-cols-3` and the first five keep their spans. Update `BentoGrid`'s doc
comment to name R31's nine-tile rows and the spans the new tiles will take (My day `lg`, Search
`lg`, Focus mode and Notes none), so each tile slice only drops its tile into its R30 slot.

**Caption-rule test (R35, R39).** A test over every caption `BentoGrid` renders: one sentence, at
most 70 characters, ends in a full stop, no `—`, `–`, `!` or `?`, none of R35's banned words.
Written over "every tile in the grid", so the tile slices extend it by adding a tile, not by
editing the test.

Files expected to touch:
- `client/src/components/landing/bento/BentoTile.tsx`
- `client/src/components/landing/bento/BentoTile.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`

Hotspot: `BentoGrid.tsx` and `BentoGrid.test.tsx` are touched by every slice from 9 to 13.

## Acceptance Criteria

- [ ] With a caption, the tile link's accessible name is still "<Label> Try it" and its accessible
      description is the caption; without one, there is no description and the footer markup is
      unchanged.
- [ ] The caption sits on its own line under the label row; "Try it →" stays on the label row.
- [ ] On TODAY the caption uses `text-secondary-foreground/70`; elsewhere `text-muted-foreground`.
- [ ] All five current tiles carry R35's proposed captions, in server-rendered markup.
- [ ] The caption-rule test passes over every caption in the grid.
- [ ] No tile's box changes between start and end state; nothing clips at 320px.
- [ ] Token-only colour; nothing outside the landing directory changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

None.

## Spec Reference

FS-XCTMG §Requirements R30 (focus order, names), R31 (layout plan), R32 (captions), R35 (caption
rule and proposed captions), R39 (tests); §Design decisions D16; §Edge States "Caption on a 320px
phone", "Caption on the inverted tile", "Screen reader on a tile". User stories 37, 38, 48, 52.

## TDD Approach

- RED: `BentoTile` with `caption="…"` has accessible name "Plan Try it" and accessible description
  equal to the caption.
- GREEN: render the caption under the label row and wire `aria-describedby` / the name.
- Then: no-caption case unchanged; the grid's five captions; the caption-rule test.
