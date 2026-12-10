# FS-XCTMG: Bento landing

> Status: work-order · SPECIFICATION.md: `client` → `## Onboarding` → `- [ ] Feature showcase on the logged-out landing → FS-XCTMG` · Supersedes in part: FS-0003 (see §Relationship to FS-0003) · Amended 2026-12-11: four more tiles and tile captions (D13–D19, R30–R40) · Related FS: FS-BQ6GA, FS-QVWTD, FS-MKX8V, FS-PGG2N, FS-65B3N, FS-12ZMF (the features the new tiles show) · Related ADRs: none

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

Everything shown is still static and invented. No API calls, no real data, nothing interactive
beyond navigation and the hover reveal.

**Visual authority:** `client/docs/design-guideline.md` wins over this document on any appearance
question, except where §Known tensions names a deliberate departure.

Client terms used here (`Day plan`, `entry`, `milestone`, `step`, `progress strip`) are defined in
`client/CONTEXT.md`. "Tile", "bento grid", "end state" and "reveal" are landing layout words only
and are not domain terms.

## Design decisions

All were set as **charter defaults** under an approved `/charter` run and locked by the owner
through the charter's lock preview. None was interviewed in this session.

| # | Decision | Source | Rationale |
|---|---|---|---|
| D1 | **Bounds.** Changes are confined to `client/src/components/landing/**`, the logged-out branch of `client/src/app/page.tsx`, landing tests (including `client/src/test/mockContract.ts`), this FS, and one SPECIFICATION line. No backend, no data fetch, no product component imports in mocks, no edits to the 21 files of the x.ai light-theme pass (commit 67cb739, including `globals.css` and `tailwind.config.js`). Landing-only keyframes and hover rules go in a landing-local CSS module. | charter default | Keeps the marketing surface's blast radius inside the sealed directory, and leaves the theme pass to its own owner. |
| D2 | **Pictures are hand-coded mocks**, not screenshots, styled to look like the production screens. Crisp in both themes, animatable, no personal data. Extends FS-0003 D6/D7. | charter default | Screenshots blur at scale, go stale, can't follow the theme and can't animate a real tick or bar. |
| D3 | **One persona, one plan:** "Chris Anderson", plan "Learn microservices", with the milestone cards "Database" 1/5 and "Microservices" 6/8 (contents in R14). No long personal notes. | charter default | Continuity with `mocks/content.ts`; recognisable, real-looking, ages well. One story across the tiles reads as grounded rather than as five unrelated screenshots. |
| D4 | **Hero: same content at x.ai scale.** Eyebrow logo + wordmark, a pill badge, the two-line anchor phrase as a huge headline with a coral underline on "fire", the existing description as subhead, two pill CTAs. Chrome-free. | charter default | The anchor phrase is documented product voice; the x.ai look is scale and restraint, not new copy. |
| D5 | **Five tiles replace PLAN/DAILY/REVIEW/NUDGE**; RETURN stays as the closing CTA, enlarged. Layout per R10. | charter default | The grid shows more of the product in less scroll; the close still returns to the hearth. |
| D6 | **Hover contract:** transform/opacity only; hover and `:focus-visible` both trigger; no-hover devices play the reveal once on scroll-into-view; `prefers-reduced-motion` shows the end state statically. | charter default | Keyboard and touch visitors get the same "show more"; reduced-motion visitors get the content without the motion. |
| D7 | **Whole tile is a link to sign-up**, labelled "Try it →". | charter default | No public feature pages exist to link to. |
| D8 | **Chrome bar:** hidden over the hero, fades in on scroll; right side is theme toggle + "Sign in" (grey pill) + "Start your plan" (solid pill), x.ai-sized. No profile menu. | charter default | Logged-in users never see the landing, so a profile menu would be dead weight. |
| D9 | **Theme:** light uses the x.ai tokens (white page, ivory tiles, hairlines); dark keeps the current warm dark. CTAs use `--action`. Lora stays. | charter default | The landing should match the light re-theme the app is moving to, without forking dark. |
| D10 | **Responsive:** 1 column on phones, 2 at `md`, full bento at `lg`. No horizontal scroll. | charter default | The bento only reads at width; narrower, tiles stack in story order. |
| D11 | **Verification** in the final slice: dev server on :3011, screenshots in light/dark at desktop/mobile. | charter default | Hover and theme fidelity can't be asserted in jsdom. |
| D12 | **No [HUMAN] or owner-gated slices.** | charter default | This is delegable frontend work with no learning or judgement gate. |
| D13 | **Four more tiles** for features that shipped after the first five: Focus mode, My day, Search, Notes. The grid goes from five tiles to nine, with no orphan cell at `md` (2 columns) or `lg` (3 columns). Visual order stays DOM order. Wide tiles use `BentoTile`'s existing `span`. Layout per R31. | charter default (2026-12-11) | The landing should show what the product does now. Four features had shipped with no tile. |
| D14 | **What each new tile shows.** Focus mode: the **Up next** focus style with the current to-do; on reveal it ticks and the next one slides in (FS-BQ6GA). My day: hand-picked entries beside FireIntelligence's list; on reveal a picked entry drops into My day (FS-QVWTD). Search: a query types out and the matching steps light up with the **match wash** (FS-MKX8V). Notes: a note with its summary; on reveal a plan member's comment slides in, which is how plan sharing gets shown (FS-PGG2N, FS-65B3N, FS-12ZMF). Details per R33. | charter default (2026-12-11) | Each tile plays the one moment that explains its feature, as the first five do. |
| D15 | **Same story.** The new tiles draw from `mocks/content.ts`, with the same persona and plan (R14), and agree with what the other tiles show. Nothing is copied from the owner's personal notes, FS scoping text or real plans. A second person (the plan member) is an invented first name only. | charter default (2026-12-11) | One story across nine tiles still reads as one product. |
| D16 | **Every tile gets a caption**: one line under its label, the old five included. `BentoTile` gains an optional `caption` prop. Captions are written plain and specific, with no marketing tells (R35). The owner runs `/unslop` on them afterwards. | charter default (2026-12-11) | A label alone ("Review") doesn't say what the visitor gets. A plain sentence does. |
| D17 | **Same reveal contract.** The new tiles reveal exactly as the first five do (R16, R17): transform/opacity only, hover and `:focus-visible`, once on touch, a static end state under reduced motion, and done within `BentoTile`'s `REVEAL_MS`. | charter default (2026-12-11) | The shell already owns the contract (story 35). A new tile only supplies a mock. |
| D18 | **Bounds unchanged** (D1). The amendment touches only the landing directory, landing tests and this FS. | charter default (2026-12-11) | Same blast radius as the first pass. |
| D19 | **No verification slice for the amendment.** The owner waived the screenshot pass for this run; R29 is not re-run. Each slice still passes `npm test`, `npm run lint` and `npm run build` in `client/`. | charter default (2026-12-11) | Owner's call for this run. |

