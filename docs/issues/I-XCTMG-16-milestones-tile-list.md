---
id: I-XCTMG-16
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-15]
labels: [feature]
title: "FS-XCTMG slice 16: MILESTONES tile lists every milestone"
---
Implements FS-XCTMG §Requirements (R57–R59), §Design decisions D27, §Acceptance Criteria (Amendment 3, 2026-12-11)

## What to Build

Since the three-section layout (D23) the MILESTONES tile sits beside the tall PLAN tile in S1, and
its mock showed only the header and a strip pinned to the floor. Fill the middle.

**List (R57).** Between the header and the strip, one row per `PLAN_MILESTONES` entry, all 14, in
plan order: title, an `h-1` bar (`bg-foreground/[0.08]` track, `bg-primary` fill) at done/total,
and a tabular "done/total" count. Closed milestones have a muted title; open ones
`text-foreground`. One column below `sm`; two from `sm`, read down column 1 then column 2
(`grid-flow-col`, row count derived from the list's length). The list takes the space between
header and strip; the strip stays on the floor.

**Reveal (R58).** Each open row's bar fills to full and its count cross-fades to total/total with
the same delay as its strip segment (`FILL_DELAYS`). Closed rows have no reveal part. No new
delay; transform/opacity only; the box is unchanged.

Files expected to touch:
- `client/src/components/landing/mocks/MilestonesTileMock.tsx`
- `client/src/components/landing/mocks/MilestonesTileMock.test.tsx` (new: the mock has no test
  file of its own yet)

## Acceptance Criteria

- [ ] All 14 rows render in `PLAN_MILESTONES` order; start reads "title done/total", end "title
      total/total" (`shown`).
- [ ] Each open row's fill and count carry its strip segment's delay; the fill runs done/total → 1.
- [ ] Closed rows have no `data-reveal-part`.
- [ ] Header still "4 of 14 milestones" → "14 of 14 milestones".
- [ ] One column below `sm`, two from `sm` in column-major order.
- [ ] Mock contract holds (`tileMocks.test.tsx`).
- [ ] `npm test`, `npm run lint`, `npx tsc --noEmit -p .` pass in `client/`.

## Spec Reference

FS-XCTMG §Requirements R57 (content and layout), R58 (reveal), R59 (tests); §Design decisions
D27; §Edge States "MILESTONES below `sm`", "MILESTONES at `md`…", "MILESTONES row taller than the
list", "MILESTONES under reduced motion", "MILESTONES, pointer leaves mid-reveal"; User stories
72–76.

## TDD Approach

- RED: `MilestonesTileMock.test.tsx`: a row per milestone reading "title done/total" at start;
  fails while there is no list.
- GREEN: render the list.
- Then: end-phase counts, delay parity with the strip, closed rows static.

## Follow-up (2026-12-11)

Owner follow-up, R57 adjusted in FS-XCTMG: the list shows only from `md` (`hidden md:grid`, the
`sm:` grid classes now `md:`). Below `md` the tiles stack and the tile sizes to its content, so
the one-column list of 14 rows only made it about 1000px tall on a 375px phone; there the tile is
header and strip, as before amendment 3. The "one column below `sm`" criterion above is
superseded by this. Status stays `done`.
