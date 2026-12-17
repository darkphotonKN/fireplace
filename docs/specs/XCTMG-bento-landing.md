# FS-XCTMG: Bento landing

> Status: work-order · SPECIFICATION.md: `client` → `## Onboarding` → `- [ ] Feature showcase on the logged-out landing → FS-XCTMG` · Supersedes in part: FS-0003 (see §Relationship to FS-0003) · Amended 2026-12-11: four more tiles and tile captions (D13–D19, R30–R40) · Amended again 2026-12-11: new wording, three feature sections, checkerboard captions, a verification pass (D20–D26, R41–R56) · Amended a third time 2026-12-11: the MILESTONES tile lists every milestone (D27, R57–R59) · Amended a fourth time 2026-12-17: a fourth section for drawing, mocks restyled to the current product, no empty bands (D28–D35, R60–R80) · Related FS: FS-BQ6GA, FS-QVWTD, FS-MKX8V, FS-PGG2N, FS-65B3N, FS-12ZMF, FS-KP5R3, FS-3YT0H, FS-FSFEC (the features the tiles show) · Related ADRs: none

## Summary

The logged-out landing at `/` keeps its one job, showing a visitor what Fireplace does before
asking them to sign up, but changes shape. Today it is FS-0003's six-section scroll tour. This
feature turns it into an x.ai-style homepage: a much larger, cleaner hero carrying the same anchor
phrase, then a **bento grid** of five feature tiles (Plan, Today, Review, Milestones, Calendar).
Each tile holds a hand-coded mock of the real screen and, on hover or keyboard focus, plays a
short animation that "shows more": a box ticks, a bar fills, the next reply slides in. Every tile
is a link to sign-up. The closing "Tomorrow, the same fire." section stays, larger. It stays
cozy: Fireplace tokens, Lora, the coral brand, and the warm dark theme.

**Amended 2026-12-11:** the grid grows to nine tiles. Four more advertise features that shipped
after the first five: **Focus mode** (FS-BQ6GA), **My day** (FS-QVWTD), **Search** (FS-MKX8V) and
**Notes** (FS-PGG2N, FS-65B3N, FS-12ZMF). Every tile, old and new, gains a one-line caption under
its label that says what the feature does for you. See D13–D19 and R30–R40.

**Amended again 2026-12-11:** the owner looked at rendered variants and picked one ("C · Your
dream project"). The landing's wording changes throughout: a new hero headline ("Get the most out
of today." / "It's cozy by the fire."), a new subhead, "Start your project" as the primary CTA
everywhere, a new close, and nine new captions. The one grid splits into **three feature
sections**, each with its own short heading: *The whole road.* (Plan, Milestones, Search,
Calendar), *Then just today.* (Today, Focus mode, My day) and *When the day's done.* (Review,
Notes). Captions alternate above and below their mocks in a checkerboard. This time the result is
verified on the dev server in both themes at desktop and phone widths. Mocks, content and the
reveal contract don't change. See D20–D26 and R41–R56.

**Amended a third time 2026-12-11:** since D23 the MILESTONES tile sits beside the tall PLAN tile
in S1, so its row is about 690px tall at `lg`, and the mock showed only a header and a strip on
the floor with an empty middle. The owner saw it on the live landing and asked for it to be
filled. Between the header and the strip the tile now lists every milestone of the plan, each
with its own small bar and count, and on reveal each open row fills in step with its strip
segment. From `md` up only: below `md` the tiles stack, the tile sizes to its content and has no
empty middle, so the list is hidden there and the tile stays header and strip. See D27 and
R57–R59.

