---
id: I-XCTMG-13
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-9]
labels: [feature]
title: "FS-XCTMG slice 13: the Notes tile, a note with its summary and a member's comment"
---
Implements FS-XCTMG §Requirements (R30, R31, R33, R34, R36–R39), §Acceptance Criteria (Amendment, 2026-12-11)

## What to Build

The ninth and last tile: **Notes** (FS-PGG2N long-form notes and summaries, FS-65B3N comments,
FS-12ZMF sharing shown through a member's comment). With it the grid reaches R31's full rows.

**Content (R34).** In `mocks/content.ts`: a note under Microservices (never counted, so 6/8
holds), with a body ≤ 140 characters, a summary shorter than the body and ≤ 60 characters, and one
comment from a plan member, within `REVIEW_BUBBLE_MAX_CHARS`. Guards throw at import past those
limits. The member is an invented **first name only**, never a full name, never the persona.
Proposed: body "Retry three times, then park the message on the DLQ. Alert on queue depth, not on
every failure."; summary "Three retries, then the DLQ. Alert on depth."; member "Sam": "We set the
retry cap per queue. Worth doing here too."; time "just now".

**Mock (R33, R37).** `NotesTileMock`, styled after `NotePage.tsx`, `NoteSummaryBlock.tsx` and
`NoteComments.tsx`: the body on note paper (`bg-note-paper`, `text-note` or a scaled-down
equivalent, `text-foreground/88`); the "On the card" label over the summary; the "Comments" label
with one comment's space held.

**Reveal (R33, R36).** Sam's comment slides in under "Comments" (`RevealIn`): the initial "S" in a
`bg-primary/20` circle, "Sam · just now" as its meta (name `font-medium`), then the text. Every
`delay` ≤ 500ms. Transform/opacity only.

**Tile (R30, R31).** In `BentoGrid.tsx`, last: label "Notes", no span, caption "Write notes with a
short summary, and let people on the plan comment." Add the mock to `tileMocks.test.tsx`. The
grid test now pins all nine tiles in R30 order with R31's spans and asserts no orphan cell: the
tiles' column spans fill whole rows at `md` (2) and `lg` (3).

Files expected to touch:
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/NotesTileMock.tsx` (new)
- `client/src/components/landing/mocks/NotesTileMock.test.tsx` (new)
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`

Hotspots: `BentoGrid.tsx`, `BentoGrid.test.tsx`, `content.ts` and `tileMocks.test.tsx` are shared
with I-XCTMG-10..12. Land one tile slice at a time; this one is best landed last, since its grid
test pins the full nine.

## Acceptance Criteria

- [ ] The ninth tile is "Notes", named "Notes Try it" with its caption as description.
- [ ] Start: the note body on note paper, "On the card" with the summary, "Comments" with space
      held. End: Sam's comment with "just now".
- [ ] Body, summary and comment limits and the first-name-only member are enforced at import
      (tested).
- [ ] With all four new slices in: nine tiles in R30 order; R31's rows at `md` and `lg` with no
      empty cell; no `grid-flow-dense` or `order-*`.
- [ ] End state reached on hover, `:focus-visible`, once on view with `(hover: none)`, and
      statically under reduced motion; only `transform`/`opacity` animate; no delay over 500ms;
      the box never changes size; nothing clips at 320px.
- [ ] `expectMockContract` and the no-fetch check pass for all nine mocks; no product component
      imported.
- [ ] Database 1/5 and Microservices 6/8 still agree across tiles.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-XCTMG-9 (the caption prop and the layout plan). Its full-grid assertion (nine tiles, no orphan
cell) only passes once I-XCTMG-10, 11 and 12 are in; if it lands earlier, assert the tiles present
and leave the nine-tile check to the last of the four to land.

## Spec Reference

FS-XCTMG §Requirements R30–R31 (slot, full layout), R33 (NOTES row), R34 (note content and member
rule), R36–R39; §Design decisions D13–D15, D17 and the derived note on the step-level note;
§Edge States "NOTES with JS off". User stories 44, 45, 46, 47, 49, 50, 51, 53.

## TDD Approach

- RED: the note guards throw for a body over 140 characters, a summary not shorter than the body,
  and a member name with a space.
- GREEN: the guarded note content in `content.ts`.
- Then: the mock renders body, summary and the comment; the grid test pins nine tiles and full
  rows.