Derived while writing (follow from the decisions above; flagged so a reviewer can contest them):

- **H1 colour.** The headline renders at `foreground`, not the global coral `h1`, so the coral
  underline on "fire" can be the page's one coral moment (R4). A coral underline under coral
  text would not read.
- **Parallax scope.** FS-0003's 0.6× art layer belonged to the superseded split sections. Tiles
  are hover targets and do not drift; the 0.2× ember glow behind the hero and the close survives
  (R21).
- **`md` grid.** Two columns in DOM order; the last tile (Calendar) spans both. Visual order
  always equals DOM order (R10).
- **Database's fifth item** is "Indexes and query plans" (D3 left it as "one sensible item").
- **Control radius** comes from `rounded-control`: a pill in light, the dark theme's
  existing corner in dark (D9 keeps dark as it is).

Derived for the 2026-12-11 amendment (same status: contestable):

- **New tiles go after the first five.** DOM order is PLAN, TODAY, REVIEW, MILESTONES, CALENDAR,
  FOCUS MODE, MY DAY, SEARCH, NOTES. The first five keep their places and spans, so the shipped
  rows don't move and the hero badge still lands on TODAY. Rows 3 and 4 at `lg` put the wide
  tile on alternate sides (R31), which keeps the bento from reading as a table.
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
   is used verbatim; spec prose, code identifiers and test names say "entry".
6. **FireIntelligence™ outside its component.** `client/CONTEXT.md` says the name is only ever
   rendered by the shared `FireIntelligence` component. R13 forbids mocks from importing product
   components. The MY DAY mock therefore draws the name itself, once, with the same raised ™
   markup, from one landing-local constant (R34). The mock is `aria-hidden`, so the name is
   never read out. Captions don't name FireIntelligence at all (R35).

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

## Requirements

### Structure

**R1** — The landing renders only for unauthenticated visitors at `/`; the signed-in branch is not
modified.