**Amended a fourth time 2026-12-17:** the product moved on under the landing. The owner restyled
items and milestones and shipped the Drawing board (FS-KP5R3), and asked for "a new section below
the current ones for drawing", and for the earlier sections to follow the updated design with a
nicer layout. A fourth section, *Sketch it out.*, follows S3 with two tiles: **Drawing board**
(the board with a small diagram from the persona's plan; on reveal an arrow and a box appear) and
**Plan drawings** (a milestone card with the same diagram clipped in under it; on reveal the
clipped drawing drops into place). The existing mocks take the current look: the new milestone
card, the step ribbon, the items toolbar with its Drawings pill, My day's tighter rows. No tile is
left with a large empty band (Focus mode had one). See D28–D35 and R60–R80.

Everything shown is still static and invented. No API calls, no real data, nothing interactive
beyond navigation and the hover reveal.

**Visual authority:** `client/docs/design-guideline.md` wins over this document on any appearance
question, except where §Known tensions names a deliberate departure.

Client terms used here (`Day plan`, `entry`, `milestone`, `step`, `progress strip`) are defined in
`client/CONTEXT.md`. "Tile", "bento grid", "end state" and "reveal" are landing layout words only
and are not domain terms.

## Design decisions

D1–D19 were set as **charter defaults** under an approved `/charter` run and locked by the owner
through the charter's lock preview. None was interviewed in this session. D20–D26 are the
owner's own picks after looking at rendered variants (second 2026-12-11 amendment), locked with
the lock preview and slice review pre-approved. D27 is the owner's call after seeing the live
landing (third 2026-12-11 amendment), pre-approved with no interview. D28–D35 are the owner's
request of 2026-12-17 ("I've changed the style of items and milestones and added the drawing
board, so a new section below the current ones for drawing, and update the previous ones based on
our updated design and nicer layout too"), settled by the orchestrator under the owner's "don't
ask", with the lock preview and slice review pre-approved and no interview.

| # | Decision | Source | Rationale |
|---|---|---|---|
| D1 | **Bounds.** Changes are confined to `client/src/components/landing/**`, the logged-out branch of `client/src/app/page.tsx`, landing tests (including `client/src/test/mockContract.ts`), this FS, and one SPECIFICATION line. No backend, no data fetch, no product component imports in mocks, no edits to the 21 files of the x.ai light-theme pass (commit 67cb739, including `globals.css` and `tailwind.config.js`). Landing-only keyframes and hover rules go in a landing-local CSS module. *Amended by D22: the bounds also take `client/docs/design-guideline.md`, that one doc and no other.* | charter default | Keeps the marketing surface's blast radius inside the sealed directory, and leaves the theme pass to its own owner. |
| D2 | **Pictures are hand-coded mocks**, not screenshots, styled to look like the production screens. Crisp in both themes, animatable, no personal data. Extends FS-0003 D6/D7. | charter default | Screenshots blur at scale, go stale, can't follow the theme and can't animate a real tick or bar. |
| D3 | **One persona, one plan:** "Chris Anderson", plan "Learn microservices", with the milestone cards "Database" 1/5 and "Microservices" 6/8 (contents in R14). No long personal notes. | charter default | Continuity with `mocks/content.ts`; recognisable, real-looking, ages well. One story across the tiles reads as grounded rather than as five unrelated screenshots. |
| D4 | **Hero: same content at x.ai scale.** Eyebrow logo + wordmark, a pill badge, the two-line anchor phrase as a huge headline with a coral underline on "fire", the existing description as subhead, two pill CTAs. Chrome-free. *Amended by D20: the badge, headline, subhead, CTA label and scroll hint get new wording (R41). Same structure, same coral underline on "fire".* | charter default | The anchor phrase is documented product voice; the x.ai look is scale and restraint, not new copy. |
| D5 | **Five tiles replace PLAN/DAILY/REVIEW/NUDGE**; RETURN stays as the closing CTA, enlarged. Layout per R10. *Amended by D23: the tiles split into three feature sections (R46–R50).* | charter default | The grid shows more of the product in less scroll; the close still returns to the hearth. |
| D6 | **Hover contract:** transform/opacity only; hover and `:focus-visible` both trigger; no-hover devices play the reveal once on scroll-into-view; `prefers-reduced-motion` shows the end state statically. | charter default | Keyboard and touch visitors get the same "show more"; reduced-motion visitors get the content without the motion. |
| D7 | **Whole tile is a link to sign-up**, labelled "Try it →". | charter default | No public feature pages exist to link to. |
| D8 | **Chrome bar:** hidden over the hero, fades in on scroll; right side is theme toggle + "Sign in" (grey pill) + "Start your plan" (solid pill), x.ai-sized. No profile menu. *Amended by D20: the solid pill reads "Start your project" (R42).* | charter default | Logged-in users never see the landing, so a profile menu would be dead weight. |
| D9 | **Theme:** light uses the x.ai tokens (white page, ivory tiles, hairlines); dark keeps the current warm dark. CTAs use `--action`. Lora stays. | charter default | The landing should match the light re-theme the app is moving to, without forking dark. |
| D10 | **Responsive:** 1 column on phones, 2 at `md`, full bento at `lg`. No horizontal scroll. *Amended by D23: only the first feature section goes to 3 columns at `lg`; the other two stay at 2 (R47–R49).* *Amended by D28: S4 goes to 3 columns at `lg` too (R61).* | charter default | The bento only reads at width; narrower, tiles stack in story order. |
| D11 | **Verification** in the final slice: dev server on :3011, screenshots in light/dark at desktop/mobile. *Amended by D25: on :3010, by the orchestrator, with no slice of its own (R55).* | charter default | Hover and theme fidelity can't be asserted in jsdom. |
| D12 | **No [HUMAN] or owner-gated slices.** | charter default | This is delegable frontend work with no learning or judgement gate. |
| D13 | **Four more tiles** for features that shipped after the first five: Focus mode, My day, Search, Notes. The grid goes from five tiles to nine, with no orphan cell at `md` (2 columns) or `lg` (3 columns). Visual order stays DOM order. Wide tiles use `BentoTile`'s existing `span`. Layout per R31. *Amended by D23: the nine tiles split across three sections; R31's rows are replaced by R47–R49, and the no-orphan rule holds per section.* | charter default (2026-12-11) | The landing should show what the product does now. Four features had shipped with no tile. |
| D14 | **What each new tile shows.** Focus mode: the **Up next** focus style with the current to-do; on reveal it ticks and the next one slides in (FS-BQ6GA). My day: hand-picked entries beside FireIntelligence's list; on reveal a picked entry drops into My day (FS-QVWTD). Search: a query types out and the matching steps light up with the **match wash** (FS-MKX8V). Notes: a note with its summary; on reveal a plan member's comment slides in, which is how plan sharing gets shown (FS-PGG2N, FS-65B3N, FS-12ZMF). Details per R33. | charter default (2026-12-11) | Each tile plays the one moment that explains its feature, as the first five do. |
| D15 | **Same story.** The new tiles draw from `mocks/content.ts`, with the same persona and plan (R14), and agree with what the other tiles show. Nothing is copied from the owner's personal notes, FS scoping text or real plans. A second person (the plan member) is an invented first name only. | charter default (2026-12-11) | One story across nine tiles still reads as one product. |
| D16 | **Every tile gets a caption**: one line under its label, the old five included. `BentoTile` gains an optional `caption` prop. Captions are written plain and specific, with no marketing tells (R35). The owner runs `/unslop` on them afterwards. *Amended by D21: new caption text (R44); and by D24: a caption sits above or below the mock, per tile (R51, R52).* | charter default (2026-12-11) | A label alone ("Review") doesn't say what the visitor gets. A plain sentence does. |
| D17 | **Same reveal contract.** The new tiles reveal exactly as the first five do (R16, R17): transform/opacity only, hover and `:focus-visible`, once on touch, a static end state under reduced motion, and done within `BentoTile`'s `REVEAL_MS`. | charter default (2026-12-11) | The shell already owns the contract (story 35). A new tile only supplies a mock. |
| D18 | **Bounds unchanged** (D1). The amendment touches only the landing directory, landing tests and this FS. *Amended by D22 for the second amendment: plus `client/docs/design-guideline.md`.* | charter default (2026-12-11) | Same blast radius as the first pass. |
| D19 | **No verification slice for the amendment.** The owner waived the screenshot pass for this run; R29 is not re-run. Each slice still passes `npm test`, `npm run lint` and `npm run build` in `client/`. *Superseded by D25: the waiver is withdrawn; the second amendment is verified on the dev server.* | charter default (2026-12-11) | Owner's call for this run. |
| D20 | **Wording "C · Your dream project", landing-wide.** New hero badge, headline, subhead and scroll hint; "Start your project" as the primary CTA in the hero, the chrome bar and the close ("Sign in" unchanged); a new close heading and subhead. Strings verbatim per R41–R43, straight apostrophes. The coral underline stays on "fire". Supersedes D4's "same content" and D8's CTA label. | owner, after rendered variants (2026-12-11) | The page now speaks to someone learning a thing or building the project they've wanted to, and says what a day here is like. |
| D21 | **New captions** for all nine tiles, replacing R35's table (R44). R35's rule itself stands, and every new caption passes it. | owner, after rendered variants (2026-12-11) | The captions follow the same "dream project" voice as the hero. |
| D22 | **`client/docs/design-guideline.md` follows the hero.** It records "Start your plan now. Sit down by the fire." as the anchor phrase and product voice; it is updated to the new hero lines (R45). This widens D1's bounds (and D18's) by exactly that one doc. | owner, after rendered variants (2026-12-11) | The guideline calls the anchor phrase product voice. Leaving the old one there would make the doc and the page disagree. |
| D23 | **Three feature sections, not one grid.** Each is a `Section` (rising in with `riseIn` like every other beat) with a short `h2` heading in `foreground`, not coral, and a one-line muted subhead. S1 *The whole road.*: Plan, Milestones, Search, Calendar. S2 *Then just today.*: Today, Focus mode, My day. S3 *When the day's done.*: Review, Notes. No orphan cell in any section at `md` or `lg`. DOM order equals visual order. Spaced so the page reads as several beats. Per R46–R50. Supersedes R3's page order, R10/R31's layout, R30's tile order and D10's "full bento at `lg`". *Amended by D28: a fourth section, S4, follows S3 (R60–R63).* | owner, after rendered variants (2026-12-11) | One block of nine tiles read as a catalogue. Three short beats tell a day: the whole road, then just today, then closing it. |
| D24 | **Checkerboard captions.** `BentoTile` gains `captionAt?: 'top' \| 'bottom'` (default `'bottom'`). `'top'` puts the label row and the caption above the mock; `'bottom'` is the current layout. Fixed per tile so neighbours differ across and down (R52). Accessible name and description unchanged. Amends R11 and R32's placement. | owner, after rendered variants (2026-12-11) | With every label on the same edge the grid read as a table. Alternating edges breaks the rows up. |
| D25 | **Verification this time.** D19's waiver is withdrawn. A final pass on the dev server at `http://localhost:3010` (`npm run dev` in `client/`), screenshots in light and dark at desktop (1280) and phone (375), checking no orphan cells, captions placed per R52, hover reveals still playing, and nothing clipping at 375px (R55). The orchestrator runs it; it is not an issue slice. *Re-run by D35 for the fourth amendment (R79).* | owner, after rendered variants (2026-12-11) | Layout and caption placement are exactly what jsdom can't see. |
| D26 | **Unchanged:** the mocks, the persona and `mocks/content.ts`, the reveal contract (R16, R17, R36), and the bounds of D1/D18 apart from D22. D12 still holds: no [HUMAN] or owner-gated slices. *Amended by D31: the mocks follow the current product (R69–R72); and by D28: two mocks are added (R64–R66).* | owner, after rendered variants (2026-12-11) | The pick was about words and layout, not about what the tiles show. |
| D27 | **MILESTONES lists every milestone.** Between the header ("N of 14 milestones") and the strip, the mock lists all 14 milestones in plan order, each with its title, a small bar filled to its progress and a "done/total" count; closed ones read quieter. Shown from `md` up only, in two columns read down the first column then the second; hidden below `md`, where the tile is header and strip as before. On reveal each open row's bar fills and its count goes to total/total in step with its strip segment, so the end state still reads "14 of 14 milestones". Per R57–R59. Amends R15's MILESTONES row and, for this one mock, D26/R56's "mocks unchanged". *Amended by D31: the strip takes the step ribbon's look and moves under the header; the list stays (R70).* | owner, after seeing the live landing (2026-12-11) | Since D23 the tile sits beside PLAN in S1, whose height sets the row (about 690px at `lg`). The mock showed a header and a strip pinned to the floor with nothing between: "there's nothing inside". The list fills the tile with the same story the strip tells, by name. Below `md` the tiles stack and the tile sizes to its content, so there is no gap to fill, and a one-column list of 14 rows made the tile about 1000px tall on a 375px phone (owner follow-up, 2026-12-11). |
| D28 | **A fourth section, S4 "Sketch it out."**, after S3 and before the close. Subhead "A board for thinking on paper. Clip what you draw into a plan, right beside its steps." Grid like S1 (1 / 2 / 3 columns). Two tiles: **Drawing board** (`span="lg"`) and **Plan drawings**. Captions per R62: the Plan drawings one as given; the Drawing board one is the given "Draw boxes, arrows and notes to work an idea out." less its three-item list, which R35 bans ("Draw boxes and arrows to work an idea out."). Per R60–R63. Amends D23's "three sections", R46's page order and R50's focus order. | orchestrator for the owner (2026-12-17) | The board shipped with no tile. A beat of its own, after the day closes, says where thinking on paper fits: work it out on the board, then clip it into the plan. |
| D29 | **What the Drawing board tile shows.** A hand-coded `/board`: warm dotted paper from the `--drawing-*` tokens, the centred floating toolbar (seven tools, undo, redo, drawn inline), and a small diagram from Learn microservices: "API gateway" → "Plan service" → "Postgres", one hand-font note. On reveal an arrow and a "Message queue" box appear. No style panel, zoom or Save to plan chip. Per R64, R65. | orchestrator for the owner (2026-12-17) | The toolbar on dotted paper is what says "board" at a glance; the panel and chips would be noise at tile size. The diagram keeps the one story (D3, D15). |
| D30 | **What the Plan drawings tile shows, and its label.** The Microservices card in the new style, with the diagram's drawing tile straight under it (the narrow fold, FS-KP5R3 R72), a paper clip on it and "Clipped from your board". On reveal the drawing drops from above into an open slot. Label **"Plan drawings"**, the product's own name for drawings in a plan (FS-KP5R3's "plan drawings", the plan drawing page), in place of the working label "In your plan". Per R66, R67. | orchestrator for the owner (2026-12-17), label derived | One column of a 3-column grid is too narrow for the margin beside a card, so the tile draws the fold production uses there. "Margin sketches" would name a margin the tile doesn't show. |
| D31 | **Mocks follow the current product.** Every milestone card in a mock takes the new anatomy (R69); MILESTONES takes the step ribbon's look above its list (R70); SEARCH's header becomes the items toolbar with its Drawings pill (R71); MY DAY takes the tighter rows (R72). Each tile's story, content and reveal stay. Amends D26/R56's "mocks unchanged" and D27/R57's strip on the floor. | orchestrator for the owner (2026-12-17) | Mocks are "styled like production" (R13). Production changed, so the mocks follow, or they advertise screens that no longer exist. |
| D32 | **No ™ anywhere on the landing.** Already true since c89fdf9 (FireIntelligence lost its ™ product-wide); R73 pins it with a test and §Known tensions 6 is updated. | orchestrator for the owner (2026-12-17) | The name has no ™ in the product now; the landing says it the same way. |
| D33 | **No empty bands, one rhythm.** At `md` and `lg` no tile shows a large empty band between its mock and its label row: a mock set taller by a neighbour fills its height with its own content (FOCUS MODE: Up next on the floor), never by shrinking the neighbour. S1–S4 share one heading, subhead and grid spacing. Per R74, R75. `client/docs/design-guideline.md` stays the visual authority. | orchestrator for the owner (2026-12-17) | "A nicer layout": Focus mode beside the taller Today read as half-finished. |
| D34 | **Checkerboard in S4:** Drawing board `bottom`, Plan drawings `top`. R52's other rows unchanged (R63). | orchestrator for the owner (2026-12-17) | Neighbours differ across, as everywhere else. |
| D35 | **Verification and bounds.** The orchestrator verifies on a dev server (light and dark, 1280 and 375), with no slice of its own (R79). Bounds are D1/D18's: the landing directory and landing tests; mocks never import product components. Two slices, serialized: (a) the restyle, the bands and the ™ pin; (b) S4. Both touch `BentoGrid`, `content.ts` and the shared tests. | orchestrator for the owner (2026-12-17) | Layout and theme fidelity are what jsdom can't see. Serial slices avoid two branches editing the same three files. |

Derived while writing (follow from the decisions above; flagged so a reviewer can contest them):

- **H1 colour.** The headline renders at `foreground`, not the global coral `h1`, so the coral
  underline on "fire" can be the page's one coral moment (R4). A coral underline under coral
  text would not read.
- **Parallax scope.** FS-0003's 0.6× art layer belonged to the superseded split sections. Tiles
  are hover targets and do not drift; the 0.2× ember glow behind the hero and the close survives
  (R21).
- **`md` grid.** Two columns in DOM order; the last tile (Calendar) spans both. Visual order
  always equals DOM order (R10). *Amended by D23: Calendar loses its `md` span (R47).*
- **Database's fifth item** is "Indexes and query plans" (D3 left it as "one sensible item").
- **Control radius** comes from `rounded-control`: a pill in light, the dark theme's
  existing corner in dark (D9 keeps dark as it is).

Derived for the 2026-12-11 amendment (same status: contestable):

- **New tiles go after the first five.** DOM order is PLAN, TODAY, REVIEW, MILESTONES, CALENDAR,
  FOCUS MODE, MY DAY, SEARCH, NOTES. The first five keep their places and spans, so the shipped
  rows don't move and the hero badge still lands on TODAY. Rows 3 and 4 at `lg` put the wide
  tile on alternate sides (R31), which keeps the bento from reading as a table. *Superseded by
  D23: the order is now per section (R47–R49).*
- **Label "Focus mode", not "Focus".** `client/CONTEXT.md` says the word is always said in full
  as *Focus mode*, since a plan's *focus* and home's *focus prompt* are different things.
- **Prose says "current to-do", not "current step".** That is Focus mode's word
  (`client/CONTEXT.md`, *Focus mode*); "current step" is a rejected name for *next step*.
- **"Beside" is a picture, not a split view.** In production the Day plan card shows
  FireIntelligence's plan or My day, one at a time, behind the plan switch. The MY DAY tile draws
  both at once so the visitor sees there are two. Each side carries its own heading, so neither
  reads as a column of the other.
- **The FOCUS MODE tile works FireIntelligence's plan of the TODAY tile** (Focus mode works on
  either plan). Its queue and counter are read from `DAY_PLAN`, so the two tiles tell the same
  Tuesday.
- **Search shows one card.** The query matches only Microservices steps, so production would show
  that card alone. The tile shows it from the start; narrowing the list on reveal would change
  layout.
- **The Notes note is a step-level note under Microservices.** Notes are never counted in
  progress (`client/CONTEXT.md`, *note*), so it leaves 6/8 untouched.

Derived for the second 2026-12-11 amendment (same status: contestable):

- **`BentoGrid.tsx` keeps its name** and renders the three feature sections. Renaming the file
  would churn its tests and imports for no change in behaviour; its doc comment says what it now
  holds.
- **A new span value, `full`.** S2's My day must fill both columns from `md` up. The existing
  `md` value is `md:col-span-2 lg:col-span-1`, which in S2's 2-column grid would leave My day one
  column wide at `lg` with an orphan beside it. `full` is `md:col-span-2` and nothing else. `md`
  stays defined (R40) even though no tile uses it any more.
- **Section headings sit left, over their grid's left edge**, in one shared treatment for all
  three: explicit size (≈ `text-3xl md:text-4xl`, a step below the close's `h2`) and
  `text-foreground`, since base styles pin `h2` to 24px; subhead ≈ `text-lg`,
  `text-muted-foreground`, under it. Left-aligned so a heading reads as the label of the grid
  under it, not as another centred hero. The screenshot pass (R55) is where this gets judged.
- **Section spacing is `Section`'s own rhythm** (`py-24 md:py-32`), unchanged and never
  tightened, so two feature sections sit two paddings apart.
- **Checkerboard in one column.** Below `md` there is no "across", and Milestones and Search
  (both `'bottom'`) stack one after the other in S1. Accepted: R52 is defined at `md` and `lg`.
  In S2, My day spans under both Today (`'top'`) and Focus mode (`'bottom'`), so it can differ
  from only one of them; it differs from Focus mode, its neighbour in DOM order.
- **Known tension 5 goes away.** The new badge doesn't say "moves".
- **"Start your project" in the chrome bar** is three characters longer than "Start your plan".
  ChromeBar's comment promises logo, toggle and both pills on one line at 320px, so that promise
  is re-checked (R42).

Derived for the fourth amendment, 2026-12-17 (same status: contestable):

- **"Clipped from your board" on a tile.** Production's drawing tile wears a paper clip and
  "from your board"; "Clipped from your board" is the drawing page's line (FS-KP5R3 R74). The
  orchestrator locked the longer phrase for the mock, so the tile reads at a glance without the
  page. The clip glyph matches production.
- **The open slot.** The Plan drawings start state shows a dashed outline where the drawing will
  land, as the margin's drag does in production (FS-KP5R3, §Change: Margin drags). It holds the
  tile's space (R76) and gives the drop somewhere to go.
- **The thumbnail shows the board's end state.** The clip holds what the board drew, and a
  reduced-motion visitor sees the two S4 tiles agree.
- **The diagram's note picks up the NOTES tile.** "3 retries, then the DLQ" is the same decision
  as the note in S3 ("Three retries, then the DLQ"), so the story carries across sections.
- **Pressed tool.** Arrow is pressed on the board's toolbar, statically, since the reveal draws an
  arrow. It doesn't cross-fade to Rectangle when the box arrives: one change per beat.
- **The ribbon moves up.** Production's step ribbon sits under its line, at the top of the plan.
  The MILESTONES strip follows it there; the list (D27) then fills the tile down to its floor,
  which is also what keeps that tile free of a band (R74).
- **SEARCH's Drawings count** is the plan's one drawing, so SEARCH and S4 agree (R67).
- **S4's subhead is two short sentences** and wraps to two lines at `max-w-2xl`, like S3's. R46's
  "one-line" is read as "short", not as a hard line count.
- **NOTES shows no card**, so R69 doesn't touch it. CALENDAR, TODAY and REVIEW keep their look
  apart from any band fix (R74).
- **Mocks import nothing from `@/drawing`** either: the board's glyphs and diagram are drawn
  inline, like every other mock's. `tileMocks.test.tsx` pins it over every mock source: no import
  from `@/components` or `@/drawing` in either quote style, none climbing two `../` or more out of
  the landing (a mock reaches no further than `../bento/`), and none from `lucide-react`.
- **The drop is `RevealSwap` with `from="above"`, on transitions** (R68 offered `RevealIn` with a
  direction or a new `RevealDrop` on keyframes). The slot and the drawing tile are the swap's two
  states in one cell, so the box is held from the start (R76) and the slot's fade and the tile's
  drop share one delay. Transitions, not keyframes, because a transition runs back when hover
  ends and lands on its end values under every trigger the tile already has (hover, focus,
  `data-reveal`, reduced motion); a keyframe drop would need its own reverse and its own
  reduced-motion rule. The start offset is `.enter.fromAbove` (`translateY(-0.75rem)`), compound
  so it beats `.enter` wherever either is declared, and still under the end-value rules.
- **DRAWING BOARD paper is 4:3 below `md`**, not R64's "about 16:10": at 375 a 16:10 box left the
  box labels and the hand note too small to read, and 4:3 keeps them legible on a phone. From
  `md` up the paper fills the tile's mock area as R64 says.
- **The open slot carries a quiet hint at rest.** A large dashed box with nothing in it read as
  a gap, so the slot centres a paper clip glyph over "Drop a drawing here" (`text-xs`, muted). The
  hint is inside the slot, the swap's leaving state, so it fades out with the outline as the
  drawing drops in. The end state is unchanged, and under reduced motion (held at end) there is
  no hint. R66's start state reads: the card, then the slot with its hint.
- **CALENDAR fills its slack with an agenda on the floor, not stretched weeks** (R74). Growing
  the week rows to take SEARCH's extra height stretched the day cells, which R74 bans. The days
  keep their fixed `h-11`, and under the month, on the mock's floor (`mt-auto`), sits the
  highlighted Tuesday's agenda: "Tue 17" under a hairline, then two or three one-line rows in
  production's quiet list style. The rows are derived, never typed: `agendaOf` in `content.ts`
  takes the work dated across that day first, then the Day plan's entries, each step once, at
  most three, and throws at import if the day isn't the Day plan's weekday or nothing is dated on
  it. It is static, so the tile's box holds. Rows are kept to one line: a taller block would grow
  the row and hand the band to SEARCH instead.
- **The diagram's note is guarded by the line it draws.** `drawingOf` splits the note as
  `ServiceDiagram` does (`noteLinesOf`, shared) and throws if a line runs over 13 characters: the
  note is set at 20 viewBox units centred in a 132-unit column, and the Plain stack runs about 10
  units a character. It also throws on fewer than two start boxes, where the note has no row
  beside the arriving box.

## Relationship to FS-0003

FS-0003 is shipped and write-once. It is not edited; this table is the supersession record.

| FS-0003 | Fate here | Notes |
|---|---|---|
| R1.1 logged-out branch only, `Dashboard` untouched | **survives** | |
| R1.2 sealed landing directory | **survives** | Strengthened by R2 (the CSS module lives inside it). |
| R2 six sections in loop order, R2.1 NUDGE smallest | **superseded** | By R9–R10: hero, five tiles, close. |
| R2.2 close reprises the hero's imagery | **survives** | |
| R3 anchor phrase verbatim, chrome-free hero, explicit `h1` size | **survives** | Hero *sizing* is superseded by R4. |
| R3.1 sub-line | **survives** | The current description is kept verbatim as the subhead. |
| R4 chrome-bar contents (logo, toggle, one CTA) | **superseded** | By R7. Its hidden-over-hero and fade-in behaviour survives. |
| R5 one primary + quiet `Sign in` at the close | **survives** | Enlarged, and the primary uses `--action` (R8). |
| R6 CTA targets `/auth`, `/auth?tab=signup` | **survives** | Tiles also target `/auth?tab=signup`. |
| R7 depth layers | **partly superseded** | Glow layer (0.2×) survives; the art layer (0.6×) leaves with the split sections (R21). |
| R8 entrance via `riseIn`, not `fadeIn` | **survives** | Applies to the hero copy, the grid and the close. |
| R9 no pinning, no scroll hijack, no scroll-driven content mutation | **restated** | By R19: still no mutation as a *function of scroll position*. A reveal that a hover, a focus, or one scroll-into-view *triggers* is allowed. |
| R10 below `sm` no depth translation | **survives** | |
| R11 reduced motion collapses to static | **survives** | Restated for tiles by R17 (static **end** state). |
| R12 transform/opacity only on the scroll path | **survives** | Extended to every hover reveal (R16). |
| R13 token-only colour | **survives** | |
| R14 coral discipline | **restated** | By R4/R22: the coral moment is the underline on "fire". |
| R15 `--primary-foreground` defined | **survives** | Already shipped; untouched. |
| R16 mocks simplified, no dense real-app detail | **superseded** | By R13: mocks are styled like the production screens. |
| R17 mocks bespoke, no app imports, no context, no fetch | **survives** | |
| R18 both themes verified | **survives** | Its "no pure `#FFFFFF`" clause is superseded for the light page by the x.ai tokens (§Known tensions 2). |
| R19 first paint not gated on auth | **survives** | |
| R20 sequential focus, decorative mocks silent | **survives** | Restated by R23: tiles are now focusable links; mocks inside stay `aria-hidden`. |
| R21 stack conventions | **survives** | |

## Known tensions

All with `client/docs/design-guideline.md`, recorded so a reviewer meets them as decisions.

1. **Principle 5, "Motion communicates, never decorates."** FS-0003 already bent this for the
   landing. The hover reveals here do communicate (they show what the feature does next), but
   they are also there to delight. The exemption stays confined to the sealed landing directory
   (R2).
2. **Principle 1, "no pure `#FFFFFF`".** The x.ai light pass (67cb739) set the light page to
   white. The landing consumes tokens and inherits that; it does not introduce any raw white.
   Reconciling the guideline is the theme pass's job, not this FS's.
3. **"`h1` is always coral".** The hero headline renders at `foreground` with a coral underline on
   "fire" (§Design decisions, derived). The coral moment survives; it moves from the glyphs to the
   underline.
4. **"Typography: Merriweather".** The guideline still names Merriweather; the app ships Lora via
   `next/font` in `client/src/app/layout.tsx`. The landing inherits Lora and sets no font.
5. **Glossary vs. badge copy.** The badge reads "New · Day plan with AI moves ↗". `client/CONTEXT.md`
   marks **move** superseded by **entry**. The badge string is locked marketing copy (D4) and
   is used verbatim; spec prose, code identifiers and test names say "entry". *Resolved by D20:
   the new badge ("New · My day, Focus mode and Search ↗") doesn't use the word.*
6. **FireIntelligence™ outside its component.** `client/CONTEXT.md` says the name is only ever
   rendered by the shared `FireIntelligence` component. R13 forbids mocks from importing product
   components. The MY DAY mock therefore draws the name itself, once, with the same raised ™
   markup, from one landing-local constant (R34). The mock is `aria-hidden`, so the name is
   never read out. Captions don't name FireIntelligence at all (R35).
   *Resolved 2026-12-13 by c89fdf9 and recorded by D32: the name has no ™ anywhere in the product,
   so the MY DAY mock draws the plain name from `AI_NAME`, with no raised mark (R73). The rest of
   this tension (the name drawn outside its component, the mock `aria-hidden`) stands.*

## Starting state

Verified against the code at spec time (HEAD 67cb739).

- `client/src/app/page.tsx`: the logged-out branch is `return <LandingTour />`, not gated on
  `isLoading`. Expect no change there beyond what the grid needs (likely none).
- `client/src/components/landing/LandingTour.tsx` renders `ChromeBar`, then `HeroSection`,
  `PlanSection`, `DailySection`, `ReviewSection`, `NudgeSection`, `ReturnSection`.
- `ChromeBar.tsx`: fixed bar, `useScrolledPast(0.8)`, `inert` while hidden; logo + wordmark left,
  `ThemeToggle` + one `CtaLink` right. Imports `@/components/Logo` and `@/components/ThemeToggle`
  (allowed: chrome, not mocks; neither file is edited).
- `CtaLink.tsx`: variants `primary` (`bg-primary`), `outline`, `quiet`; exports `SIGN_UP_HREF`
  (`/auth?tab=signup`) and `SIGN_IN_HREF` (`/auth`).
- `HeroSection.tsx`: `h1` "Fireplace" at `text-5xl md:text-6xl` (coral by the global rule); the
  anchor phrase as a `p`; the description "The whole shape of a project, and the four things
  you're doing about it today. When the day closes, you write down how it actually went."; the
  two CTAs; a "See how a day here runs ↓" hint. Backdrop `EmberGlow`.
- `Section.tsx` wraps content in `RevealOnEnter` (state machine idle → hidden → revealed,
  `animate-riseIn`, `inert` while hidden, fling-past safe, reduced-motion safe).
- `EmberGlow` uses `ParallaxLayer` at `GLOW_SPEED` (0.2). `SplitSection` uses `ParallaxLayer` at
  `ART_SPEED` (0.6) and is used only by the four sections being removed.
- `motion/useMediaQuery.ts` exports `useMediaQuery`, `usePrefersReducedMotion`,
  `REDUCED_MOTION_QUERY`, `WIDE_VIEWPORT_QUERY`. There is no hover-capability query yet.
- `mocks/Mock.tsx` is the mock shell (`data-landing-mock`, `aria-hidden`, `pointer-events-none`,
  `bg-card`). Its doc comment states the "stylized-honest, never replicas" rule that R13
  supersedes. `mocks/content.ts` holds `PLAN_TITLE = 'Learn microservices'` and `GATEWAY_TASK`.
- `client/src/test/mockContract.ts` (`expectMockContract`) asserts every `[data-landing-mock]` is
  `aria-hidden` and contains no `input, button, a, [tabindex], [role]`. Reusable as is.
- Tokens available from the x.ai pass (read only): `bg-action` / `text-action-foreground`,
  `rounded-control` (pill in light, `radius - 2px` in dark), `rounded-tile` (16px light, 8px
  dark), `shadow-tile` (none in light), ivory `--card` (`#f9f8f6`) on a white light page,
  `--secondary` jet (`#0a0a0a`) with white `--secondary-foreground` in both themes, `bg-muted`
  (`#f2f1ef` light). Font scale reaches `text-7xl` (74px) and `text-8xl` (98px).
- The global `h1` rule paints coral at 32px; any `h1` needs explicit size and colour utilities.
- No CSS module exists in the landing directory yet. Tailwind v3 `hover:` is not gated by
  `(hover: hover)`, so the hover contract lives in the CSS module, not in `hover:` utilities.
- Tests are Vitest + Testing Library under jsdom (`npm test`). Dev script uses port 3010; the
  worktree runs on :3011.

### Starting state for the 2026-12-11 amendment

Verified at HEAD 5649e3a; the first pass shipped in 179f5fb.

- The grid lives in `client/src/components/landing/bento/`: `BentoGrid.tsx`, `BentoTile.tsx`,
  `reveal.tsx`, `bento.module.css`, with `BentoGrid.test.tsx` and `BentoTile.test.tsx`.
- `BentoGrid` renders five `BentoTile`s in a `grid-cols-1 md:grid-cols-2 lg:grid-cols-3` grid:
  Plan, Today (`inverted`, `id="today"`), Review, Milestones (`span="lg"`), Calendar
  (`span="md"`).
- `BentoTile` props: `label`, `mock`, `inverted`, `span` (`'md'` → `md:col-span-2 lg:col-span-1`,
  `'lg'` → `lg:col-span-2`), `id`, `className`. No caption. The footer is one row: the label
  (uppercase, `text-muted-foreground`, or `text-secondary-foreground/70` when inverted), a literal
  space, then "Try it →". `REVEAL_MS = 1200`; the module's `--reveal-ms` is 700ms, so a part's
  `delay` has 500ms of room.
- `reveal.tsx` offers the parts mocks reveal with: `RevealFill` (scaleX), `RevealIn` (arrives,
  opacity and a small rise), `RevealSwap` (two pre-rendered states cross-faded) and `RevealGlow`
  (a layer that lights up). Each takes a `delay`.
- `mocks/` holds the five tile mocks; `mocks/tileMocks.test.tsx` runs `expectMockContract` and a
  no-fetch check over a list of them. `mocks/content.ts` holds `PERSONA_NAME`, `PLAN_TITLE`, the
  two milestones, `progressOf`, `DAY_LABEL` ("Tuesday"), `DAY_PLAN` (four entries in two groups,
  "SQL Tools Drill Practice" already ticked), `REVIEW_THREAD`, `PLAN_MILESTONES`, the calendar
  constants, and import-time guards (`entryFor`, `dayStep`, `datedStep`) that throw when a tile
  names work the plan doesn't have.
- The production screens the new mocks are styled after: `FocusUpNext.tsx` with `FocusCurrent`,
  `FocusCounter` and `FocusActions` in `FocusActions.tsx` (eyebrow "Now" in `text-primary`, "k of
  N", the to-do at `text-xl`, its why in italic, three pill actions, an "Up next" label over two
  numbered faded rows, "+ N more"); `MyDay.tsx` and `GROUP_CARD` in `DayPlanRows.tsx` (a "My day"
  heading, "Add to-dos" in `text-primary`, rows under a hairline); `FireIntelligence.tsx` (the name
  with a small raised ™); `ItemSearchBox.tsx` (a search icon and "Search items" placeholder in an
  `h-8` bordered box) and FS-MKX8V R11's `bg-primary/20` row wash; `NotePage.tsx` (the body on
  `bg-note-paper` at `text-note`), `NoteSummaryBlock.tsx` (an "On the card" label over the
  summary) and `NoteComments.tsx` (a "Comments" label, an initial in a `bg-primary/20` circle,
  "Name · time" meta, the body under it).

### Starting state for the second 2026-12-11 amendment

Verified at HEAD 52a94b0; the first amendment shipped (I-XCTMG-9..13 are `done`).

- `BentoGrid.tsx` renders one `Section` holding one `data-bento-grid` grid
  (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`) of nine `BentoTile`s in R30's order, with R35's
  captions inline and the spans of R31 (Milestones `lg`, Calendar `md`, My day `lg`, Search
  `lg`).
- `BentoTile.tsx`: `TileSpan = 'md' | 'lg'`. Layout is the mock (`flex-1`), then the label row
  (`mt-6`), then the caption `p` (`mt-2`). With a caption the link is named by
  `aria-labelledby` (label id + "Try it" id) and described by `aria-describedby` (caption id).
- `HeroSection.tsx`: `ANCHOR_PHRASE` holds the two old lines; `CORAL_WORD = 'fire'` splits line
  2 around the underlined word; `BADGE_COPY` is the old badge; the subhead and the scroll hint
  "See how a day here runs ↓" are inline; the hero CTA reads "Start your plan".
- `ChromeBar.tsx` and `ReturnSection.tsx` each render "Start your plan". The close's `h2` is
  "Tomorrow, the same fire." with the "Plan it, work it, close it honestly…" subhead.
- `Section.tsx` gives each beat `py-24 md:py-32` and a `max-w-5xl` content column in a
  `RevealOnEnter` (`inert` while hidden). Base styles pin `h2` to 24px `foreground`.
- Tests: `LandingTour.test.tsx` reads the page as `[chrome, hero, grid, close]` from `main`'s
  children and checks the tab order through the nine tiles by name; `HeroSection.test.tsx`
  asserts the old badge and CTA names; `BentoGrid.test.tsx` holds a `TILES` table (label,
  caption, span) with `widthAt`/`rowsOf` helpers for the no-orphan check and the R35
  caption-rule check.
- `client/docs/design-guideline.md` line 27: "Anchor phrase (product voice): *"Start your plan
  now. Sit down by the fire."*"; §Voice & Tone gives "Sit down by the fire" as its example of the
  hearth metaphor.

### Starting state for the third 2026-12-11 amendment

Verified at HEAD 6783dad; the second amendment shipped (I-XCTMG-14 and -15 are `done`).

- `mocks/MilestonesTileMock.tsx` renders the plan title, a `RevealSwap` headline ("4 of 14
  milestones" → "14 of 14 milestones" at `LAST_FILL`) and a `data-milestone-track` of 14
  `h-2` segments, each a `RevealFill` from done/total to 1. Open segments carry `FILL_DELAYS`
  (open ones left to right, `STAGGER_MS` 50ms apart: ten open, the last at 450ms); closed ones
  none. The `Mock` is `h-full flex-col justify-between`, a comment still saying it sits beside
  CALENDAR.
- `PLAN_MILESTONES` in `mocks/content.ts` holds the 14 milestones in plan order: four closed,
  Database 1/5, Microservices 6/8, eight not started.
- No test file covers this mock beyond the shared contract check in `mocks/tileMocks.test.tsx`.
  `mocks/shown.ts` is the shared start/end text helper the other mock tests use.

### Starting state for the fourth amendment

Verified at HEAD d5a10ee (origin/main); amendments 1–3 shipped (I-XCTMG-9..16 are `done`).

- **Landing.** `BentoGrid.tsx` renders S1–S3 through one `FeatureSection` (`h2`
  `text-3xl md:text-4xl`, subhead `text-lg`, grid `mt-10 md:mt-12`, `gap-4`) with `THREE_UP` and
  `TWO_UP` grid strings. `BentoTile` puts the mock in a `flex-1` wrapper, the label row `mt-6`
  from it; `TileSpan` is `md | lg | full`. Eleven mock files: the nine tiles' plus `Mock` and
  `shown`.
- **PLAN and SEARCH cards** already have the card body (`rounded-xl bg-foreground/[0.04]`, a meter
  row of `h-1` bar and count, a hairline, step rows) but no head glyphs and no meter chevron; the
  title is `text-base font-medium`.
- **SEARCH's header** is "Items" over a bordered box (`rounded-md border border-border
  bg-background`, `h-8 w-44`); no pills, no view toggle, no cog.
- **MILESTONES**: title, "N of 14 milestones", the `hidden md:grid` list (`content-between`), then a
  `grid` of 14 equal `h-2` segments on the floor.
- **MY DAY**: rows at `space-y-3`; `AI_NAME` is plain "FireIntelligence" and its test asserts no
  `sup` (c89fdf9). No "™" is left under `client/src/components/landing/`.
- **FOCUS MODE**'s `Mock` has no height of its own; its content sits at the top of the `flex-1`
  wrapper, so beside the taller TODAY the slack shows as a band above the label row.
- **Production to follow** (read, never imported):
  - `ChecklistGrid.tsx` card: head row = checkbox, title (`text-base leading-6`, `font-medium`
    with steps), a traced ✦ when traced, the grip, the item menu (`MoreHorizontal`); meter row =
    `ProgressMeter` (bar and `text-sm tabular-nums` count, `text-primary/80` when complete) and a
    `ChevronRight` that turns 90° open; steps under `border-t border-foreground/[0.07]`.
  - `MilestoneRibbon.tsx` (a0f147a): a button line, chevron, a 72px mini ribbon when folded, "C
    of T milestones · D of S steps" at `text-sm text-foreground/50`; unfolded, a `rounded-full`
    `h-2` ribbon whose segments flex by step total with gaps of at most 2px.
  - `Todo.tsx` items header: `h2` "Items" `text-lg font-semibold`; `ItemSearchBox` (glass, 1px
    `bg-foreground/20` rule, a coral rule that draws on focus, `h-8 w-44`); pills All · Notes ·
    Checklist · Drawings N (`text-xs px-2 py-1 rounded-control`, active `bg-muted`, dark
    `bg-amber-500/20 text-amber-400`); the view pill (`rounded-full border border-foreground/10
    p-0.5`, `List` and `LayoutGrid` at `h-6 w-6`, active `bg-primary/15 text-primary`).
  - `DrawingTile.tsx`: `rounded-tile bg-foreground/[0.04] p-2`, a 16:10 thumbnail on `bg-muted`,
    `PenLine` and the title at `text-sm font-semibold`, "Edited …" `text-xs`, a `Paperclip` at
    `-top-2 left-5 text-primary` and "from your board" when clipped, a tilt of -0.6° / 0.5°.
  - `drawing/ui/Toolbar.tsx`: a `rounded-tile border bg-card/95 shadow-tile` bar of 36px buttons
    with 20px lucide glyphs (`MousePointer2`, `Square`, `Circle`, `Minus`, `MoveRight`, `Type`,
    `Pencil`), a divider, `Undo2`, `Redo2`; pressed `bg-primary/15`. `BoardPage` adds Save to plan
    and New board chips bottom right.
  - `globals.css`: `--drawing-paper`, `--drawing-grid`, `--drawing-ink-painted`,
    `--drawing-ink-coral` and the rest, hex, in both themes; `layout.tsx` puts the Hand face on
    `<html>` as `--font-caveat` (not preloaded, `display: swap`).
  - `DayPlanRows.tsx` / `MyDay.tsx` (2a3844f): My day's rows `compact` (`text-sm`, no `leading-6`),
    its list `space-y-2`.

## Requirements

### Structure

**R1** — The landing renders only for unauthenticated visitors at `/`; the signed-in branch is not
modified.

**R2** — All new landing code, including the CSS module that holds the tile keyframes and hover
rules, lives under `client/src/components/landing/` and is imported by nothing outside the
logged-out branch. No file of the x.ai pass is edited (D1).

**R3** — Page order: chrome bar (fixed), hero, bento grid, close. Nothing else. *Amended by R46:
the bento grid becomes three feature sections.*

### Hero

**R4** — The hero, chrome-free, top to bottom:
1. **Eyebrow:** the logo and the "Fireplace" wordmark, small (≈ `text-sm`/`text-base`). Not a
   heading.
2. **Badge:** a pill reading "New · Day plan with AI moves ↗", verbatim. An in-page link to the
   Today tile (`#today` or equivalent); it scrolls there and is keyboard operable.
3. **Headline:** the single `h1`, the anchor phrase verbatim on two lines, "Start your plan now."
   / "Sit down by the fire.", at `text-5xl` or larger on phones and `text-7xl`–`text-8xl` at
   `lg`, colour `foreground`. The word "fire" carries a coral (`primary`) underline. The
   underline is the page's single coral moment.
4. **Subhead:** the existing description, verbatim, at ≈ `text-xl`–`text-2xl`, `muted-foreground`.
5. **CTAs:** two pills: "Start your plan" (solid, `bg-action text-action-foreground`) to
   `/auth?tab=signup`, and "Sign in" (grey, `bg-muted text-foreground`) to `/auth`.
6. The scroll hint "See how a day here runs ↓" may stay, quiet.

The spoken headline keeps a pause between its two halves (the existing `{' '}` before the break).

*Amended by R41: the badge, headline, subhead, solid CTA and scroll hint get new strings. The
structure, sizes, colours, the coral underline on "fire" and the spoken pause stay.*

**R5** — The hero fills about one viewport on desktop and never needs horizontal scroll; at 320px
wide the headline wraps rather than overflowing.

**R6** — The `EmberGlow` backdrop stays behind the hero.

### Chrome bar

**R7** — The chrome bar stays absent over the hero and fades in once the visitor scrolls past it
(existing `useScrolledPast` behaviour, `inert` while hidden). Left: logo + wordmark. Right, in
order: theme toggle, "Sign in" (grey pill, `/auth`), "Start your plan" (solid `--action` pill,
`/auth?tab=signup`), sized like x.ai's (≈ `text-sm`, `px-4 py-2`). No profile menu. *Amended by
R42: the solid pill reads "Start your project".*

### CTAs

**R8** — `CtaLink` gains the two pill variants the hero and bar use: a solid action pill
(`bg-action text-action-foreground rounded-control`) and a grey pill (`bg-muted text-foreground
rounded-control`). Every solid CTA on the page uses `--action`, including the close. No CTA
hardcodes a colour.

### Bento grid

**R9** — Five tiles, in this DOM order: **PLAN**, **TODAY**, **REVIEW**, **MILESTONES**,
**CALENDAR**. They replace `PlanSection`, `DailySection`, `ReviewSection` and `NudgeSection`.
*Amended by R30: nine tiles, these five first.*

**R10** — Layout:
- below `md`: one column, DOM order;
- `md`: two columns in DOM order; CALENDAR (the fifth tile) spans both columns;
- `lg`: row 1 is PLAN, TODAY, REVIEW as three equal tiles; row 2 is MILESTONES spanning two
  columns and CALENDAR one.

*Amended by R31: these two rows stay; two more follow at `md` and `lg`. Amended again by
R47–R49: the tiles split into three sections with their own layouts.*

Visual order always equals DOM order (no `grid-flow-dense`, no `order-*`), so tab order matches
what the eye sees. The grid stays within the page's max container width. No horizontal overflow
at any width.

**R11** — Each tile is one shell (a shared `BentoTile` component) that is:
- a single `next/link` to `/auth?tab=signup` covering the whole tile;
- `rounded-tile`, `bg-card` with a `border-border` hairline, `shadow-tile`;
- laid out with the mock on top, then a footer row with the tile's **label** bottom-left (PLAN,
  TODAY, REVIEW, MILESTONES, CALENDAR, or a short title-case line naming the feature) and
  "Try it →" bottom-right;
- fixed in size between start and end state: the reveal never changes the tile's box or moves
  anything outside it.

*Amended by R32: the footer also carries a caption under the label. Amended by R51: with
`captionAt="top"` the label row and caption sit above the mock.*

**R12** — TODAY is the one inverted tile: `bg-secondary text-secondary-foreground` in both themes,
with its inner colours drawn from `secondary-foreground` at reduced opacity rather than from the
page tokens, which would not read on it. Its footer row follows the same inversion.

### Mocks and content

**R13** — Mocks are hand-coded presentational components styled to look like the production
screens they stand for: the Day plan section's groups and day meter, the milestone cards, the
progress strip, the calendar card. Same tokens, Lora, radii and density as production. They stay
bespoke: no imports from `@/components` product components, no context, no service layer, no
fetch (FS-0003 R17). They stay decorative: wrapped in `Mock` (`data-landing-mock`,
`aria-hidden`), no real inputs, no focusable or role-bearing nodes. `Mock`'s doc comment is
updated to say "styled like production" instead of "stylized-honest".
*Amended by R69–R72: styled after the production components named in §Starting state for the fourth
amendment.*

**R14** — All invented content lives in `mocks/content.ts`, one story:
- persona **Chris Anderson**; plan **Learn microservices**;
- milestone **Database**, 1/5: SQL Tools Drill Basics ✓, SQL Tools Drill Practice, Advanced SQL
  Queries Practice, Migration strategies, Indexes and query plans;
- milestone **Microservices**, 6/8: Saga in microservices ✓, Message Queue benefits ✓, Ordering
  problem review ✓, gRPC connection load balancing ✓, RabbitMQ prefetch ✓, DLQ setup, gRPC
  deadline propagation ✓, Kafka review;
- no personal data beyond the persona's name, no long notes. Every tile that shows a step,
  milestone or count draws it from this file, so start-state counts agree across tiles. `GATEWAY_TASK` is
  removed with the last mock that uses it.

*Amended by R67: the story gains one drawing, `SERVICE_MAP`, and the plan's `PLAN_DRAWINGS`.*

**R15** — Tile content, start state → end state (the end state is what a hover reaches):

| Tile | Start state | Reveal (end state) |
|---|---|---|
| PLAN | Both milestone cards with progress bars; Database at 1/5, Microservices at 6/8; a few items each visible | One open Database step ticks (1/5 → 2/5) and its bar fills to match; further items reveal in the cards |
| TODAY | A Day plan: a few AI-suggested entries drawn from the open steps above, grouped under short labels with rough time estimates, a day meter partly filled | Ticks land on entries one after another; the day meter fills to match |
| REVIEW | End-of-day chat bubbles: Chris's short note on the day and one reply | The next reply slides in |
| MILESTONES | Plan overview (title, "N of 14 milestones") over a 14-segment progress strip, each segment filled to its milestone's progress; Database and Microservices among the 14 at 1/5 and 6/8 | Segments fill one by one (staggered) |
| CALENDAR | A month card with dated items from the plan | One day lights up |

A changing number (1/5 → 2/5, "N of 14") is two pre-rendered labels cross-faded, not a text
change, so the reveal stays transform/opacity only.

*Amended by R33: four more rows, for FOCUS MODE, MY DAY, SEARCH and NOTES.*
*Amended by R57–R58 (D27): MILESTONES also lists every milestone between its header and strip,
and each open row fills with its segment.*

### Reveal contract

**R16** — Every reveal animates `transform` and `opacity` only (bars and segments fill by
`scaleX` from the start edge). No layout-triggering property is animated, and no layout is read
per frame.

**R17** — Triggers:
1. **Hover-capable pointer** (`(hover: hover)`): pointer over the tile plays the reveal; pointer
   out returns it to the start state. Lives in the landing CSS module under
   `@media (hover: hover)`.
2. **Keyboard:** `:focus-visible` on the tile link plays the reveal exactly as hover does, on
   every device.
3. **No hover** (`(hover: none)`, touch): the reveal plays **once**, when the tile first scrolls
   into view, and the tile then stays in its end state. A tile scrolled or flung past without an
   intersecting frame lands in its end state too (the `RevealOnEnter` fling rule).
4. **`prefers-reduced-motion: reduce`:** no reveal plays; every tile renders its end state
   statically from first paint after hydration, on every device.

**R18** — The tile's state is exposed as a data attribute on the shell (e.g.
`data-reveal="start|playing|end"` or equivalent), so tests can assert the contract without
computed styles. Server render and no-JS render the start state, fully legible.

