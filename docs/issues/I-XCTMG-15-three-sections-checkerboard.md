---
id: I-XCTMG-15
status: done
implements: FS-XCTMG
blocked_by: [I-XCTMG-14]
labels: [feature]
title: "FS-XCTMG slice 15: three feature sections with headings, and checkerboard captions"
---
Implements FS-XCTMG §Requirements (R46–R54), §Design decisions D23, D24, §Acceptance Criteria (Amendment 2, 2026-12-11)

## What to Build

The one grid of nine becomes three beats you scroll through, and captions alternate above and
below their mocks. Mocks, content and the reveal contract don't change (R56).

**`captionAt` (R51).** `BentoTile` takes `captionAt?: 'top' | 'bottom'`, default `'bottom'`.
`'bottom'` is exactly today's layout (mock, label row, caption). `'top'` renders the label row
(label left, "Try it →" right), then the caption, then the mock, with the spacing mirrored (the
gap above the label row moves below the caption). Name and description are the same in both
(label plus "Try it"; caption via `aria-describedby`). No reveal moves the label row or caption;
the box stays fixed.

**Span `full` (R53).** `TileSpan` gains `'full'` → `md:col-span-2` and nothing else. `'md'` and
`'lg'` keep their classes (R40), even though no tile uses `'md'` after this slice.

**Three sections (R46–R49).** `BentoGrid.tsx` (name kept) renders three `Section`s, each rising
in on its own, each opening with an `h2` (explicit size, e.g. `text-3xl md:text-4xl`,
`text-foreground`, never coral; base styles pin `h2` to 24px) and a one-line
`text-muted-foreground` subhead, then its grid. One shared heading treatment, left-aligned over
the grid (derived, judged at verification). `Section`'s rhythm unchanged.

| Section | Heading | Subhead | Grid | Tiles in DOM order (span, `captionAt`) |
|---|---|---|---|---|
| S1 | The whole road. | Your project laid out start to finish, and how far you've come. | `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` | Plan (—, top), Milestones (`lg`, bottom), Search (`lg`, bottom), Calendar (—, top) |
| S2 | Then just today. | A short list for today, worked one to-do at a time. | `grid-cols-1 md:grid-cols-2` | Today (inverted, `id="today"`, `scroll-mt-28`, top), Focus mode (—, bottom), My day (`full`, top) |
| S3 | When the day's done. | Write down how it went, and talk it over with the people on your plan. | `grid-cols-1 md:grid-cols-2` | Review (—, bottom), Notes (—, top) |

Rows: S1 `lg` Plan · Milestones (2) / Search (2) · Calendar, `md` Plan · Milestones / Search ·
Calendar; S2 from `md` Today · Focus mode / My day (both); S3 Review · Notes. Calendar loses its
old `md` span. No `grid-flow-dense`, no `order-*`. Captions keep I-XCTMG-14's text. Update
`BentoGrid`'s and `LandingTour`'s doc comments to describe the three sections.

**Tab order (R50).** badge → hero CTAs → Plan, Milestones, Search, Calendar → Today, Focus mode, My
day → Review, Notes → close CTAs. `LandingTour.test.tsx` reads `main`'s children as chrome, hero,
S1, S2, S3, close (today it destructures four), and checks this order.

Files expected to touch:
- `client/src/components/landing/bento/BentoTile.tsx`
- `client/src/components/landing/bento/BentoTile.test.tsx`
- `client/src/components/landing/bento/BentoGrid.tsx`
- `client/src/components/landing/bento/BentoGrid.test.tsx`
- `client/src/components/landing/LandingTour.tsx` (doc comment; structure only if the sections
  are rendered from here rather than from `BentoGrid`)
- `client/src/components/landing/LandingTour.test.tsx`

## Acceptance Criteria

- [ ] `/` logged out renders chrome bar, hero, S1, S2, S3, close; each feature section is a
      `Section` with its `h2` (foreground, not coral) and muted subhead per the table.
- [ ] Each section's tiles are in the table's order with its spans; `TileSpan` has `'full'` →
      `md:col-span-2`, and `'md'`/`'lg'` are unchanged.
- [ ] Per section, the grid test's `rowsOf` finds every row full at `md` (2 columns) and at `lg`
      (3 for S1, 2 for S2 and S3).
- [ ] Each tile's `captionAt` matches R52; with `'top'` the label and caption precede
      `[data-landing-mock]` in document order, with `'bottom'` or no value they follow it; name and
      description are identical either way.
- [ ] Today keeps `inverted`, `id="today"` and `scroll-mt-28`; the hero badge still jumps to it.
- [ ] Tab order runs as R50; headings are not tab stops.
- [ ] No `grid-flow-dense`, no `order-*`; no horizontal overflow from 320px up.
- [ ] No change under `mocks/`, in `reveal.tsx`, in `content.ts`, or in any tile's start or end
      state; `bento.module.css` only if `captionAt` needs it.
- [ ] Nothing outside `client/src/components/landing/**` and its tests changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-XCTMG-14. Not a logical dependency: the layout doesn't need the new words. It is serialized
because both slices edit `BentoGrid.tsx`, `BentoGrid.test.tsx` and `LandingTour.test.tsx`, and
running them in parallel would mean a guaranteed merge conflict in all three.

## Spec Reference

FS-XCTMG §Requirements R46 (page structure, headings), R47–R49 (sections), R50 (order and cells),
R51 (`captionAt`), R52 (checkerboard), R53 (span `full`), R54 (tests); §Design decisions D23,
D24; §Edge States "Badge clicked (second amendment)", "`captionAt=\"top\"` on the inverted tile",
"Neighbouring tiles in a row with captions on opposite edges", "One column", "S2 at `lg`",
"Screen reader moving by heading"; User stories 58–67.

## TDD Approach

- RED: `BentoTile.test.tsx`: with `captionAt="top"` the label precedes the mock in document order;
  fails while placement is fixed.
- GREEN: branch the footer's position on `captionAt`.
- Then: `span="full"`; the grid test rewritten per section (headings, order, spans, `captionAt`,
  no-orphan rows per section's column count); `LandingTour.test.tsx` page order and tab order.

## Verification (not this slice's job)

After this slice merges, the orchestrator runs R55 on `http://localhost:3010`: light and dark,
1280 and 375, checking no orphan cells, captions per R52, hover reveals, nothing clipped at 375px.