**R2** — All new landing code, including the CSS module that holds the tile keyframes and hover
rules, lives under `client/src/components/landing/` and is imported by nothing outside the
logged-out branch. No file of the x.ai pass is edited (D1).

**R3** — Page order: chrome bar (fixed), hero, bento grid, close. Nothing else.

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

**R5** — The hero fills about one viewport on desktop and never needs horizontal scroll; at 320px
wide the headline wraps rather than overflowing.

**R6** — The `EmberGlow` backdrop stays behind the hero.

### Chrome bar

**R7** — The chrome bar stays absent over the hero and fades in once the visitor scrolls past it
(existing `useScrolledPast` behaviour, `inert` while hidden). Left: logo + wordmark. Right, in
order: theme toggle, "Sign in" (grey pill, `/auth`), "Start your plan" (solid `--action` pill,
`/auth?tab=signup`), sized like x.ai's (≈ `text-sm`, `px-4 py-2`). No profile menu.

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

*Amended by R31: these two rows stay; two more follow at `md` and `lg`.*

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

*Amended by R32: the footer also carries a caption under the label.*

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
keyframes, if any, are landing-local in the CSS module.

**R21** — Depth: the 0.2× ember glow behind the hero and the close stays as FS-0003 R7/R10 define
it. Tiles and their mocks are not parallaxed. `SplitSection` and the `ART_SPEED` layer are removed
with the sections that used them; `ParallaxLayer` stays for the glow.

### Close

**R22** — `ReturnSection` stays the last section, reprising the hearth glow, with its copy
unchanged and scaled up to sit with the new hero (headline ≈ `text-4xl`–`text-6xl`, `foreground`,
not a second coral moment). One solid "Start your plan" (`--action`) plus the quiet "Sign in"
text link (FS-0003 R5).

### Visual, access, behaviour

**R23** — Focus order runs eyebrow-free: badge → hero CTAs → the five tiles in DOM order → close
CTAs, with the chrome bar's controls reachable once it is visible. Each tile link's accessible
name is its label plus "Try it" (the arrow is `aria-hidden`). Mocks inside a tile are announced as
nothing. *Amended by R32 and R30: the caption is the link's accessible description, and the focus
order runs through nine tiles.*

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
2026-12-11 amendment (D19).*

### More tiles and captions (amendment, 2026-12-11)