**R19** — No content changes as a function of scroll position. No pinning, no scroll hijacking,
no horizontal scroll; page scroll length equals visual length (restates FS-0003 R9).

**R20** — Tile entrance: the grid fades and rises in on enter via the existing `riseIn` (through
`Section`/`RevealOnEnter`). The `fadeIn` keyframe stays unused by the landing. Tile reveal
keyframes, if any, are landing-local in the CSS module. *Amended by R46: each of the three
feature sections rises in on its own.*

**R21** — Depth: the 0.2× ember glow behind the hero and the close stays as FS-0003 R7/R10 define
it. Tiles and their mocks are not parallaxed. `SplitSection` and the `ART_SPEED` layer are removed
with the sections that used them; `ParallaxLayer` stays for the glow.

### Close

**R22** — `ReturnSection` stays the last section, reprising the hearth glow, with its copy
unchanged and scaled up to sit with the new hero (headline ≈ `text-4xl`–`text-6xl`, `foreground`,
not a second coral moment). One solid "Start your plan" (`--action`) plus the quiet "Sign in"
text link (FS-0003 R5). *Amended by R43: new heading and subhead, and the solid CTA reads "Start
your project" (R42). Sizes, colours and the glow stay.*

### Visual, access, behaviour

**R23** — Focus order runs eyebrow-free: badge → hero CTAs → the five tiles in DOM order → close
CTAs, with the chrome bar's controls reachable once it is visible. Each tile link's accessible
name is its label plus "Try it" (the arrow is `aria-hidden`). Mocks inside a tile are announced as
nothing. *Amended by R32 and R30: the caption is the link's accessible description, and the focus
order runs through nine tiles. Amended again by R50: the nine tiles in section order.*

