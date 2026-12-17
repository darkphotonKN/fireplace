---
id: I-XCTMG-17
status: done
implements: FS-XCTMG
blocked_by: []
labels: [feature]
title: "FS-XCTMG slice 17: the mocks take the current product's look, and no tile has an empty band"
---
Implements FS-XCTMG §Requirements (R67 in part, R69–R77), §Design decisions D31–D33, §Acceptance Criteria (Amendment 4, 2026-12-17)

## What to Build

The landing's mocks catch up with the product as it ships today, and the layout stops leaving
half-empty tiles. Every tile keeps its story, its content and its reveal; only the look and the
fill change. Visual authority stays `client/docs/design-guideline.md`; the production components
to follow are listed in the FS's §Starting state for the fourth amendment (read them, never import
them).

**The milestone card (R69).** PLAN's two cards and SEARCH's card take production's anatomy
(`ChecklistGrid` + `ProgressMeter`): head row = checkbox, title (`text-base leading-6`,
`font-medium` with steps), and two small quiet inline glyphs at the right (`text-foreground/35`,
about 14px); meter row = the `h-1` bar, the `text-sm tabular-nums` count (`text-primary/80` when
complete) and a chevron turned open at the row's end; then the hairline and the step rows. The
glyphs and the chevron never animate. PLAN's tick, 1/5 → 2/5 and arriving steps, and SEARCH's
type-out and wash, are unchanged. Expected: one landing-local card (e.g. `mocks/MilestoneCard.tsx`
with the fake checkbox) shared by both mocks, so slice 18's PLAN DRAWINGS card reuses it rather
than drawing a fourth copy.

**MILESTONES, the step ribbon look (R70).** Title; then the ribbon line, after `MilestoneRibbon`
unfolded: a chevron turned open and "C of 14 milestones · D of S steps" (`text-sm tabular-nums
text-foreground/50`), all four numbers summed from `PLAN_MILESTONES`, never typed (today "4 of 14
milestones · 24 of 64 steps"); then the ribbon right under it: one continuous `rounded-full` `h-2`
bar, segments as wide as their step totals (`flex: total`) with production's small gaps, each
filled to done/total; then the D27 list, from `md` only, running to the tile's floor. Reveal per
R58: segments and rows fill together at `FILL_DELAYS`; at the last, both halves of the headline
cross-fade to "14 of 14 milestones · 64 of 64 steps".

**SEARCH, the items toolbar (R71).** "Items" (`text-lg font-semibold`) left; right, wrapping like
production's `flex-wrap`: the search field (glass + placeholder over a 1px `bg-foreground/20` rule,
`h-8 w-44`, no border), the pills (`text-xs rounded-control`: All active with a warm token tint,
Notes, Checklist, "Drawings N" with N = `PLAN_DRAWINGS.length` at reduced opacity, the rest
`opacity-60`), the view toggle (a `rounded-full` hairline pill, list glyph `text-foreground/40`,
grid glyph active `bg-primary/15 text-primary`) and a cog (`text-foreground/40`). Reveal: the coral
rule draws over the neutral one from the left (`RevealFill` at delay 0) and the glass turns coral
(cross-faded), then "grpc" types out and the wash follows as today. Tokens only: production's
`dark:bg-amber-*` is not copied. All `span`s and inline `svg`s.

