---
id: I-XCTMG-11
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-9]
labels: [feature]
title: "FS-XCTMG slice 11: the My day tile, a picked to-do dropping in beside FireIntelligence's list"
---
Implements FS-XCTMG §Requirements (R30, R31, R33, R34, R36–R39), §Known tensions 6

## What to Build

The seventh tile, two columns wide at `lg`: **My day** (FS-QVWTD), the user's own day beside
FireIntelligence's.

**Content (R34).** In `mocks/content.ts`: My day's two start entries and the one picked on reveal,
named by step and checked at import to be **open** steps of the plan (an `entryFor`-style guard
that throws otherwise). Proposed: start "DLQ setup", "Migration strategies"; picked "Indexes and
query plans". No reason, no minutes, no ticks on My day rows. The FireIntelligence side reads
`DAY_PLAN`. The name "FireIntelligence" is one constant here.

**Mock (R33, R37, Known tensions 6).** `MyDayTileMock`: two lists, each under its own heading. Left,
**FireIntelligence™** (the name from the constant with a small raised ™, as `FireIntelligence.tsx`
draws it, drawn in the mock since product components can't be imported) over the `DAY_PLAN`
entries, quieter, with day ticks as TODAY starts them. Right, a **My day** card styled after
`GROUP_CARD` in `DayPlanRows.tsx` and `MyDay.tsx`: the "My day" heading, a quiet "+ Add to-dos"
in `text-primary` (a non-interactive element), the two entries under a hairline. Side by side at
`lg`; stacked below `lg`, FireIntelligence's first (R38).

**Reveal (R33, R36).** "Indexes and query plans" drops in at the end of My day (`RevealIn`), into
space held for it at start. Every `delay` ≤ 500ms. Transform/opacity only.

**Tile (R30, R31).** In `BentoGrid.tsx`, after Focus mode (or after Calendar if I-XCTMG-10 hasn't
landed): label "My day", `span="lg"`, caption "Pick your own to-dos for the day, or let the AI pick
them." Add the mock to `tileMocks.test.tsx` and the tile to the grid's order test.

Files expected to touch:
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/MyDayTileMock.tsx` (new)
- `client/src/components/landing/mocks/MyDayTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`

Hotspots: `BentoGrid.tsx`, `BentoGrid.test.tsx`, `content.ts` and `tileMocks.test.tsx` are shared
with I-XCTMG-10, 12 and 13. Land one tile slice at a time.

## Acceptance Criteria

- [ ] The seventh tile is "My day", `lg` span, named "My day Try it" with its caption as
      description.
- [ ] FireIntelligence™'s list shows the `DAY_PLAN` steps; the My day card shows "DLQ setup" and
      "Migration strategies"; the end state adds "Indexes and query plans".
- [ ] A My day entry that isn't an open step of the plan throws at import (tested).
- [ ] The two lists sit side by side at `lg` and stack below it; the box never changes between
      start and end; nothing clips at 320px.
- [ ] End state reached on hover, `:focus-visible`, once on view with `(hover: none)`, and
      statically under reduced motion; only `transform`/`opacity` animate; no delay over 500ms.
- [ ] `expectMockContract` and the no-fetch check pass; no product component imported.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-XCTMG-9 (the caption prop and the layout plan).

## Spec Reference

FS-XCTMG §Requirements R30–R31 (slot, span), R33 (MY DAY row), R34 (My day content), R36–R39;
§Design decisions D13–D15, D17 and the derived note "Beside is a picture"; §Known tensions 6;
§Edge States "MY DAY on a one-column tile". User stories 41, 42, 46, 49, 50, 53.

## TDD Approach

- RED: the My day guard throws for a done or unknown step, and the content exports the two start
  entries and the picked one.
- GREEN: the guarded content in `content.ts`.
- Then: the mock renders both headings and the entries; the grid holds "My day Try it" with
  `lg:col-span-2`.