**R24** — Token-only colour (FS-0003 R13): no raw hex, no `rgb(`/`hsl(` literals, no `*-gray-*`,
no `bg-white`/`text-white`/`bg-black` in the landing directory, the CSS module included (it may
use `hsl(var(--token))`). Dark mode at the token layer only.

**R25** — Both themes: light renders the x.ai tokens (white page, ivory tiles, hairlines, flat
tiles); dark renders the warm dark tokens. Mocks are crisp in both, with no blurry raster art.

**R26** — First paint is not gated on auth (FS-0003 R19). The hero and the tiles' start-state
content are in server-rendered markup.

**R27** — Stack conventions from `client/CLAUDE.md`: Tailwind v3, `cn()`, `next/link`, no `any`,
`"use client"` pushed as far down as practical.

### Cleanup

**R28** — Removed: `sections/PlanSection`, `DailySection`, `ReviewSection`, `NudgeSection` and
their tests; `SplitSection`; the mocks only they used (`ChecklistMock`, `PlanCardMock`,
`DailyReviewMock`, `SuggestionMock`, `CheckRow` unless a new mock reuses it); `ART_SPEED`.
Tests for the hero, chrome bar and close are updated to the new contract.

### Verification

**R29** — The final slice runs the client from this worktree on :3011 and captures screenshots
of `/` logged out in light and dark at desktop (≥1280px) and mobile (375px), including one hovered
or focused tile on desktop. Findings go in the PR, not in the repo. *Not re-run for the
2026-12-11 amendment (D19). Amended by R55 for the second amendment: re-run on :3010 by the
orchestrator.*

### More tiles and captions (amendment, 2026-12-11)