**R30** — Nine tiles, in this DOM order: **PLAN**, **TODAY**, **REVIEW**, **MILESTONES**,
**CALENDAR** (R9's five, unchanged), then **FOCUS MODE**, **MY DAY**, **SEARCH**, **NOTES**. Labels
in title case as R11 has them: "Focus mode", "My day", "Search", "Notes". Each new tile is a
`BentoTile` like the others (R11): a link to `/auth?tab=signup`, accessible name its label plus
"Try it". None is inverted; TODAY stays the one inverted tile (R12) and keeps `id="today"`. The
hero, chrome bar and close do not change. Focus order runs badge → hero CTAs → the nine tiles in
DOM order → close CTAs.

**R31** — Layout, every cell filled, no orphan cell:
- below `md`: one column, DOM order;
- `md` (2 columns): PLAN · TODAY / REVIEW · MILESTONES / CALENDAR (spans both) / FOCUS MODE · MY
  DAY / SEARCH · NOTES;
- `lg` (3 columns): PLAN · TODAY · REVIEW / MILESTONES (2) · CALENDAR / FOCUS MODE · MY DAY (2) /
  SEARCH (2) · NOTES.

Spans use `BentoTile`'s existing values: MILESTONES `lg`, CALENDAR `md` (both unchanged), MY DAY
`lg`, SEARCH `lg`; FOCUS MODE and NOTES take none. `lg` spans two columns at `lg` and one at `md`,
so the `md` rows above fall out of DOM order alone. Still no `grid-flow-dense` and no `order-*`
(R10).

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
  mock adds the raised ™ (§Known tensions 6).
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

**R38** — **Size holds.** No new tile's box changes between start and end: the empty search box
is the typed box, the Up next list keeps its second row's space, My day holds the picked entry's
row, and NOTES holds the comment's space at start. At 320px every new mock scales down without
clipping its labels; MY DAY stacks its two lists below `lg`, where the tile is one column wide.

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

**R40** — Nothing is removed by the amendment. `BentoTile`'s existing props keep their meaning.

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

## Acceptance Criteria

- [ ] Logged out, `/` renders chrome bar, hero, a grid of exactly five tiles (PLAN, TODAY, REVIEW,
      MILESTONES, CALENDAR, in that DOM order) and the close; nothing else. *(Amended: nine
      tiles, see the amendment's criteria below.)*
- [ ] The four old story sections, their tests, `SplitSection`, `ART_SPEED` and the mocks only
      they used are gone.
- [ ] The hero shows the eyebrow logo + wordmark, the badge "New · Day plan with AI moves ↗", the
      `h1` "Start your plan now. Sit down by the fire." on two lines, the existing description
      verbatim, and the two pill CTAs.
- [ ] The `h1` renders at ≥74px (`text-7xl`) at `lg` and ≥50px below `md`, in `foreground`, with a
      coral underline on "fire"; there is exactly one `h1` on the page.
- [ ] The badge is an in-page link to the Today tile and is keyboard operable.
- [ ] Hero "Start your plan" uses `bg-action`; hero "Sign in" uses `bg-muted`; both are
      `rounded-control`.
- [ ] No chrome bar at scroll 0; after the hero it shows logo, theme toggle, "Sign in" and "Start
      your plan" (in that order on the right), and no profile menu.
- [ ] Every tile is a single link to `/auth?tab=signup` with an accessible name of its label plus
      "Try it", a label bottom-left and "Try it →" bottom-right.
- [ ] Tiles use `rounded-tile`, `bg-card`, `border-border`; TODAY uses `bg-secondary
      text-secondary-foreground` in both themes.
- [ ] At `lg`: PLAN, TODAY, REVIEW share row 1 equally; MILESTONES spans two columns and CALENDAR
      one in row 2. At `md`: two columns, CALENDAR spans both. Below `md`: one column.
- [ ] Visual order equals DOM order at every breakpoint; tab order runs badge, hero CTAs, the five
      tiles, the close CTAs. *(Amended: the nine tiles.)*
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
      "Sign in" link, and reprises the ember glow.
- [ ] The headline, subhead, tile labels and tile copy are in server-rendered markup.
- [ ] Screenshots on :3011 in light and dark, at desktop and 375px mobile, including a hovered or
      focused tile on desktop, are attached to the PR.
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `client/`.

### Amendment, 2026-12-11

- [ ] The grid holds exactly nine tiles in R30's DOM order: Plan, Today, Review, Milestones,
      Calendar, Focus mode, My day, Search, Notes. Each is a sign-up link named its label plus
      "Try it".
- [ ] At `lg` the rows are PLAN · TODAY · REVIEW / MILESTONES (2) · CALENDAR / FOCUS MODE · MY DAY
      (2) / SEARCH (2) · NOTES; at `md` PLAN · TODAY / REVIEW · MILESTONES / CALENDAR (2) / FOCUS
      MODE · MY DAY / SEARCH · NOTES; below `md` one column. No empty cell at any breakpoint, no
      `grid-flow-dense`, no `order-*`.
- [ ] Every tile shows a caption on its own line under the label row. The link's accessible name
      is still label plus "Try it", and its accessible description is the caption.
- [ ] `BentoTile` without a caption renders no caption element and no description.
- [ ] Each caption is one sentence of at most 70 characters ending in a full stop, with no `—`,
      `–`, `!` or `?`, and none of R35's banned words. Captions are in server-rendered markup.
- [ ] FOCUS MODE starts at "Now", "2 of 4", current to-do "Advanced SQL Queries Practice", Up next
      "DLQ setup" and "Kafka review"; its end state is "3 of 4", current "DLQ setup", Up next
      "Kafka review". Queue and counter are derived from `DAY_PLAN`.
- [ ] MY DAY shows FireIntelligence™'s list from `DAY_PLAN` beside a My day card with two picked
      entries; its end state adds "Indexes and query plans" to My day. Every My day entry is an
      open step of the plan, checked at import.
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
- [ ] No file outside the landing directory, landing tests and this FS changes.
- [ ] `npm run lint`, `npm test` and `npm run build` pass in `client/` after each slice.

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
- Rewording the anchor phrase, the description, or the close's copy.
- Editing FS-0003. It is shipped and write-once; this FS records the supersession.
- (Amendment) Tiles for Daily reset or Keep the same to-dos, a responsive-layout tile, and
  FS-DF4ZB or FS-0006 features. Reordering or restyling the first five tiles beyond the caption.
  A screenshot verification pass for the amendment (D19).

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
