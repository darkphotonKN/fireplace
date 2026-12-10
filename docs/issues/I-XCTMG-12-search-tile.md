---
id: I-XCTMG-12
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-9]
labels: [feature]
title: "FS-XCTMG slice 12: the Search tile, a query typing out and the match wash lighting up"
---
Implements FS-XCTMG §Requirements (R30, R31, R33, R34, R36–R39)

## What to Build

The eighth tile, two columns wide at `lg`: **Search** (FS-MKX8V, item search).

**Content (R34).** In `mocks/content.ts`: `SEARCH_QUERY = 'grpc'`, and the matching steps
**computed** from the plan's step labels (case-insensitive substring), never listed by hand. A
guard throws at import if the query matches nothing or matches a step outside Microservices.
Today it matches "gRPC connection load balancing" and "gRPC deadline propagation".

**Mock (R33, R37).** `SearchTileMock`: the Items header's search box drawn after
`ItemSearchBox.tsx` (search icon, "Search items" placeholder, `h-8` bordered box; no real
`input`), and under it the Microservices milestone card (title, 6/8 and its bar, its steps,
trimmed to fit as PLAN trims, the two matches visible).

**Reveal (R33, R36).** "grpc" types out in the box a character at a time, the placeholder gone with
the first; then the two matching rows light up with the match wash (`bg-primary/20`, row-level, a
`RevealGlow`-style layer behind the row). The card itself carries no wash. The characters arrive
by **opacity alone**, staggered; if no existing part does that, add one (for example
`RevealType`) to `reveal.tsx` and `bento.module.css`, transform/opacity only (R16). The whole
type-out plus the wash fits the budget: no `delay` over 500ms. Under reduced motion the full
query and the washes show statically.

**Tile (R30, R31).** In `BentoGrid.tsx`, after My day (or at its R30 slot among the tiles
present): label "Search", `span="lg"`, caption "Type a few letters and every matching step lights
up." Add the mock to `tileMocks.test.tsx` and the tile to the grid's order test.

Files expected to touch:
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/SearchTileMock.tsx` (new)
- `client/src/components/landing/mocks/SearchTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`
- `client/src/components/landing/bento/reveal.tsx` and `bento.module.css` (only if a type-out
  part is needed)

Hotspots: `BentoGrid.tsx`, `BentoGrid.test.tsx`, `content.ts` and `tileMocks.test.tsx` are shared
with I-XCTMG-10, 11 and 13; `reveal.tsx` and `bento.module.css` are the shell's, shared by every
tile. Land one tile slice at a time.

## Acceptance Criteria

- [ ] The eighth tile is "Search", `lg` span, named "Search Try it" with its caption as
      description.
- [ ] Start: an empty "Search items" box over the Microservices card at 6/8. End: "grpc" in the
      box and the wash on exactly the computed matches; the card has no wash of its own.
- [ ] The matches are computed from `content.ts`; the guard throws on no match or a match outside
      Microservices (tested).
- [ ] The type-out is opacity-only and staggered; no width, text change or bounce; no delay over
      500ms; a pointer leaving mid type-out returns to the empty box.
- [ ] End state reached on hover, `:focus-visible`, once on view with `(hover: none)`, and
      statically under reduced motion; the box never changes size.
- [ ] `expectMockContract` and the no-fetch check pass; no real `input`; no product component
      imported.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-XCTMG-9 (the caption prop and the layout plan).

## Spec Reference

FS-XCTMG §Requirements R30–R31, R33 (SEARCH row and the type-out rule), R34 (search content),
R36–R39; §Design decisions D13–D15, D17 and the derived note "Search shows one card"; §Edge
States "SEARCH under reduced motion", "SEARCH mid type-out, pointer leaves"; §Alternatives
rejected (narrowing on reveal). User stories 43, 46, 49, 50, 53.

## TDD Approach

- RED: the computed matches for "grpc" are the two gRPC steps, and a query matching a Database
  step makes the guard throw.
- GREEN: the computed matches and guard in `content.ts`.
- Then: the mock renders the box, the card and a wash layer on exactly the matched rows.