**R30** — Nine tiles, in this DOM order: **PLAN**, **TODAY**, **REVIEW**, **MILESTONES**,
**CALENDAR** (R9's five, unchanged), then **FOCUS MODE**, **MY DAY**, **SEARCH**, **NOTES**. Labels
in title case as R11 has them: "Focus mode", "My day", "Search", "Notes". Each new tile is a
`BentoTile` like the others (R11): a link to `/auth?tab=signup`, accessible name its label plus
"Try it". None is inverted; TODAY stays the one inverted tile (R12) and keeps `id="today"`. The
hero, chrome bar and close do not change. Focus order runs badge → hero CTAs → the nine tiles in
DOM order → close CTAs. *Amended by R46–R50: the nine tiles keep their labels, links and names but
are ordered by section (S1 Plan, Milestones, Search, Calendar; S2 Today, Focus mode, My day; S3
Review, Notes).* *Amended by R61: S4 adds Drawing board and Plan drawings.*

**R31** — Layout, every cell filled, no orphan cell:
- below `md`: one column, DOM order;
- `md` (2 columns): PLAN · TODAY / REVIEW · MILESTONES / CALENDAR (spans both) / FOCUS MODE · MY
  DAY / SEARCH · NOTES;
- `lg` (3 columns): PLAN · TODAY · REVIEW / MILESTONES (2) · CALENDAR / FOCUS MODE · MY DAY (2) /
  SEARCH (2) · NOTES.

Spans use `BentoTile`'s existing values: MILESTONES `lg`, CALENDAR `md` (both unchanged), MY DAY
`lg`, SEARCH `lg`; FOCUS MODE and NOTES take none. `lg` spans two columns at `lg` and one at `md`,
so the `md` rows above fall out of DOM order alone. Still no `grid-flow-dense` and no `order-*`
(R10). *Superseded by R47–R50: per-section layouts; the no-orphan and DOM-order rules carry
over.*

**R32** — **Captions.** `BentoTile` takes an optional `caption` (a string). When given:
- it renders in the footer **under the label row** (label left, "Try it →" right, as R11 has
  them), on its own line across the full footer width, so "Try it →" never squeezes it;
- sentence case, `text-sm`, `text-muted-foreground`; on the inverted tile,
  `text-secondary-foreground/70`. Wraps freely; never clamped, truncated or hidden at any width;
- it is the tile link's **accessible description** (`aria-describedby`). The accessible name stays
  the label plus "Try it" (R23): the caption must not leak into the name;
- it is in the server-rendered markup;
- it is static: no reveal moves it, and the tile's box is still fixed between start and end
  (R11).

*Amended by R51: "under the label row" still holds, but the label row and caption together sit
above the mock when `captionAt="top"`.*

Without `caption`, the footer renders exactly as before. All nine tiles in `BentoGrid` pass one.
Captions live beside their labels in `BentoGrid.tsx`, not in `mocks/content.ts`: they are copy
about the product, not the invented story.

**R33** — New tile content, start state → end state, in the R15 format:

| Tile | Start state | Reveal (end state) |
|---|---|---|
| FOCUS MODE | The **Up next** focus style on the TODAY tile's plan: the eyebrow "Now" and the counter "2 of 4"; the current to-do "Advanced SQL Queries Practice" with its milestone name (Database) above it and its reason as the why in italic below; the three actions drawn as pills ("Done for today", "Done for good", "Skip for now →"); an "Up next" label over two numbered, faded rows: "DLQ setup", "Kafka review" | The current to-do ticks; it leaves and "DLQ setup" slides up into its place with its milestone and why; the counter cross-fades to "3 of 4"; the Up next list now holds "Kafka review" alone |
| MY DAY | Two lists side by side, each with its own heading: **FireIntelligence™**'s Day plan entries (the `DAY_PLAN` steps, quieter, with day ticks as TODAY starts them) and a **My day** card styled after `GROUP_CARD` with its "My day" heading, a quiet "+ Add to-dos", and two picked entries: "DLQ setup", "Migration strategies". My day rows carry no reason and no minutes | A third picked entry, "Indexes and query plans", drops into My day at the end of its list |
| SEARCH | The Items header's search box, empty, with its search icon and "Search items" placeholder; under it the Microservices milestone card (title, 6/8 and its bar, its steps, trimmed to fit as PLAN trims) | The query "grpc" types out in the box, a character at a time, the placeholder gone with the first one; then the two matching steps ("gRPC connection load balancing", "gRPC deadline propagation") light up with the match wash (`bg-primary/20`, row-level). The card itself carries no wash |
| NOTES | A note under Microservices: its body on note paper (`bg-note-paper`, `text-note` or a scaled-down equivalent), then the "On the card" label over its summary, then the "Comments" label with the space for one comment held | A comment from a plan member slides in under "Comments": the member's initial in a `bg-primary/20` circle, "Sam · just now" as its meta, and the comment text |

Every changed thing is pre-rendered and revealed with the `reveal.tsx` parts (R15's rule): a
count or a to-do that changes is a `RevealSwap`, an arriving entry or comment a `RevealIn`, a wash
a `RevealGlow`-style layer behind the row. The typed query is pre-rendered too: its characters
arrive by **opacity alone**, staggered, never by a width, a text change or a rise that reads as
bouncing. A new part, if one is needed for that, goes in `reveal.tsx` and `bento.module.css` and
keeps to R16.

*Amended by R69: the SEARCH card takes the new anatomy; by R71: SEARCH's header becomes the items
toolbar; by R72–R73: MY DAY's rows tighten and its name carries no ™.*

**R34** — New content in `mocks/content.ts`, one story with R14 and agreeing with the other
tiles:
- **Focus queue.** Read from `DAY_PLAN`, not typed: the queue is its unticked entries in plan
  order; the counter is "k of N", N the entries in `DAY_PLAN` and k the ticked ones plus one.
  With today's `DAY_PLAN` that is "2 of 4" at start and "3 of 4" at end. The eyebrow is "Now"
  (FS-BQ6GA R43: one or more ticked). The why is the entry's `reason`.
- **My day.** Two entries at start and one picked on reveal, each named by step and checked at
  import to be an **open** step of the plan (an `entryFor`-style guard that throws otherwise).
  Proposed: start "DLQ setup", "Migration strategies"; picked "Indexes and query plans". The
  FireIntelligence side reads `DAY_PLAN`. The name "FireIntelligence" is one constant here; the
  mock adds the raised ™ (§Known tensions 6). *Amended by R73: no ™; the mock draws the plain
  name.*
- **Search.** `SEARCH_QUERY = 'grpc'`. The matching steps are **computed** from the plan's step
  labels (case-insensitive substring, as FS-MKX8V's exact match reads), never listed by hand. A
  guard throws at import if the query matches nothing, or matches a step outside Microservices
  (the tile shows only that card).
- **Note.** A note under Microservices, with a short body (≤ 140 characters: R14 forbids long
  notes), a summary shorter than the body (≤ 60 characters), and one member comment that fits a
  review bubble's limit (`REVIEW_BUBBLE_MAX_CHARS`). Guards throw at import past those limits.
  The member is an invented **first name only**, never a full name, never the persona. Proposed:
  body "Retry three times, then park the message on the DLQ. Alert on queue depth, not on every
  failure."; summary "Three retries, then the DLQ. Alert on depth."; comment from "Sam": "We set
  the retry cap per queue. Worth doing here too."; its time "just now" (relative, so the page
  never dates itself).
- Nothing in this file is copied from the owner's notes, FS scoping text or real plans.
  Start-state counts stay as R14 has them: the note is never counted, and no new tile changes a
  step's `done`.

**R35** — **Caption rule.** Each caption:
- is one sentence, at most 70 characters, ending in a full stop;
- says what the feature does for the visitor, concretely, in plain words a person would say;
- is true of the shipped feature: nothing it doesn't do, and nothing implying a model runs on its
  own (ADR-0019: generation happens only when the user asks);
- uses the client glossary's words where it names a thing, and does not name FireIntelligence;
- carries no marketing tells: no em or en dashes, no exclamation or question marks, no
  "seamless", "effortless", "unlock", "supercharge", "powerful", "smart", "AI-powered",
  "journey", "level up", "game-changer", "never … again", no superlatives, no "just", no
  three-item lists.

Captions (unslopped by the owner, 2026-12-11; a later edit within this rule needs no FS
change):

| Tile | Caption | Chars |
|---|---|---|
| PLAN | Break a big goal into milestones, then tick off the steps. | 58 |
| TODAY | Ask for a day plan and get a short list of what to do. | 54 |
| REVIEW | Close the day with a few lines on what got done and what slipped. | 65 |
| MILESTONES | See how far the whole plan has come, one bar per milestone. | 59 |
| CALENDAR | Put dates on steps and see the month ahead. | 43 |
| FOCUS MODE | Work one to-do at a time, with the next two lined up below. | 59 |
| MY DAY | Pick your own to-dos for the day, or let the AI pick them. | 58 |
| SEARCH | Type a few letters and every matching step lights up. | 53 |
| NOTES | Write notes with a short summary, and let people on the plan comment. | 69 |

*Table superseded by R44 (D21). The rule above stands.*

**R36** — **Reveal contract.** The four new tiles keep R16 and R17 exactly: transform and opacity
only, hover and `:focus-visible`, once on touch, a static end state under reduced motion, the
state on `data-reveal` (R18). No new tile adds its own trigger, timer or media query: the shell
owns them. Every part finishes inside `REVEAL_MS`: no `delay` exceeds `REVEAL_MS` minus
`--reveal-ms` (500ms today), the type-out and the wash after it included.

**R37** — **Mocks styled like production** (R13), after the components named in §Starting state
for the amendment: same tokens, radii, type sizes (scaled down where the tile needs it) and
density. Bespoke, no imports from `@/components` product components, no context, no fetch. Inside
`Mock`, `aria-hidden`; no real `input`, `button` or link: the search box, the pills and "+ Add
to-dos" are drawn with non-interactive elements. Token-only colour (R24): the coral in these mocks
is the production coral (the "Now" eyebrow, "+ Add to-dos", the wash, the avatar circle), drawn
from `primary`.

*Amended by R69–R72: the components to follow are now those of §Starting state for the fourth
amendment.*

**R38** — **Size holds.** No new tile's box changes between start and end: the empty search box
is the typed box, the Up next list keeps its second row's space, My day holds the picked entry's
row, and NOTES holds the comment's space at start. At 320px every new mock scales down without
clipping its labels; MY DAY stacks its two lists below `lg`, where the tile is one column wide. *Extended by R74 and R76.*

**R39** — **Tests**, in the existing suites' style:
- `tileMocks.test.tsx` covers all nine mocks (mock contract, no providers, no fetch);
- `BentoGrid.test.tsx` holds the nine tiles in R30's order, each a sign-up link named label plus
  "Try it", with R31's spans, every one with a caption;
- `BentoTile.test.tsx`: with a caption the link's accessible name is unchanged and its accessible
  description is the caption; without one there is no description;
- a caption-rule test over the nine: one sentence, ≤ 70 characters, ends in a full stop, no `—`,
  `–`, `!` or `?`;
- each new mock's content agrees with `content.ts` (the Focus counter and queue, My day's picked
  steps, the computed search matches, the note's member comment), and the content guards throw on
  bad input.

*Amended by R54: the grid test checks the three sections' order, spans, placement and no-orphan
rows.*

**R40** — Nothing is removed by the amendment. `BentoTile`'s existing props keep their meaning.
*Still holds for the second amendment: `span` gains `full` and the tile gains `captionAt`; no
existing value changes meaning.*

### Wording, three sections, checkerboard (second amendment, 2026-12-11)

All strings below are verbatim and use straight apostrophes (U+0027). In JSX `&apos;` is fine:
it renders U+0027.

**R41** — **Hero wording** (D20). R4's structure, sizes and colours stay; its strings become:
1. **Badge:** "New · My day, Focus mode and Search ↗". Still an in-page link to `#today`, the
   Today tile, now in S2 (R48).
2. **Headline (`h1`):** line 1 "Get the most out of today." and line 2 "It's cozy by the fire.",
   with the spoken pause between them (`{' '}` before the break). The coral underline stays on
   the word "fire" in line 2, and stays the page's one coral moment.
3. **Subhead:** "Learning something new, or building the project you've been dreaming about?
   Fireplace shows you the whole road and the next few steps on it."
4. **Solid CTA:** "Start your project" (R42). "Sign in" unchanged.
5. **Scroll hint:** "How a day here goes ↓".

The code comments that call this copy "locked (D4)" point at D20 instead.

**R42** — **Primary CTA label.** Every solid sign-up CTA reads "Start your project": the hero's,
the chrome bar's and the close's. Targets, variants and sizes are unchanged (R7, R8, R22). "Sign
in" is unchanged everywhere. The chrome bar still fits logo, theme toggle and both pills on one
line at 320px with no horizontal scroll and no wrapped label; if the longer label doesn't fit, the
bar's sub-`sm` padding tightens further (inside `ChromeBar.tsx`), never by dropping a control.

**R43** — **Close wording.** `ReturnSection`'s `h2` reads "Come back tomorrow. The fire's still
lit." and its subhead "Every day adds a little to the thing you're making. Your milestones fill
in, so you can watch it grow." Sizes, colours, the glow and the CTA pair stay (R22). Not a second
coral moment: "fire's" carries no underline.

**R44** — **Captions** (D21), replacing R35's table. R35's rule still applies to every one.

| Tile | Caption | Chars |
|---|---|---|
| Plan | Turn the dream into milestones you can actually finish. | 55 |
| Today | Ask for a day plan and get the few steps that move it forward. | 62 |
| Review | Close the day with a few lines on what got done and what slipped. | 65 |
| Milestones | Watch the project come together, one bar per milestone. | 55 |
| Calendar | Put dates on steps and see the month ahead. | 43 |
| Focus mode | Work one to-do at a time, with the next two lined up below. | 59 |
| My day | Pick your own to-dos for the day, or let the AI pick them. | 58 |
| Search | Type a few letters and every matching step lights up. | 53 |
| Notes | Write notes with a short summary, and let people on the plan comment. | 69 |

Review, Calendar, Focus mode, My day, Search and Notes keep their current text; Plan, Today and
Milestones change. Captions stay in `BentoGrid.tsx` beside their labels (R32).

**R45** — **Design guideline** (D22). In `client/docs/design-guideline.md`, the anchor phrase line
reads *"Get the most out of today. It's cozy by the fire."*, and §Voice & Tone's example of the
hearth metaphor quotes "It's cozy by the fire" in place of "Sit down by the fire". Nothing else in
that doc changes; reconciling it with the x.ai pass stays out of scope.

**R46** — **Page structure.** Page order: chrome bar (fixed), hero, **S1**, **S2**, **S3**, close.
Nothing else (replaces R3). Each feature section is its own `Section`, so each rises in with
`riseIn` and is `inert` while hidden, like every other beat (R20). Each opens with:
- a heading, an `h2`, in `text-foreground` with explicit size utilities (base styles pin `h2` to
  24px), never coral: the hero's underline stays the page's one coral moment;
- a one-line subhead under it, `text-muted-foreground`;
- then its grid, with the same gap as today.

All three share one heading treatment. Sections use `Section`'s vertical rhythm unchanged, so
the page reads as several beats to scroll through, not one block. Headings and subheads are in
server-rendered markup and are not focusable.

*Amended by R60: S4 follows S3 and shares this treatment.*

**R47** — **S1, "The whole road."** Subhead: "Your project laid out start to finish, and how far
you've come." Tiles in this DOM order: **Plan**, **Milestones** (`span="lg"`), **Search**
(`span="lg"`), **Calendar** (no span; it loses its old `md` span). Grid `grid-cols-1
md:grid-cols-2 lg:grid-cols-3`. Rows:
- `lg`: Plan · Milestones (2) / Search (2) · Calendar;
- `md`: Plan · Milestones / Search · Calendar;
- below `md`: one column, DOM order.

**R48** — **S2, "Then just today."** Subhead: "A short list for today, worked one to-do at a
time." Tiles in this DOM order: **Today** (inverted, keeps `id="today"` and `scroll-mt-28`, R12),
**Focus mode**, **My day** (`span="full"`, R53). Grid `grid-cols-1 md:grid-cols-2`: two columns
from `md` up, never three. Rows from `md` up: Today · Focus mode / My day (both columns). Below
`md`: one column, DOM order.

**R49** — **S3, "When the day's done."** Subhead: "Write down how it went, and talk it over with
the people on your plan." Tiles in this DOM order: **Review**, **Notes**, no spans. Grid
`grid-cols-1 md:grid-cols-2`. One row from `md` up: Review · Notes. Below `md`: one column.

**R50** — **Order and cells.** In every section, at `md` and at `lg`, every row is full: no empty
cell. Visual order equals DOM order: no `grid-flow-dense`, no `order-*` (R10). Focus order runs
badge → hero CTAs → S1 (Plan, Milestones, Search, Calendar) → S2 (Today, Focus mode, My day) →
S3 (Review, Notes) → close CTAs, with the chrome bar's controls reachable once it is visible.
Each tile keeps its link, its name (label plus "Try it") and its caption as description. *Amended by R63: S4
(Drawing board, Plan drawings) comes before the close CTAs.*

**R51** — **`captionAt`** (D24). `BentoTile` takes `captionAt?: 'top' | 'bottom'`, default
`'bottom'`.
- `'bottom'`: exactly today's layout: mock, then the label row, then the caption.
- `'top'`: the label row (label left, "Try it →" right), then the caption, then the mock. The
  spacing mirrors `'bottom'` (the gap that sat above the label row now sits below the caption).
- In both, the link's accessible name stays label plus "Try it" and its description the caption
  (R23, R32); the mock stays `aria-hidden`; the tile's box is fixed between start and end (R11);
  no reveal moves the label row or the caption.
- Placement is readable in the DOM (for `'top'`, the label and caption precede the
  `[data-landing-mock]` in document order), so tests need no computed styles.

**R52** — **Checkerboard placement**, fixed per tile in `BentoGrid.tsx` so neighbours differ
across and down at `md` and `lg`:

| Section | Tile | `captionAt` |
|---|---|---|
| S1 | Plan | `top` |
| S1 | Milestones | `bottom` |
| S1 | Search | `bottom` |
| S1 | Calendar | `top` |
| S2 | Today | `top` |
| S2 | Focus mode | `bottom` |
| S2 | My day | `top` |
| S3 | Review | `bottom` |
| S3 | Notes | `top` |

*Extended by R63: S4's two rows.*

**R53** — **Span `full`.** `TileSpan` gains `'full'`, class `md:col-span-2` and nothing else: both
columns from `md` up in a 2-column grid. Used by My day only. `'md'` and `'lg'` keep their classes
and meaning (R40), even though no tile now uses `'md'`.

**R54** — **Tests**, in the existing suites' style:
- `HeroSection.test.tsx`, `ChromeBar.test.tsx`, `ReturnSection.test.tsx`: the R41–R43 strings,
  verbatim, including the badge's name and `#today` target, the `h1`'s two lines with "fire"
  underlined, and "Start your project" pointing at `/auth?tab=signup`; no "Start your plan" left
  on the page;
- `BentoGrid.test.tsx`: three sections in order, each with its `h2` and subhead; each section's
  tiles in R47–R49's order with their spans, R44's captions and R52's `captionAt`; no orphan
  cell per section at `md` and `lg` (the existing `widthAt`/`rowsOf` helpers, run per section
  with that section's column count); the R35 caption rule over all nine;
- `BentoTile.test.tsx`: `captionAt="top"` puts the label and caption before the mock in document
  order, `'bottom'` and the default after it; the name and description are the same in both;
  `span="full"` renders `md:col-span-2` alone;
- `LandingTour.test.tsx`: page order chrome, hero, S1, S2, S3, close, and the R50 tab order.

**R55** — **Verification** (D25, amends R29). After the last slice merges, the orchestrator runs
the client on `http://localhost:3010` (`npm run dev` in `client/`) and captures `/` logged out in
light and dark at desktop (1280px) and phone (375px). It checks: no orphan cell in any section,
captions placed per R52, hover (and focus) reveals still playing on desktop, nothing clipped or
overflowing at 375px (the chrome bar included). Findings go in the PR or the run report, not in
the repo. No issue slice carries this. *Re-run by R79 for the fourth amendment.*

**R56** — **Unchanged** (D26). Mocks, `mocks/content.ts`, the persona, the reveal contract (R16,
R17, R18, R36) and every tile's start and end state stay as they are. Nothing outside
`client/src/components/landing/**`, landing tests, `client/docs/design-guideline.md` and this FS
changes. *Amended by D27: the MILESTONES mock's content changes (R57–R58).* *Amended by D31 and D28: the mocks
follow the current product (R69–R72) and S4 adds two (R64–R66).*

### MILESTONES lists every milestone (third amendment, 2026-12-11)

**R57** — **MILESTONES content** (D27, amends R15's row). Top to bottom the mock shows:
1. **Header**, unchanged: the plan title over "N of 14 milestones".
2. **Milestone list**: one row per entry of `PLAN_MILESTONES`, all 14, in plan order. A row
   holds the milestone's title, a small progress bar filled to done/total, and a "done/total"
   count in `tabular-nums`. Styled like the PLAN mock's cards (R37): the bar is an `h-1`
   `rounded-full` track in `bg-foreground/[0.08]` with a `bg-primary` fill, the count in the
   cards' muted `text-foreground/45`, titles at `text-sm`. A **closed** milestone (done equals
   total) has its title muted; an **open** one has it in `text-foreground`. Tokens only (R24).
3. **Strip**, unchanged, on the mock's floor.

Layout: **from `md` up only.** Below `md` the list is not rendered visibly (`hidden md:grid` on
the list container; the mock is decorative and `aria-hidden`, so nothing is lost to assistive
tech) and the tile is header and strip, as before this amendment. Reason: below `md` the tiles
stack and the tile sizes to its content, so there is no empty band to fill, and a one-column
list of 14 rows made the tile about 1000px tall on a 375px phone. From `md`, two columns read in
plan order down the first column and then the second (`grid-flow-col` with the row count derived
from the list's length, half of it rounded up). The list takes the space between header and strip, so the mock fills its tile
without a large empty band when the row is taller than the list (the PLAN tile beside it sets
the row at `md` and `lg`). Long titles truncate on one line rather than wrap.

*Amended by R70: the header gains the ribbon line, and the strip, as the step ribbon, moves up under
it; the list stays from `md` and runs to the floor.*

**R58** — **MILESTONES reveal** (D27). R16–R18 and R36 hold. On reveal:
- each open row's bar fills from done/total to full (`RevealFill`), with the **same delay** as
  that milestone's strip segment (`FILL_DELAYS`);
- at that same delay the row's count cross-fades from "done/total" to "total/total"
  (`RevealSwap`), so the end state agrees with the header's "14 of 14 milestones";
- closed rows have no reveal part: a full static bar and a fixed count;
- titles don't change.

No new delay: the last is still the strip's (450ms), inside `REVEAL_MS` with the module's
`--reveal-ms`. Transform and opacity only. The tile's box is the same at start and end (R11,
R38): the swapped counts share one cell sized to the larger label.

**R59** — **Tests**, in the existing mock suites' style (`mocks/MilestonesTileMock.test.tsx`,
using `shown` from `mocks/shown.ts`):
- the list renders a row for each of the 14 milestones in `PLAN_MILESTONES` order; in the start
  phase each reads "title done/total", in the end phase "title total/total";
- each open row's fill and count carry exactly its strip segment's delay, and its fill runs from
  done/total to 1;
- closed rows contain no `data-reveal-part`;
- the list container carries `hidden md:grid` (and its column classes are `md:`-prefixed), so it
  shows only from `md`; jsdom ignores media queries, so the row and reveal tests above still run;
- the header still reads "4 of 14 milestones" at start and "14 of 14 milestones" at end;
- the shared mock contract (`tileMocks.test.tsx`) still passes.

### Drawing section, the current look, no empty bands (fourth amendment, 2026-12-17)

All strings below are verbatim and use straight apostrophes (U+0027).

**R60** — **Page structure** (D28, amends R46's page order). Page order: chrome bar (fixed), hero,
**S1**, **S2**, **S3**, **S4**, close. Nothing else. S4 is one more `FeatureSection`: its own
`Section`, rising in with `riseIn` and `inert` while hidden, with R46's shared heading and subhead
treatment unchanged.

**R61** — **S4, "Sketch it out."** Subhead: "A board for thinking on paper. Clip what you draw
into a plan, right beside its steps." Grid `grid-cols-1 md:grid-cols-2 lg:grid-cols-3`, the same
string as S1. Tiles in this DOM order:
1. **Drawing board** (`span="lg"`, `captionAt="bottom"`), mock per R64–R65;
2. **Plan drawings** (no span, `captionAt="top"`), mock per R66.

Rows: `lg` Drawing board (2) · Plan drawings; `md` Drawing board · Plan drawings; below `md` one
column, DOM order. Neither tile is inverted; neither carries an `id`. Each is a `BentoTile` like
every other (R11): a link to `/auth?tab=signup`, named its label plus "Try it", described by its
caption.

**R62** — **S4 captions**, beside their labels in `BentoGrid.tsx` (R32), each passing R35's rule:

| Tile | Caption | Chars |
|---|---|---|
| Drawing board | Draw boxes and arrows to work an idea out. | 42 |
| Plan drawings | Clip a drawing into a plan, right next to its steps. | 52 |

The Drawing board caption is the locked "Draw boxes, arrows and notes to work an idea out." less
its three-item list, which R35 bans; see D28. R44's nine captions don't change.

**R63** — **Order, cells and checkerboard** (amends R50, extends R52). R50 holds for S4: every row
full at `md` and `lg`, visual order equals DOM order, no `grid-flow-dense`, no `order-*`. Focus
order runs badge → hero CTAs → S1 (Plan, Milestones, Search, Calendar) → S2 (Today, Focus mode, My
day) → S3 (Review, Notes) → S4 (Drawing board, Plan drawings) → close CTAs. R52's table gains two
rows, and its other nine rows don't change:

| Section | Tile | `captionAt` |
|---|---|---|
| S4 | Drawing board | `bottom` |
| S4 | Plan drawings | `top` |

**R64** — **DRAWING BOARD look** (D29), after `/board` (`BoardPage`, `DrawingEditor`, `Toolbar`),
a size down:
- **Paper.** The mock fills its tile's mock area (`h-full`) with the board's warm paper,
  `var(--drawing-paper)`, under a faint dot grid in `var(--drawing-grid)` (a static
  `radial-gradient` background, in the landing CSS module or inline), rounded inside the tile. The
  `--drawing-*` tokens are hex-valued, so they are read with `var()` and never wrapped in `hsl()`.
  Below `md`, where the tile sizes to its content, the paper keeps a minimum height (about a 16:10
  box of the tile's width) so the diagram reads.
- **Toolbar.** Centred near the top of the paper, floating: a `rounded-tile` bar with a hairline
  border, `bg-card/95` and `shadow-tile`, holding seven tool glyphs (select, rectangle, ellipse,
  line, arrow, text, pen) after lucide's `MousePointer2`, `Square`, `Circle`, `Minus`, `MoveRight`,
  `Type`, `Pencil`, then a thin divider, then undo and redo (`Undo2`, `Redo2`). Each glyph is an
  inline `svg`, `aria-hidden` with the mock, never a `button`. Arrow is pressed (`bg-primary/15`,
  `text-foreground`), statically; the rest are `text-muted-foreground`. The number marks, the style
  panel, the zoom control and the Save to plan / New board chips are left out (D29).
- **Ink.** Shapes stroke in `var(--drawing-ink-painted)` (dark ink on light paper, light ink on
  dark paper, as the canvas paints it), thin, with rounded corners; arrows carry a small head; the
  hand note is set in the Hand face (`var(--font-caveat)`, falling back to the Plain stack) in
  `var(--drawing-ink-coral)`.

**R65** — **DRAWING BOARD content and reveal** (D29), R15's format, drawn as one inline `svg`
diagram that scales with the tile (`viewBox`, aspect kept):

| Tile | Start state | Reveal (end state) |
|---|---|---|
| DRAWING BOARD | The paper and toolbar (R64); the diagram: three boxes "API gateway" → "Plan service" → "Postgres" joined by two arrows, and one hand note near them, "3 retries, then the DLQ" | An arrow from "Plan service" to a fourth box, "Message queue", draws in, then the box arrives: opacity, with at most a small scale or shift, never a stroke-length or path animation |

Every label, the note and the arriving box come from `content.ts` (R67). Nothing on the paper
moves except the arriving arrow and box. The arriving pair is laid out from the start, invisible,
so the tile's box never changes.

**R66** — **PLAN DRAWINGS content and reveal** (D30). The narrow fold of a plan's grid, the way
FS-KP5R3 R72 draws drawings among the cards when the item area is narrow:
1. **Card.** The Microservices milestone card in R69's anatomy: its head, its bar at 6/8, the
   hairline, its first three steps, and a quiet "N more" line for the rest, as SEARCH trims.
2. **Drawing tile**, straight after the card, styled after `DrawingTile`: `rounded-tile`,
   `bg-foreground/[0.04]`, `p-2`; a paper clip glyph (lucide `Paperclip`, `text-primary`) riding
   its top edge; the thumbnail, a 16:10 frame on `var(--drawing-paper)` holding the same diagram
   as R65 drawn small; under it a pen glyph and the drawing's title at `text-sm font-semibold`;
   then "Edited just now" and "Clipped from your board", each `text-xs text-muted-foreground`.
   A slight static tilt, under a degree, as the margin's tiles lean.

| Tile | Start state | Reveal (end state) |
|---|---|---|
| PLAN DRAWINGS | The card; under it an **open slot**: a dashed outline the drawing tile's size, as FS-KP5R3's margin drag shows where a tile will land | The drawing tile drops into the slot from a little above (translate down to rest, opacity in); the slot's dashed outline fades out under it |

The thumbnail shows the diagram's **end state** (four boxes, three arrows, the note): the clip
holds what the board drew. The slot is the tile's own box from the start, so nothing below it
moves and the tile's box never changes.

**R67** — **Drawing content** in `mocks/content.ts`, one story with R14 and R34:
- one drawing, `SERVICE_MAP` (proposed title "Service map"), in Learn microservices, following
  the Microservices milestone in plan order;
- its diagram: the three start boxes in order, the note, and the arriving box with the box its
  arrow leaves from. Proposed as R65 has them;
- **guards** that throw at import: a box label empty or over 16 characters; the note over 28
  characters; two boxes with the same label; the arriving arrow leaving from a box that isn't
  among the start boxes; the milestone it follows not in `PLAN_MILESTONES`;
- `PLAN_DRAWINGS`, the plan's drawings (today just `SERVICE_MAP`), whose length is the SEARCH
  toolbar's Drawings count (R71), so the two tiles agree;
- nothing copied from the owner's real plans or drawings. No step's `done` changes, and drawings
  are never counted in progress (FS-KP5R3).

**R68** — **S4 reveal contract.** R16–R18 and R36 hold exactly: transform and opacity only, hover
and `:focus-visible`, once on touch, a static end state under reduced motion, the state on
`data-reveal`, and no `delay` over `REVEAL_MS` minus `--reveal-ms` (500ms today). The drop is a
`reveal.tsx` part: `RevealIn` with a direction (arriving from above as well as rising from below)
or a new `RevealDrop`, keyframes in `bento.module.css`. No mock adds its own trigger, timer or
media query.

**R69** — **The milestone card** (D31), in every mock that draws one: PLAN (both cards), SEARCH
(the Microservices card) and PLAN DRAWINGS (R66). After `ChecklistGrid`'s card and
`ProgressMeter`, top to bottom:
1. **Head row:** the checkbox, then the title (`text-base leading-6`, `font-medium` when the card
   has steps), then, at the right, two small quiet glyphs drawn inline and `aria-hidden` (the
   live card's small mark and its expand / actions glyph, `text-foreground/35`, about 14px).
2. **Meter row:** the thin bar (`h-1`, `rounded-full`, `bg-foreground/[0.08]` track, `bg-primary`
   fill), the "done/total" count in `text-sm tabular-nums text-foreground/45` (`text-primary/80`
   when done equals total), and a chevron at the row's end, turned open (the card is unfolded).
3. **Hairline**, `border-t border-foreground/[0.07]`, then the **step rows**, each a checkbox and
   its label at `text-sm leading-5`, done ones struck and muted.

The card itself is `rounded-xl bg-foreground/[0.04] px-4 py-4`. Each tile's content and reveal
stay as they are (PLAN: a tick, 1/5 → 2/5 and arriving steps; SEARCH: the type-out and the wash).
The new glyphs and the chevron never animate.

**R70** — **MILESTONES, the step ribbon look** (D31, amends R57's items 1 and 3). Top to bottom:
1. the plan title, as now;
2. **the ribbon line**, after `MilestoneRibbon` unfolded: a chevron turned open, then the
   headline "C of 14 milestones · D of S steps" in `text-sm tabular-nums text-foreground/50`, C the
   closed milestones and D of S the task steps done of all, summed from `PLAN_MILESTONES`, never
   typed (today "4 of 14 milestones · 24 of 64 steps");
3. **the ribbon** right under it (it no longer sits on the mock's floor): one continuous
   `rounded-full` `h-2` bar of 14 segments, each as wide as its milestone's step total
   (`flex: total`) with production's small gaps, each filled to done/total;
4. **the list** (R57, D27), from `md` only, taking the rest of the tile down to its floor.

Reveal (R58 holds): each open segment fills and its list row with it at its `FILL_DELAYS` delay;
at the last one the headline cross-fades to "14 of 14 milestones · 64 of 64 steps" (both halves
swap together). Below `md` the tile is title, ribbon line and ribbon.

**R71** — **SEARCH, the items toolbar** (D31, amends R33's SEARCH row). The header becomes the
Items toolbar, after `Todo`'s items header and `ItemSearchBox`:
- "Items" (`text-lg font-semibold`) on the left; on the right, wrapping as production's
  `flex-wrap` does: the **search field**, then the **filter pills**, the **view toggle** and a
  **settings cog**;
- the search field is a glass and the placeholder over a plain 1px rule (`bg-foreground/20`)
  across its width, `h-8 w-44`, no border and no box. On reveal the coral rule draws over the
  neutral one from the left (`scaleX`, at delay 0) and the glass turns coral (cross-faded); the
  query then types out and the wash follows, as R33 has them;
- the pills, `text-xs`, `rounded-control`: **All** (active: a warm tint from tokens, e.g.
  `bg-primary/15 text-primary`, or `bg-muted` in light), **Notes**, **Checklist**, **Drawings N**
  (N from `PLAN_DRAWINGS`, R67, its count at reduced opacity), the others at `opacity-60`.
  Production's `dark:bg-amber-*` is a palette colour, so the mock draws its look from tokens
  (R24);
- the view toggle: a `rounded-full` hairline pill holding the list and grid glyphs, grid active
  (`bg-primary/15 text-primary`), list `text-foreground/40`; the cog `text-foreground/40`.

All drawn with `span`s and inline `svg`s (R37). The card under it is R69's.

**R72** — **MY DAY, compact rows** (D31), after commit 2a3844f: the My day card's list tightens to
`space-y-2`, and its rows' step text stays `text-sm` with no `leading-6`; the FireIntelligence
side's rows match the same density. Its content, its picked entry and its reveal don't change.

**R73** — **No ™** (D32). No mock, caption, heading or string under
`client/src/components/landing/` contains "™" or a `<sup>` mark beside "FireIntelligence". The
MY DAY mock draws the plain name from `AI_NAME`. Already true since c89fdf9; the slice keeps a
test that pins it across every mock.

**R74** — **No empty band** (D33). At `md` and `lg`, in every section, no tile shows a large empty
band between its mock and its label row (or, with `captionAt="top"`, between its mock and the
tile's floor). A mock whose tile is set taller than its content by a neighbour fills the height:
it renders `h-full` as a column, and its own content takes the slack (a list spreading, a block
on the floor, a paper filling), never a stretched shape or a bigger font.
- **FOCUS MODE** (beside TODAY in S2) is the known case: the counter, the current to-do and the
  actions stay at the top, and **Up next** sits on the mock's floor (`mt-auto`), so the slack falls
  inside the mock between the actions and the queue rather than under it. TODAY is not shrunk.
- The slice checks every row of S1–S4 at 768 and 1280 and fixes any other tile the same way
  (CALENDAR beside SEARCH and NOTES beside REVIEW are the ones to look at).

**R75** — **Section rhythm** (D33). S1–S4 use the one `FeatureSection`: the same `h2` size, the
same subhead, the same `mt-10 md:mt-12` before the grid, the same `gap-4`, and `Section`'s own
`py-24 md:py-32` between beats. No section overrides any of them.

**R76** — **Size holds** (R11, R38). No new or restyled tile's box changes between start and end.
At 320px every mock scales down without clipping: the board toolbar's nine glyphs fit the paper's
width (glyphs about 14px, buttons about 24px), the items toolbar wraps rather than overflows, the
pills never squeeze the search field below its width, and the drawing tile's title wraps.

**R77** — **Tests for the restyle**, in the existing suites' style:
- the PLAN, SEARCH and (later) PLAN DRAWINGS cards each render R69's head glyphs, meter chevron,
  hairline and step rows; PLAN's and SEARCH's start and end text is unchanged (`shown`);
- `MilestonesTileMock.test.tsx`: the headline reads "4 of 14 milestones · 24 of 64 steps" at
  start and "14 of 14 milestones · 64 of 64 steps" at end, computed from `PLAN_MILESTONES`; the
  ribbon precedes the list in document order; each segment's `flex` grow equals its total; R59's
  other checks still pass;
- `SearchTileMock.test.tsx`: the toolbar renders "Items", the placeholder, the pills All, Notes,
  Checklist and "Drawings N" with N equal to `PLAN_DRAWINGS.length`, and no `input`, `button` or
  `[role]` (the mock contract); the coral rule is a `RevealFill` at delay 0;
- `MyDayTileMock.test.tsx`: the list's `space-y-2`;
- one test over every mock in `tileMocks.test.tsx`: no "™" in its text and no `sup`;
- `FocusTileMock.test.tsx`: the mock is `h-full` as a column and Up next carries `mt-auto`.

**R78** — **Tests for S4**, in the existing suites' style:
- `BentoGrid.test.tsx`: four sections in order, S4 with its `h2` and subhead, its two tiles in
  order with R61's span, R62's captions and R63's `captionAt`; no orphan cell in S4 at `md` (2
  columns) or `lg` (3); the R35 caption rule over all eleven;
- `LandingTour.test.tsx`: page order chrome, hero, S1, S2, S3, S4, close, and R63's tab order;
- `DrawingBoardTileMock.test.tsx` and `PlanDrawingsTileMock.test.tsx`: start and end text
  (`shown`), the box labels and note from `content.ts`, the arriving box and arrow only in the end
  phase, the drawing tile only in the end phase with the open slot in the start phase, "Clipped
  from your board" and the title; every part's delay within the R36 limit;
- `content.ts` guards throw on each bad input R67 names;
- `tileMocks.test.tsx` covers all eleven mocks (mock contract, no providers, no fetch); neither
  new mock imports from `@/components` or `@/drawing`.

**R79** — **Verification** (D35, re-runs R55). After the last slice merges, the orchestrator runs
the client on a dev server and captures `/` logged out in light and dark at 1280 and 375. It
checks R55's list for all four sections, plus: no empty band in any tile at 1280 (R74), the S4
rows and captions per R61–R63, the board's paper and ink readable in both themes, and nothing
clipping at 375 (the board toolbar and the items toolbar included). Findings go in the PR or the
run report. No issue slice carries this.

**R80** — **Unchanged** (D35). The hero, chrome bar and close; R44's nine captions; every tile's
story, start and end state apart from the look R69–R72 name; the persona and the counts of R14
and R34; the reveal contract. Bounds are D1/D18's: `client/src/components/landing/**` and landing
tests (with `client/src/test/mockContract.ts`), and this FS. `client/docs/design-guideline.md` is
not touched this time. Mocks still never import product components, from `@/components` or
`@/drawing`.

## User Stories

1. As a first-time visitor, I want the first screen to say what Fireplace is in a few huge words,
   so that I get it before I scroll.
2. As a first-time visitor, I want the hero to feel clean and confident, so that the product
   reads as serious rather than as a side project.
3. As a first-time visitor, I want the hero to still feel warm, so that "sit down by the fire"
   isn't contradicted by a cold page.
4. As a first-time visitor, I want a clear "Start your plan" button in the hero, so that I can
   act the moment I'm convinced.
5. As a returning visitor with an account, I want "Sign in" visible in the hero, so that I don't
   have to hunt for it.
6. As a visitor, I want the "New" badge to take me to the Day plan, so that the newest feature is
   one click away.
7. As a visitor, I want to see the product's main features side by side, so that I can scan them
   in one glance instead of scrolling through a story.
8. As a visitor, I want each tile to look like the real screen, so that I know what I'd actually
   be using.
9. As a visitor, I want to hover a tile and see it do something, a box ticking or a bar filling,
   so that I feel how the feature works.
10. As a visitor, I want the plan tile to show milestones with real-looking steps, so that I see
    plans are more than a to-do list.
11. As a visitor, I want the Today tile to show an AI-picked list for the day, so that I see the
    AI does the boring part of deciding.
12. As a visitor, I want the Today tile to stand out, so that I notice the headline feature.
13. As a visitor, I want the review tile to show a short end-of-day exchange, so that I know the
    product expects reflection.
14. As a visitor, I want the milestones tile to show progress across a whole plan, so that I see
    the long arc, not just today.
15. As a visitor, I want the calendar tile to show dated work, so that I know plans can carry
    dates.
16. As a visitor, I want every tile to tell the same story about one person and one plan, so that
    the features read as one product.
17. As a visitor, I want to click any tile to start, so that interest turns into sign-up with no
    dead end.
18. As a keyboard visitor, I want tabbing onto a tile to play the same reveal as hovering, so that
    I don't miss what mouse users see.
19. As a keyboard visitor, I want the tab order to follow the grid as I see it, so that focus
    never jumps around.
20. As a phone visitor, I want the tiles stacked in one column, so that nothing is cramped or
    scrolls sideways.
21. As a phone visitor, I want each tile to play its reveal once as I scroll to it, so that I get
    the "show more" without a hover.
22. As a tablet visitor, I want two columns, so that the space is used without squeezing the
    mocks.
23. As a visitor with reduced motion on, I want every tile already showing its end state, so that
    I get the content without the animation.
24. As a screen-reader user, I want each tile announced as a link with its feature name and "Try
    it", so that I'm not read a list of fake checkboxes.
25. As a visitor, I want the top bar to appear only after the hero, so that the first impression
    is uncluttered.
26. As a visitor partway down, I want "Sign in" and "Start your plan" in the top bar, so that I
    can act without scrolling back.
27. As a visitor, I want to switch theme from the landing, so that I see it in the mode I use.
28. As a dark-mode visitor, I want the landing as warm as the app's dark theme, so that the theme
    isn't an afterthought.
29. As a light-mode visitor, I want the landing to match the app's new light look, so that signing
    up doesn't land me somewhere that looks different.
30. As a visitor at the end of the page, I want one clear closing call to action, so that the page
    ends on a decision, not a list.
31. As a visitor on a slow connection, I want the hero and tile content readable before any
    script runs, so that the page is useful immediately.
32. As a search crawler, I want the headline, subhead and tile labels in the markup, so that the
    landing is indexable.
33. As a maintainer, I want the landing still sealed in its own directory, so that a product
    refactor can't break it and its motion can't leak into the app.
34. As a maintainer, I want all invented content in one file, so that changing the persona or a
    step updates every tile at once.
35. As a maintainer, I want one tile shell that owns the hover, focus, touch and reduced-motion
    rules, so that a new tile inherits them instead of reimplementing them.
36. As a designer, I want the landing built only from tokens, so that a palette change updates it
    for free.

Added by the 2026-12-11 amendment:

37. As a visitor, I want each tile to say in one plain line what it does for me, so that I don't
    have to decode a one-word label.
38. As a visitor, I want the captions to sound like a person wrote them, so that the page reads
    as honest rather than as a pitch.
39. As a visitor, I want to see Focus mode take me through the day one to-do at a time, so that I
    know the app helps me start, not only plan.
40. As a visitor, I want to see the next to-do slide in when one is done, so that I feel the pace
    Focus mode sets.
41. As a visitor, I want to see that I can build my own day beside the AI's, so that I know I'm
    not stuck with what it picked.
42. As a visitor, I want to see a to-do I picked land in My day, so that I understand picking is
    one click.
43. As a visitor, I want to see a search light up the matching steps, so that I know a big plan
    stays findable.
44. As a visitor, I want to see a note with a short summary, so that I know long notes stay
    readable on the plan.
45. As a visitor, I want to see someone else comment on a note, so that I know a plan can be
    shared and worked on together.
46. As a visitor, I want the new tiles to tell the same Chris-and-microservices story, so that
    nine tiles still read as one product.
47. As a keyboard visitor, I want tab order to run through all nine tiles as I see them, so that
    focus never jumps.
48. As a screen-reader user, I want the caption read as the tile's description, after its name, so
    that the link name stays short and the detail is still there.
49. As a phone visitor, I want the four new tiles to play once as I reach them, like the first
    five, so that touch gets the same "show more".
50. As a visitor with reduced motion on, I want the new tiles already in their end state, so that
    I see the finished picture without motion.
51. As a tablet or desktop visitor, I want the grid to have no gaps, so that the page looks
    finished.
52. As the owner, I want the captions to follow a written rule, so that I can unslop or rewrite
    them later without reopening the spec.
53. As a maintainer, I want the new tiles' counts and matches derived from `content.ts`, so that
    a change to the story can't leave one tile disagreeing with another.

Added by the second 2026-12-11 amendment:

54. As someone learning a new thing, I want the hero to speak to me, so that I see the product is
    for learning as much as for projects.
55. As someone with a project I've been putting off, I want the hero to name it, so that I picture
    my own project here.
56. As a first-time visitor, I want the headline to say what a day here gives me, so that I know
    what I get before I scroll.
57. As a visitor, I want the main button to say "Start your project", so that I know clicking it
    starts the thing I care about, not an abstract plan.
58. As a visitor, I want the features grouped into a few short beats with their own headings, so
    that the page tells a day rather than listing tiles.
59. As a visitor, I want the first beat to show the whole project, so that I see the long view
    before the daily one.
60. As a visitor, I want the second beat to show only today's few to-dos, so that I see the app
    narrows the day down for me.
61. As a visitor, I want the last beat to show closing the day and talking it over, so that I see
    where reflection and sharing fit.
62. As a visitor, I want each section to have room around it, so that I take in one beat before
    the next.
63. As a visitor, I want captions to sit above some mocks and below others, so that the grid reads
    as a layout, not a table.
64. As a keyboard visitor, I want tab order to follow the sections top to bottom, so that focus
    never jumps between beats.
65. As a screen-reader user, I want each section's heading in the page outline, so that I can
    jump between beats.
66. As a screen-reader user, I want a tile named and described the same whether its caption sits
    above or below, so that placement doesn't change what I hear.
67. As a tablet or desktop visitor, I want every section's grid to have no gaps, so that the page
    looks finished.
68. As a visitor at the end, I want the close to invite me back tomorrow, so that the page ends on
    the habit, not a pitch.
69. As a phone visitor, I want the top bar's buttons to fit on one line, so that the longer
    "Start your project" never pushes anything off screen.
70. As a designer, I want the design guideline to carry the same product voice as the page, so
    that the two don't disagree.
71. As the owner, I want the result checked on the dev server in both themes at desktop and phone
    width, so that I see what I picked is what shipped.

Added by the third 2026-12-11 amendment:

72. As a visitor, I want the Milestones tile to name every milestone of the plan, so that I see
    what the whole road is made of, not just how many pieces it has.
73. As a visitor, I want to see at a glance which milestones are done and which are still ahead,
    so that the progress reads without counting segments.
74. As a visitor, I want each open milestone to fill as its strip segment does, so that the list
    and the strip tell one story.
75. As a desktop visitor, I want the Milestones tile as full as the Plan tile beside it, so that
    the first section doesn't look half-finished.
76. As a phone visitor, I want the Milestones tile kept to its header and strip, so that one
    decorative tile doesn't take a screen and a half of scrolling.

Added by the fourth amendment, 2026-12-17:

77. As a visitor, I want to see that Fireplace has a drawing board, so that I know I can think
    on paper here, not only in lists.
78. As a visitor, I want the board tile to look like the real board, dotted paper and its
    toolbar, so that I know what I'd be drawing on.
79. As a visitor, I want to see an arrow and a box appear on the board, so that I feel how a
    diagram grows.
80. As a visitor, I want to see a drawing sitting in a plan beside its milestone, so that I see
    sketches and steps live together.
81. As a visitor, I want the clipped drawing to be the same diagram as on the board, so that the
    two tiles tell one story.
82. As a visitor, I want "Clipped from your board" on the drawing, so that I get where it came
    from without reading a manual.
83. As a visitor, I want the milestone cards on the landing to look like the ones in the app, so
    that what I sign up for matches what I saw.
84. As a visitor, I want the search tile to show the real items toolbar with its filters, so that
    I see search and filters work together.
85. As a visitor, I want the Milestones tile to read like the app's step ribbon, so that the
    numbers I see there are the ones I'll see in my plan.
86. As a tablet or desktop visitor, I want no tile to look half-empty beside its neighbour, so
    that the page looks finished.
87. As a visitor, I want all four sections spaced the same, so that the page reads as one rhythm.
88. As a keyboard visitor, I want the drawing section's tiles in the tab order after the day's
    done, so that focus follows the page.
89. As a phone visitor, I want the board and the items toolbar to fit my screen, so that nothing
    is cut off.
90. As a visitor with reduced motion on, I want the drawing tiles in their end state, so that I
    see the finished diagram and the clipped drawing without motion.
91. As a maintainer, I want the diagram's words and the drawing count in `content.ts` with
    guards, so that the board, the clip and the Drawings pill can't disagree.

## Acceptance Criteria

- [ ] Logged out, `/` renders chrome bar, hero, a grid of exactly five tiles (PLAN, TODAY, REVIEW,
      MILESTONES, CALENDAR, in that DOM order) and the close; nothing else. *(Amended: nine
      tiles, see the amendment's criteria below.)*
- [ ] The four old story sections, their tests, `SplitSection`, `ART_SPEED` and the mocks only
      they used are gone.
- [ ] The hero shows the eyebrow logo + wordmark, the badge "New · Day plan with AI moves ↗", the
      `h1` "Start your plan now. Sit down by the fire." on two lines, the existing description
      verbatim, and the two pill CTAs. *(Amended: R41's strings, see the second amendment's
      criteria.)*
- [ ] The `h1` renders at ≥74px (`text-7xl`) at `lg` and ≥50px below `md`, in `foreground`, with a
      coral underline on "fire"; there is exactly one `h1` on the page.
- [ ] The badge is an in-page link to the Today tile and is keyboard operable.
- [ ] Hero "Start your plan" uses `bg-action`; hero "Sign in" uses `bg-muted`; both are
      `rounded-control`.
- [ ] No chrome bar at scroll 0; after the hero it shows logo, theme toggle, "Sign in" and "Start
      your plan" (in that order on the right), and no profile menu. *(Amended: "Start your
      project", R42.)*
- [ ] Every tile is a single link to `/auth?tab=signup` with an accessible name of its label plus
      "Try it", a label bottom-left and "Try it →" bottom-right.
- [ ] Tiles use `rounded-tile`, `bg-card`, `border-border`; TODAY uses `bg-secondary
      text-secondary-foreground` in both themes.
- [ ] At `lg`: PLAN, TODAY, REVIEW share row 1 equally; MILESTONES spans two columns and CALENDAR
      one in row 2. At `md`: two columns, CALENDAR spans both. Below `md`: one column.
      *(Amended: per-section layouts, R47–R49.)*
- [ ] Visual order equals DOM order at every breakpoint; tab order runs badge, hero CTAs, the five
      tiles, the close CTAs. *(Amended: the nine tiles. Amended again: in section order, R50.)*
- [ ] No horizontal overflow from 320px to 2560px wide, in both themes.
- [ ] PLAN shows Database 1/5 and Microservices 6/8 with the R14 steps; MILESTONES shows a
      14-segment strip with "N of 14 milestones"; start-state counts agree across tiles and come from
      `mocks/content.ts`.
- [ ] Hover (on a hover-capable pointer) and `:focus-visible` each move a tile from start to end
      state; leaving returns it to start.
- [ ] With `(hover: none)`, each tile plays once on first entering the viewport and stays in its
      end state; a tile flung past without an intersecting frame is in its end state.
- [ ] Under `prefers-reduced-motion: reduce`, every tile shows its end state statically and no
      reveal animation runs.
- [ ] The tile's state is readable from a data attribute; server render and no-JS show the start
      state with all content legible.
- [ ] A tile's box does not change size between start and end state.
- [ ] The landing's CSS module animates only `transform` and `opacity`; `grep` finds no animated
      `width`, `height`, `top`, `left`, `margin` or `padding` in it.
- [ ] Tile reveal keyframes and hover rules live only in the landing CSS module; `globals.css`,
      `tailwind.config.js` and the other x.ai-pass files are unmodified (`git diff --stat` shows
      no change to them).
- [ ] `grep` over `client/src/components/landing/` finds no raw hex, no `rgb(`/`hsl(` literal
      other than `hsl(var(--…))`, no `*-gray-*`, no `bg-white`/`text-white`/`bg-black`.
- [ ] `expectMockContract` passes for every tile; no mock imports a product component from
      `@/components`, consumes context, or fetches.
- [ ] The close keeps its copy, is larger, shows one `--action` "Start your plan" plus a quiet
      "Sign in" link, and reprises the ember glow. *(Amended: R43's copy and "Start your
      project".)*
- [ ] The headline, subhead, tile labels and tile copy are in server-rendered markup.
- [ ] Screenshots on :3011 in light and dark, at desktop and 375px mobile, including a hovered or
      focused tile on desktop, are attached to the PR. *(Amended: the second amendment's pass runs
      on :3010, R55.)*
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `client/`.

### Amendment, 2026-12-11

- [ ] The grid holds exactly nine tiles in R30's DOM order: Plan, Today, Review, Milestones,
      Calendar, Focus mode, My day, Search, Notes. Each is a sign-up link named its label plus
      "Try it". *(Amended: nine tiles across three sections, R47–R49.)*
- [ ] At `lg` the rows are PLAN · TODAY · REVIEW / MILESTONES (2) · CALENDAR / FOCUS MODE · MY DAY
      (2) / SEARCH (2) · NOTES; at `md` PLAN · TODAY / REVIEW · MILESTONES / CALENDAR (2) / FOCUS
      MODE · MY DAY / SEARCH · NOTES; below `md` one column. No empty cell at any breakpoint, no
      `grid-flow-dense`, no `order-*`. *(Superseded by R47–R50.)*
- [ ] Every tile shows a caption on its own line under the label row. The link's accessible name
      is still label plus "Try it", and its accessible description is the caption. *(Amended:
      label row and caption above the mock where `captionAt="top"`, R51.)*
- [ ] `BentoTile` without a caption renders no caption element and no description.
- [ ] Each caption is one sentence of at most 70 characters ending in a full stop, with no `—`,
      `–`, `!` or `?`, and none of R35's banned words. Captions are in server-rendered markup.
- [ ] FOCUS MODE starts at "Now", "2 of 4", current to-do "Advanced SQL Queries Practice", Up next
      "DLQ setup" and "Kafka review"; its end state is "3 of 4", current "DLQ setup", Up next
      "Kafka review". Queue and counter are derived from `DAY_PLAN`.
- [ ] MY DAY shows FireIntelligence™'s list from `DAY_PLAN` beside a My day card with two picked
      entries; its end state adds "Indexes and query plans" to My day. Every My day entry is an
      open step of the plan, checked at import. *(Amended: no ™, R73.)*
- [ ] SEARCH starts with an empty "Search items" box over the Microservices card at 6/8; its end
      state shows "grpc" in the box and the match wash on exactly the steps the query matches,
      computed from `content.ts`.
- [ ] NOTES shows a note body on note paper, "On the card" with its summary and a "Comments"
      label; its end state adds one comment from an invented first-name member with "just now".
      The body, summary and comment are within R34's limits, checked at import.
- [ ] The new tiles honour R16–R18 and R36: transform/opacity only, hover, `:focus-visible`, once
      on touch, static end state under reduced motion, every part's delay within
      `REVEAL_MS` − `--reveal-ms`.
- [ ] No new tile's box changes size between start and end; nothing clips at 320px.
- [ ] `expectMockContract` and the no-fetch check pass for all nine mocks; no new mock imports a
      product component, consumes context or fetches.
- [ ] Start-state counts still agree across tiles (Database 1/5, Microservices 6/8).
- [ ] No file outside the landing directory, landing tests and this FS changes. *(Amended:
      plus `client/docs/design-guideline.md`, D22.)*
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `client/` after each slice.

### Amendment 2, 2026-12-11

- [ ] The hero shows the badge "New · My day, Focus mode and Search ↗" linking to `#today`, the
      `h1` "Get the most out of today." / "It's cozy by the fire." with the coral underline on
      "fire" only, R41's subhead and the scroll hint "How a day here goes ↓", all verbatim with
      straight apostrophes.
- [ ] Every solid sign-up CTA (hero, chrome bar, close) reads "Start your project" and targets
      `/auth?tab=signup`; "Start your plan" appears nowhere on the page; "Sign in" is unchanged.
- [ ] At 320px the chrome bar shows logo, toggle and both pills on one line with no wrapped label
      and no horizontal scroll.
- [ ] The close's `h2` reads "Come back tomorrow. The fire's still lit." over R43's subhead, with
      no coral on it.
- [ ] All nine captions match R44 verbatim and pass R35's rule.
- [ ] `client/docs/design-guideline.md` names "Get the most out of today. It's cozy by the fire."
      as the anchor phrase and quotes "It's cozy by the fire" in §Voice & Tone; no other line of
      it changes.
- [ ] Logged out, `/` renders chrome bar, hero, S1, S2, S3 and the close, in that order; each
      feature section is a `Section` that rises in, with an `h2` in `foreground` and a muted
      subhead per R47–R49. The page has one `h1` and the hero underline is its only coral text
      decoration. *(Amended: S4, R60.)*
- [ ] S1 holds Plan, Milestones (`lg`), Search (`lg`), Calendar (no span), in that order, at 1 / 2
      / 3 columns; rows at `lg` Plan · Milestones (2) / Search (2) · Calendar, at `md` Plan ·
      Milestones / Search · Calendar.
- [ ] S2 holds Today (inverted, `id="today"`, `scroll-mt-28`), Focus mode, My day (`full`), at 1 /
      2 columns, never 3; from `md`: Today · Focus mode / My day across both.
- [ ] S3 holds Review and Notes at 1 / 2 columns, one row from `md`.
- [ ] No section has an empty cell at `md` or `lg`; no `grid-flow-dense`, no `order-*`.
- [ ] Tab order runs badge, hero CTAs, Plan, Milestones, Search, Calendar, Today, Focus mode, My
      day, Review, Notes, close CTAs. Headings are not tab stops. *(Amended: R63.)*
- [ ] `BentoTile` with `captionAt="top"` renders the label row and caption before the mock; with
      `'bottom'` or no value, after it; the accessible name and description are identical either
      way.
- [ ] Each tile's `captionAt` matches R52.
- [ ] `TileSpan` has `'full'` → `md:col-span-2`; `'md'` and `'lg'` keep their classes.
- [ ] Mocks, `mocks/content.ts` and the reveal contract are unchanged (`git diff` shows no change
      under `mocks/`, in `reveal.tsx` or in `bento.module.css` beyond what `captionAt` needs, if
      anything). *(Amended: R69–R72.)*
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `client/` after each slice.
- [ ] Verified per R55 on :3010 (light and dark, 1280 and 375): no orphan cells, captions per R52,
      hover reveals play, nothing clips at 375px. Run by the orchestrator, not an issue slice.

### Amendment 3, 2026-12-11

- [ ] MILESTONES shows, top to bottom, the header, a list of all 14 milestones in
      `PLAN_MILESTONES` order, and the 14-segment strip on the mock's floor. *(Amended: the
      ribbon sits under the header, R70.)*
- [ ] Each row shows its title, an `h-1` bar (`bg-foreground/[0.08]` track, `bg-primary` fill)
      filled to done/total, and a tabular "done/total"; closed rows' titles are muted, open rows'
      in `text-foreground`. Tokens only.
- [ ] The list is hidden below `md` (the tile is header and strip there); from `md`, two columns,
      reading down the first column and then the second.
- [ ] Beside PLAN at `md` and `lg` the list fills the space between header and strip; no large
      empty band.
- [ ] On reveal each open row's bar fills to full and its count cross-fades to total/total at its
      strip segment's delay; closed rows have no reveal part; the header ends at "14 of 14
      milestones". Transform and opacity only; no delay beyond the existing 450ms; the tile's box
      is unchanged between start and end.
- [ ] The mock stays `aria-hidden`, inert and free of product imports (`expectMockContract`).
- [ ] R59's tests pass; `npm test`, `npm run lint` and a type check pass in `client/`.

### Amendment 4, 2026-12-17

- [ ] Logged out, `/` renders chrome bar, hero, S1, S2, S3, S4 and the close, in that order. S4
      is a `FeatureSection` with the `h2` "Sketch it out." and R61's subhead, in the same
      treatment and spacing as S1–S3.
- [ ] S4 holds Drawing board (`lg`, `captionAt="bottom"`) then Plan drawings (no span,
      `captionAt="top"`), at 1 / 2 / 3 columns; rows at `lg` Drawing board (2) · Plan drawings,
      at `md` Drawing board · Plan drawings; no empty cell; no `grid-flow-dense`, no `order-*`.
- [ ] Both S4 captions match R62 verbatim and pass R35's rule; all eleven captions pass it.
- [ ] Tab order runs badge, hero CTAs, the nine tiles of S1–S3 as before, Drawing board, Plan
      drawings, close CTAs.
- [ ] DRAWING BOARD shows dotted paper from `--drawing-*` tokens, the centred toolbar of seven
      tool glyphs, a divider, undo and redo (Arrow pressed), and the diagram "API gateway" →
      "Plan service" → "Postgres" with the hand note; its end state adds the arrow and the
      "Message queue" box. Readable in light and dark.
- [ ] PLAN DRAWINGS shows the Microservices card (R69) over an open slot; its end state has the
      drawing tile in the slot with the paper clip, the diagram's end state as thumbnail, its
      title, "Edited just now" and "Clipped from your board".
- [ ] The diagram's words, the drawing's title and `PLAN_DRAWINGS` come from `content.ts`, whose
      guards throw on R67's bad inputs; SEARCH's Drawings count equals `PLAN_DRAWINGS.length`.
- [ ] PLAN, SEARCH and PLAN DRAWINGS cards show R69's head glyphs, meter chevron, hairline and
      step rows; PLAN's tick and SEARCH's type-out and wash play as before.
- [ ] MILESTONES shows the title, the ribbon line "4 of 14 milestones · 24 of 64 steps" over a
      continuous step-weighted ribbon, then (from `md`) the list down to the floor; its end
      state reads "14 of 14 milestones · 64 of 64 steps".
- [ ] SEARCH shows the items toolbar: "Items", the underlined search field, All (active),
      Notes, Checklist, Drawings 1, the view toggle with grid active, the cog; the coral rule
      draws, then "grpc" types out and the matches wash.
- [ ] MY DAY's list uses the tighter rows; no "™" or `sup` appears in any mock.
- [ ] At `md` and `lg` no tile shows a large empty band between its mock and its label row;
      FOCUS MODE's Up next sits on its floor beside TODAY; TODAY's size is unchanged.
- [ ] Every new reveal is transform and opacity only, within `REVEAL_MS` − `--reveal-ms`, with
      a static end state under reduced motion; no tile's box changes between start and end.
- [ ] At 320px nothing clips: the board toolbar fits, the items toolbar wraps, the drawing
      tile's title wraps.
- [ ] `expectMockContract` and the no-fetch check pass for all eleven mocks; no mock imports from
      `@/components` or `@/drawing`; token-only colour (R24).
- [ ] No file outside `client/src/components/landing/**`, landing tests and this FS changes.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/` after each slice.
- [ ] Verified per R79 by the orchestrator (light and dark, 1280 and 375), not an issue slice.

## Edge States

| Condition | Expected |
|---|---|
| **Auth still resolving** | Hero and grid paint immediately; nothing waits on `isLoading`. |
| **Authenticated visitor at `/`** | Signed-in home replaces the landing once auth resolves; a brief hero flash is accepted (FS-0003 R19). |
| **JS disabled / pre-hydration** | All copy, tiles and CTAs present and usable in the start state; hover still works on desktop because it is CSS. Touch visitors see the start state. |
| **Touch device** | No hover state ever sticks; each tile plays once on entering view, then rests in its end state. A tap on a tile navigates to sign-up; it does not first "hover". |
| **Hybrid device (touch screen + mouse)** | Follows `(hover: hover)` as the browser reports it; `:focus-visible` works either way. |
| **Reduced motion, any device** | End state, static, from hydration on. |
| **Reduced motion toggled mid-visit** | Tiles snap to end state; nothing is left mid-animation or hidden. |
| **Fast hover across several tiles** | Each tile animates independently and returns to start on leave; no tile is left stuck between states. |
| **Keyboard focus then mouse hover elsewhere** | The focused tile stays revealed while focused; the hovered one reveals too. |
| **Rapid scroll / fling to bottom** | Grid and close render at rest; touch tiles skipped past are in their end state. |
| **Back-navigation from `/auth`** | Page restores coherently; already-entered content at rest; touch tiles that already played stay in end state, or replay once. Never hidden. |
| **Theme toggled while a tile is revealed** | Colours swap in place; reveal state is kept; no replay. |
| **Narrow phone (320px)** | Headline wraps to more lines; no overflow; tiles stack, mocks scale down without clipping their labels. |
| **Very wide viewport** | Grid stays at the container's max width, centred; the glow scales without seams. |
| **200% zoom** | Layout falls back toward fewer columns; nothing clips; no horizontal scroll. |
| **Badge clicked under reduced motion** | Jumps to the Today tile without smooth scroll. |
| **Print / reader mode** | Copy degrades to readable text; mocks may print in their start state. |
| **Caption on a 320px phone** | Wraps to as many lines as it needs under the label row; never clamped; "Try it →" keeps its place on the label row. |
| **Caption on the inverted tile** | Drawn from `secondary-foreground` at reduced opacity, like TODAY's label; readable in both themes. |
| **Screen reader on a tile** | Hears the link's name (label, "Try it"), then the caption as its description; never the mock. |
| **SEARCH under reduced motion** | The full query sits in the box and the matched rows are washed, statically; no character-by-character arrival. |
| **SEARCH mid type-out, pointer leaves** | Returns to the empty box with the placeholder, like any tile leaving its reveal; no half-typed query sticks. |
| **FOCUS MODE and TODAY both revealed** | Each tells its own moment of the same Tuesday; neither reads the other's state. Start-state counts agree. |
| **MY DAY on a one-column tile** | The two lists stack, FireIntelligence's first; the picked entry still drops into My day without changing the tile's box. |
| **NOTES with JS off** | The note and its summary are legible; the comment is not shown (start state). |
| **A new tile's mock grows past its row** | The row grows to its tallest tile; tiles in a row stay equal height and no cell is left empty. |
| **Badge clicked (second amendment)** | Jumps to the Today tile, now first in S2; `scroll-mt-28` still clears the chrome bar. If S2 hasn't risen in yet it rises in on arrival, as any `Section` does; never left hidden. |
| **Rapid scroll past all three sections** | Each section's `RevealOnEnter` fling rule lands it at rest; none stays hidden or `inert`. |
| **Chrome bar at 320px with "Start your project"** | Logo, toggle and both pills on one line; pills don't wrap or shrink their labels; no horizontal scroll (R42). |
| **`captionAt="top"` on the inverted tile (Today)** | Label row and caption keep TODAY's inverted colours (R12, R32), just above the mock. |
| **`captionAt="top"` and a long caption at 320px** | The caption wraps above the mock; the mock gets the rest of the tile; nothing clips. |
| **Neighbouring tiles in a row with captions on opposite edges** | Tiles stay equal height; each mock fills its tile's remaining space (`flex-1`); the label rows sit at opposite edges by design. |
| **One column (below `md`)** | Sections stack S1, S2, S3, each tile in DOM order; captions keep their per-tile `captionAt` even where two `'bottom'` tiles meet (derived: the checkerboard is defined at `md` and `lg`). |
| **S2 at `lg`** | Still two columns: Today and Focus mode each take half the container, My day all of it. No third column, no orphan. |
| **Screen reader moving by heading** | Hears the `h1`, then "The whole road.", "Then just today.", "When the day's done.", then the close's `h2`. |
| **JS off (second amendment)** | All headings, subheads, captions and tiles are present in their start state, in section order. |
| **MILESTONES below `md`** | The list is hidden; the tile is header and strip, sized to its content as before amendment 3; nothing clips at 320px. |
| **MILESTONES at `md`, half the section's width** | Two columns of seven; a long title truncates with an ellipsis rather than pushing its bar or count out. |
| **MILESTONES row taller than the list** | The list's rows spread over the space between header and strip; the strip stays on the floor. *(Amended: the ribbon sits at the top and the list runs to the floor, R70.)* |
| **MILESTONES under reduced motion** | Static end state: every bar full, every count total/total, the header "14 of 14 milestones". |
| **MILESTONES, pointer leaves mid-reveal** | Bars, counts and the header return to start together, as every reveal part does. |
| **S4 at `lg`** | Drawing board takes two columns, Plan drawings one; the row's height is the taller tile's, and the board's paper fills its mock area to match (R64, R74). |
| **S4 at `md`** | Drawing board and Plan drawings side by side, one column each; the board's paper fills its height. |
| **S4 below `md`** | Drawing board, then Plan drawings, one column; the paper keeps its minimum height; the drawing tile follows the card. |
| **Board toolbar at 320px** | Nine glyphs and the divider fit inside the paper's width; they never wrap or clip (R76). |
| **Hand face not loaded yet** | The note shows in the Plain stack and swaps to Hand when the face arrives (`display: swap`); the note's box is sized to hold either. |
| **Board in dark theme** | Dark warm paper, light ink, coral note: the tokens' dark values, as the canvas paints them. |
| **PLAN DRAWINGS, pointer leaves mid-drop** | The drawing tile goes back above the slot, invisible, and the slot's outline returns, as every reveal part does. |
| **PLAN DRAWINGS with JS off** | The card and the open slot show (start state); the drawing tile isn't shown. |
| **S4 under reduced motion** | Board with the fourth box and its arrow; the drawing tile sitting in its slot, no outline. Static. |
| **Items toolbar at `md` (SEARCH one column wide)** | The pills and toggle wrap under the search field; the search field keeps `w-44`; nothing overflows the tile. |
| **MILESTONES below `md` after the restyle** | Title, the ribbon line and the ribbon; the list is hidden; the headline may wrap its steps half to a second line whole, as production's does. |
| **A row whose tallest tile changes with theme or font load** | The filling mocks take the slack wherever it ends up; no fixed heights are set to match a neighbour. |
| **Screen reader moving by heading (fourth amendment)** | Hears the `h1`, the three section headings, "Sketch it out.", then the close's `h2`. |

## Out of Scope

- Any backend or HTTP work. No endpoints are added or changed, so there is no `§API surface` and
  ADR-0002 serialize-on-touch does not apply.
- Real data, screenshots, or any fetch on the landing.
- Public feature pages per tile.
- Interactivity beyond navigation and the reveal: no try-before-signup, no local checklist.
- The `/auth` page and the signed-in home.
- Any edit to the x.ai light-theme pass files, including `globals.css`, `tailwind.config.js`,
  `ThemeToggle.tsx` and `utils.ts`. New tokens, if one is ever needed, are that pass's call.
- Reconciling `client/docs/design-guideline.md` with the x.ai pass (white page, Lora,
  non-coral `h1`).
- Rewording the anchor phrase, the description, or the close's copy. *(Superseded by D20: the
  owner reworded all three; R41–R43.)*
- Editing FS-0003. It is shipped and write-once; this FS records the supersession.
- (Amendment) Tiles for Daily reset or Keep the same to-dos, a responsive-layout tile, and
  FS-DF4ZB or FS-0006 features. Reordering or restyling the first five tiles beyond the caption.
  A screenshot verification pass for the amendment (D19). *(Reordering and the verification pass
  are superseded by D23 and D25.)*
- (Second amendment) Any change to a mock, to `mocks/content.ts`, to the persona or to a tile's
  start or end state. Any change to the reveal contract. New tiles, or removing one. The app's
  `<head>` metadata (`client/src/app/layout.tsx`), which is outside the landing. Any other edit to
  `client/docs/design-guideline.md` (Merriweather, white page, coral `h1`). An issue slice for the
  verification pass (the orchestrator runs it, R55).
- (Fourth amendment) The board's style panel, zoom control, paper picker and Save to plan / New
  board chips in the mock; the margin reading (a card with the margin beside it) at any width;
  any change to TODAY, CALENDAR, REVIEW or NOTES beyond a band fix; new hero badge or close
  wording for drawings; editing `client/docs/design-guideline.md` or `client/CONTEXT.md`
  (drawing terms are FS-KP5R3's to route); an issue slice for the verification pass (R79).

### Alternatives rejected

| Alternative | Why rejected |
|---|---|
| Real product screenshots in tiles | Blur at scale, stale on the next UI change, can't follow the theme, can't animate a real tick (D2) |
| Per-tile public feature pages as link targets | None exist (D7) |
| Keeping the four story sections under the grid | The grid replaces them (D5) |
| Tailwind `hover:` utilities for the reveal | Not gated by `(hover: hover)` in Tailwind v3, so touch would get sticky hover states (R17) |
| Parallax on tile art | Hover targets that drift from the pointer feel broken (derived, R21) |
| `grid-flow-dense` to fill the `md` gap | Visual order would diverge from tab order (R10) |
| Interleaving the new tiles among the first five (e.g. FOCUS MODE and MY DAY beside TODAY) | Moves shipped rows and their tests for no gain in reading order (derived, R30) |
| Caption as part of the link's accessible name | Makes every tile's name a sentence long; the description slot is what it is for (R32) |
| Captions in `mocks/content.ts` | That file is the invented story; captions are copy about the product (R32) |
| Narrowing SEARCH's list on reveal (a card leaving) | Changes layout mid-reveal (R16, R38); the tile shows only the matching card from the start |
| One grid of nine with headings placed inside it | Headings would need grid cells or `col-span-full` rows, and the grid would still rise in as one block; three `Section`s give three beats (D23) |
| Reusing span `md` for My day in S2 | `md` is `md:col-span-2 lg:col-span-1`: in S2's 2-column grid My day would be one column at `lg` with an empty cell beside it (R53) |
| Three columns at `lg` in S2 and S3 | Three tiles (S2) or two (S3) can't fill 3-column rows without a wide tile the owner didn't pick; two columns keep every cell full (R48, R49) |
| Captions always under the label row, below the mock | Every label on one edge read as a table; the owner picked the checkerboard (D24) |
| Choosing `captionAt` by position (odd/even) in the grid | Breaks when a tile moves or spans; fixed per tile is what the owner approved (R52) |
| A verification issue slice | The owner wants the orchestrator to verify after the slices land (D25) |
| Filling the empty MILESTONES middle by stretching the strip or enlarging the header | Bigger shapes, still no content; the owner asked for something inside (D27) |
| Row-major two-column milestone list | Reads across, zig-zagging plan order; down one column then the next keeps the road in order (R57) |
| Ticking open MILESTONES rows in a separate stagger from the strip | List and strip would disagree mid-reveal; one delay per milestone keeps them in step (R58) |
| Label "In your plan" for the second S4 tile | A working label, not the product's word; "Plan drawings" is what FS-KP5R3 calls them (D30) |
| Label "Margin sketches" | Names the margin reading, which a one-column tile can't show (D30) |
| The margin reading (card with a margin beside it) in the Plan drawings tile | At one column of a 3-column grid the card and a ~230px margin don't fit; production folds there too (D30, FS-KP5R3 R72) |
| Showing the board's style panel and chips in the mock | Noise at tile size; the toolbar on dotted paper already says "board" (D29) |
| Fixing Focus mode's band by shrinking TODAY or setting equal fixed heights | The owner asked for a nicer layout, not a smaller headline tile; fixed heights break when themes or fonts change (D33) |
| Animating the arrow by stroke length | `stroke-dashoffset` isn't transform or opacity (R16); the arrow arrives by opacity (R65) |
| Importing the board's toolbar or the drawing tile into the mocks | Mocks never import product components (R13, D1) |