**Drawings count content (R67, in part).** In `content.ts`: `SERVICE_MAP` with its title ("Service
map") and the milestone it follows (Microservices), and `PLAN_DRAWINGS = [SERVICE_MAP]`; a guard
throws if the milestone it follows isn't in `PLAN_MILESTONES`. The diagram fields come in slice 18.

**MY DAY (R72).** The My day list at `space-y-2`, step text `text-sm` without `leading-6`;
FireIntelligence's side at the same density. Content and reveal unchanged.

**No ™ (R73).** Already true (c89fdf9); pin it: one test over every mock in `tileMocks.test.tsx`
asserting no "™" in its text and no `sup`.

**No empty band (R74), one rhythm (R75).** FOCUS MODE's `Mock` becomes `h-full` as a column: the
counter, current to-do and actions stay at the top, and Up next sits on the floor (`mt-auto`), so
beside TODAY the slack falls inside the mock, not between it and the label row. TODAY is not
shrunk and no fixed heights are set. Then check every row of S1–S3 at 768 and 1280 on a dev server
(CALENDAR beside SEARCH and NOTES beside REVIEW are the likely ones) and fix any other band the same
way: the mock's own content takes the slack. Confirm all sections go through the one
`FeatureSection` with no per-section spacing overrides.

**Size holds (R76).** No tile's box changes between start and end; at 320px the items toolbar
wraps, the search field keeps `w-44`, nothing clips.

Files expected to touch:
- `client/src/components/landing/mocks/PlanTileMock.tsx`
- `client/src/components/landing/mocks/SearchTileMock.tsx`, `SearchTileMock.test.tsx`
- `client/src/components/landing/mocks/MilestonesTileMock.tsx`, `MilestonesTileMock.test.tsx`
- `client/src/components/landing/mocks/MyDayTileMock.tsx`, `MyDayTileMock.test.tsx`
- `client/src/components/landing/mocks/FocusTileMock.tsx`, `FocusTileMock.test.tsx`
- `client/src/components/landing/mocks/MilestoneCard.tsx` (new, shared), with a test or covered by
  the mock tests
- `client/src/components/landing/mocks/content.ts`
- `client/src/components/landing/mocks/tileMocks.test.tsx`
- possibly `CalendarTileMock.tsx`, `NotesTileMock.tsx`, `ReviewTileMock.tsx` (band fixes only),
  `bento/BentoGrid.tsx` (comment only, if the rhythm needs no change)

Hotspot: `content.ts`, `tileMocks.test.tsx` and `BentoGrid.tsx` are touched again by I-XCTMG-18.

## Acceptance Criteria

- [ ] PLAN's and SEARCH's cards show R69's head glyphs, the meter row's chevron, the hairline and
      the step rows; their start and end text (`shown`) is unchanged.
- [ ] MILESTONES reads "4 of 14 milestones · 24 of 64 steps" at start and "14 of 14 milestones ·
      64 of 64 steps" at end, computed from `PLAN_MILESTONES`; the ribbon precedes the list in
      document order; each segment's `flex` grow equals its milestone's total; R59's other checks
      pass.
- [ ] SEARCH shows "Items", the underlined field with "Search items", All, Notes, Checklist,
      "Drawings 1" (N = `PLAN_DRAWINGS.length`), the view toggle and the cog; the coral rule is a
      `RevealFill` at delay 0; type-out and wash as before.
- [ ] `content.ts` holds `SERVICE_MAP` (title, follows Microservices) and `PLAN_DRAWINGS`; the
      follows-guard throws on a milestone not in `PLAN_MILESTONES`.
- [ ] MY DAY's list is `space-y-2` with `text-sm` rows.
- [ ] No mock's text contains "™" and no mock renders a `sup` (one test over all nine).
- [ ] FOCUS MODE's mock is `h-full` as a column with Up next `mt-auto`; at 768 and 1280 no tile in
      S1–S3 shows a large empty band between its mock and its label row; TODAY's size unchanged.
- [ ] Every reveal stays transform/opacity only within `REVEAL_MS` − `--reveal-ms`; no tile's box
      changes between start and end; nothing clips at 320px.
- [ ] `expectMockContract` and the no-fetch check pass; no mock imports from `@/components` or
      `@/drawing`; token-only colour (R24).
- [ ] Nothing outside `client/src/components/landing/**` and landing tests changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

None.

## Spec Reference

FS-XCTMG §Requirements R67 (the `SERVICE_MAP` title, neighbour and `PLAN_DRAWINGS` only), R69,
R70, R71, R72, R73, R74, R75, R76, R77; amends R33, R34, R57 as their "Amended by" notes say;
§Design decisions D31, D32, D33 and the fourth amendment's derived notes ("The ribbon moves up",
"SEARCH's Drawings count", "NOTES shows no card"); §Known tensions 6; §Edge States "Items toolbar
at `md`", "MILESTONES below `md` after the restyle", "A row whose tallest tile changes with theme
or font load". User stories 83–87, 89.

## TDD Approach

- RED: `MilestonesTileMock` start text contains "4 of 14 milestones · 24 of 64 steps" (fails:
  today it has no steps half).
- GREEN: sum steps from `PLAN_MILESTONES`, render the ribbon line and move the ribbon under it.
- Then: SEARCH's toolbar and its Drawings count; the shared card's glyphs and chevron; My day's
  density; the ™ pin; Focus mode's `h-full` / `mt-auto`; then the dev-server band check.
