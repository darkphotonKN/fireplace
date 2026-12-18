# Design Guideline — Flow Client

> **Single source of truth for all visual and design decisions** in the Flow Client.
> Any task that changes appearance — colours, typography, spacing, component styling, layout,
> motion, iconography, or theming — must read this file first and conform to it. When this file
> and any other doc (including `CLAUDE.md`) disagree on a visual decision, **this file wins.**

> Scope note: this is the design reference (the target look and the rules), not a changelog of
> the current code. It describes *what good looks like*. Where today's code deviates (see
> **Known drift** under Components), new work should move toward this doc, not extend the drift.

The living implementation of these tokens is [`../src/app/globals.css`](../src/app/globals.css)
(CSS variables) and [`../tailwind.config.js`](../tailwind.config.js) (scale + utilities). Those
files and this doc must stay in sync; the CSS variables are the runtime source, this doc is the
intent behind them.

---

## Identity & Mood

**Cozy · warm · focused.** Flow Client should feel like sitting down by the fire to plan your
day — the hearth of your productivity, not a cold dashboard. The aesthetic is *warm minimalism*:
soft cream and ember tones, a single confident coral accent, serif type for a calm, considered
feel. It should read as inviting and unhurried while still being crisp and legible enough for
daily task work.

Anchor phrase (product voice): *"Get the most out of today. It's cozy by the fire."*

---

## Design Principles

1. **Warmth over sterility.** No cold grays, no pure `#FFFFFF`, no pure black. Every neutral
   carries a warm (cream / ember / parchment) tint. If a surface looks clinical, it's wrong.
2. **Token-first, always.** Style from semantic tokens / CSS variables (`bg-background`,
   `text-foreground`, `border-border`, `bg-primary`…), never raw hex or `*-gray-*` utilities.
   Dark mode is handled at the token layer, never with per-component overrides.
3. **One coral moment per view.** The coral primary marks the single most important thing on a
   screen (primary action, active state, the `h1`). Overusing it kills its meaning.
4. **Clarity over density.** Generous spacing, one clear primary action, calm hierarchy. Legible
   before compact.
5. **Motion communicates, never decorates.** Animation exists to show *what changed* and *where*
   (a new item landing, a panel opening) — not for flourish.

---

## Color Palette & Tokens

Colours are defined as **HSL channel triplets** in CSS variables and consumed through Tailwind
tokens (e.g. `bg-primary`, `text-muted-foreground`). **The HSL values in `globals.css` are
authoritative**; hex values below are for reference/approximation.

### Brand

| Role | Token | HSL | Hex | Notes |
|---|---|---|---|---|
| Primary (coral/ember) | `--primary` / `primary` | `12 92% 65%` | `#F76F53` | The one accent. Buttons, active states, `h1`, focus ring. Identical in both themes. |
| Primary halo | — | `rgba(247,111,83,0.18)` | — | Soft glow used in the item-entrance animation. |

### Light theme (`:root`) — warm cream

| Role | Token | HSL | Hex (approx) |
|---|---|---|---|
| Background | `--background` | `55 43% 92%` | `#F2F0E3` |
| Foreground (text) | `--foreground` | `0 0% 18%` | `#2E2E2E` |
| Card / Popover | `--card` / `--popover` | `55 43% 92%` | `#F2F0E3` |
| Secondary (high-contrast) | `--secondary` | `0 0% 18%` | `#2E2E2E` (fg `#FFFFFF`) |
| Muted / Accent surface | `--muted` / `--accent` | `55 33% 87%` | `#E9E7D3` |
| Muted foreground | `--muted-foreground` | `0 0% 40%` | `#666666` |
| Border | `--border` | `12 30% 75%` | `#D8BCB2` (coral-tinted) |
| Input | `--input` | `55 33% 82%` | `#DED9C4` |
| Ring (focus) | `--ring` | `12 92% 65%` | `#F76F53` |
| Destructive | `--destructive` | `0 84% 60%` | `#EF4444` |
| Scrim (overlay) | `--scrim` / `scrim` | `0 0% 18% / 0.4` | `rgba(46,46,46,0.4)` |
| Radius | `--radius` | — | `0.5rem` (8px) |

### Dark theme (`.dark`) — warm charcoal + ember

| Role | Token | HSL | Hex (approx) |
|---|---|---|---|
| Background | `--background` | `0 0% 12%` | `#1F1F1F` |
| Foreground (text) | `--foreground` | `43 10% 82%` | `#D1CFC0` |
| Card / Popover | `--card` / `--popover` | `0 0% 10%` | `#1A1A1A` |
| Muted | `--muted` | `0 0% 15%` | `#262626` |
| Muted foreground | `--muted-foreground` | `43 10% 60%` | `#9E9A8C` |
| Accent (ember) | `--accent` | `12 92% 15%` | `#491103` |
| Accent foreground | `--accent-foreground` | `43 10% 90%` | `#E9E6DC` |
| Border | `--border` | `12 15% 20%` | `#3B2E2B` (warm) |
| Input | `--input` | `0 0% 20%` | `#333333` |
| Scrim (overlay) | `--scrim` | `0 0% 12% / 0.7` | `rgba(31,31,31,0.7)` |

> **Token gap — closed (FS-0003 / I-0007).** `--primary-foreground` is now defined in
> `globals.css` for both themes as the **warm dark `#2E2E2E`** (`0 0% 18%`), identical in light
> and dark because `--primary` is.
>
> This is **not** the cream `#F2F0E3` this note originally prescribed. Measured against coral
> `#F76F53`, cream gives **2.50:1** and pure white **2.86:1** — both far below the **4.5:1** WCAG
> AA requires for normal text, and CTA labels at `text-base`/`font-medium` are normal text
> (large text needs ≥24px, or ≥18.66px **bold**). Warm dark measures **4.76:1** and passes.
>
> The original wording asked for "a guaranteed contrast pair"; the value it named could not
> deliver one. The goal was kept and the value corrected. **Coral surfaces therefore carry dark
> text, not light** — assume that for any new `--primary` usage.

### Usage rules
- Text on `background`/`card` → `foreground`; secondary text → `muted-foreground`.
- Coral (`primary`) is for emphasis and action, not large fills — a little goes a long way.
- Dim the page behind an overlay (a drawer, a modal) with `bg-scrim`. The token carries its own
  alpha in each theme (ink at 40% in light, the page's dark at 70% in dark), so use it without an
  `/opacity` modifier or a `dark:` override.
- Never introduce a new raw colour. If you need one, add a semantic token here + in `globals.css`
  for **both** themes.

### Note paper (FS-PGG2N)

Off-white "cotton rag" paper (FS-PGG2N, Change: off-white paper), not the theme's warmth. Edge,
rule and fold shadow carry their own alpha, like `--scrim`.

| Role | Token | Light HSL | Dark HSL |
|---|---|---|---|
| Note surface | `--note-paper` | `48 38% 97%` (≈ `#FBFAF6`) | `45 5% 17%` (≈ `#2C2B28`) |
| Hairline edge | `--note-edge` | `36 12% 42% / 0.12` | `0 0% 100% / 0.06` |
| Rule under a card's first line | `--note-rule` | `36 12% 42% / 0.18` | `0 0% 100% / 0.09` |
| Folded corner | `--note-fold` | `42 24% 90%` (≈ `#EBE7DE`) | `43 6% 23%` (≈ `#3D3B36`) |
| Fold shadow | `--note-fold-shadow` | `30 20% 20% / 0.12` | `0 0% 0% / 0.4` |
| Grain | `--note-grain` | SVG noise at 12% | SVG noise at 5%, light ink |

- **Usage rule: the surface of a note, and nothing else.** The note card's fill, the small chip a
  note row's text sits in, and the sheet the body is written on, on the note page. Never a task,
  a milestone, a panel or a highlight, so the paper keeps meaning "this is a note".
- Use the **`note-paper`** class (fill, grain and hairline edge in one) for those three. Its edge
  rides Tailwind's shadow variable, so rings still compose with it. `bg-note-paper` (the fill
  alone) is for small marks: the drawing's clipped note and the minimap cell.
- Notes are set **upright**: no italics on a note anywhere. Text on paper is `foreground/88` on the
  card and the sheet.
- Shapes: the card is an **index card**: `rounded-md`, a turned-down top-right corner
  (`note-fold`, 18px), and when its text runs past one line, its first line sits over a
  `--note-rule` hairline at medium weight. No ember glow on a note: hover dims the paper a touch
  (`brightness-[.985]`), and anything drawn around it (traced, focus) is drawn inset, since the
  fold clips outside it. A row's chip is `rounded-md` with `px-2 py-0.5`; as a link it dims on
  hover. The page's sheet is `rounded-xl` (12px) with `p-7` (`p-5` below `md`).
- The sheet's text is `text-note` (17px on a 1.75 line), the one reading size off the scale: long
  writing wants a little less than `text-base` and more room between lines.

### Drawing paper and ink (FS-KP5R3)

The drawing canvas's fire look. Unlike every other token these are **hex**, not HSL triplets: the
canvas paints them (`client/src/drawing/canvas/fireLook.ts` reads them at each theme switch) and
shapes store the ink values. `grid` and `glow` carry their alpha as `#rrggbbaa`.

| Role | Token | Light | Dark |
|---|---|---|---|
| Paper (canvas surface) | `--drawing-paper` | `#FBF8F3` | `#1B1714` |
| Ember dot grid | `--drawing-grid` | `#E07A5F47` | `#EC9B5F38` |
| Ember glow (even, a little warmer toward the bottom) | `--drawing-glow` | `#EC9B5F14` | `#E07A5F1A` |
| Selection, Marquee, handles | `--drawing-accent` | `#D4573B` (3.8:1) | `#F76F53` (6.2:1) |
| Halo under too-dark ink | `--drawing-halo` | `none` | `#EADFCF` |
| Ink as painted (the ink swatch's colour on each paper) | `--drawing-ink-painted` | `#2B211C` | `#EADFCF` |
| Ink palette: ink, coral, peach, rust, amber | `--drawing-ink`, `--drawing-ink-coral`, `-peach`, `-rust`, `-amber` | `#2B211C` `#E07A5F` `#F2A98A` `#B9583F` `#EC9B5F` | same |

- **Usage rule: the drawing canvas and its editor, nothing else.** The paper is not a page or card
  surface; the editor's toolbar and style panel float on it as ordinary `bg-card` tiles.
- **The stored ink palette is the same in both themes on purpose.** A shape stores the palette
  value, so a drawing reads right whoever opens it in whichever theme, and nothing is rewritten on
  a theme switch. Coral, peach, rust and amber paint their stored value on both papers. The ink
  alone paints by theme: itself on the light paper, and `--drawing-ink-painted` (warm off-white)
  on the dark one, with no halo, in strokes, fills, text, Labels and its panel swatch. The halo
  (`--drawing-halo`) remains for any other stored colour too dark for the dark paper; the light
  paper has no halo. Thumbnails always paint on the light paper. `model/style.ts`
  `STYLE_PALETTE` holds the same values as the `--drawing-ink*` tokens, and a test holds the two
  equal: change both or neither.
- On the light paper coral, peach and amber are under the 3:1 the ink rule asks (about 2.8:1,
  1.8:1 and 2.1:1), and that paper has no halo to lift them. There they are accents and fills,
  not the ink to write in; the ink and rust (about 14.8:1 and 4.4:1) read.

#### Paper choices

Each theme offers six papers, picked from the Paper button below the zoom control. Warm is the
`--drawing-paper` token; the others are fixed values in `client/src/drawing/canvas/papers.ts`
(a menu, not theme tokens). The figure is the theme's accent on that paper, which stays at 3:1
or more on every paper (a test holds it).

| Light | Value | Accent | Dark | Value | Accent |
|---|---|---|---|---|---|
| Warm (default) | `#FBF8F3` | 3.79:1 | Warm (default) | `#1B1714` | 6.24:1 |
| White | `#FFFFFF` | 4.02:1 | Black | `#000000` | 7.35:1 |
| Snow | `#F7F8FA` | 3.78:1 | Midnight | `#121A2B` | 6.09:1 |
| Ivory | `#F7F3EA` | 3.63:1 | Plum | `#1D1626` | 6.15:1 |
| Mist | `#EEEFF0` | 3.49:1 | Slate | `#22262C` | 5.32:1 |
| Stone | `#E3E3E1` | 3.13:1 | Umber | `#2B211A` | 5.51:1 |

- Only Warm glows; every other paper is flat. The dot grid, accent, halo and painted ink stay the
  theme's on every paper, and the halo rule judges the ink against the chosen paper. The choice is
  a per-account browser preference, one per theme, never stored in a drawing. Thumbnails always
  paint on the light Warm paper.

---

## Typography

- **Family:** `Merriweather`, `Georgia`, serif — the serif is core to the cozy identity; do not
  swap to a sans for UI chrome. (Prefer wiring it via `next/font` over a raw `@import`.)
- **Base document size:** 14px (`body`). Weights in use: 300 / 400 / 700 / 900.
- **Utility scale is bumped +2px** from Tailwind defaults across the board (card titles, inputs,
  placeholders, body, badges all inherit it). Use the semantic `text-*` utilities, not px values:

| Utility | Size / line-height | Typical use |
|---|---|---|
| `text-xs` | 14 / 18 | captions, meta, badges |
| `text-sm` | 16 / 22 | secondary body, labels |
| `text-base` | 18 / 26 | body default |
| `text-lg` | 20 / 30 | lead text, `h3`-scale |
| `text-xl` | 22 / 30 | section titles |
| `text-2xl` | 26 / 34 | `h2`-scale |
| `text-3xl` | 32 / 38 | `h1`-scale / page titles |
| `text-4xl`+ | 38 / 42 → 130 | hero / splash |

### Heading rules (from base styles)
- **`h1` is always coral** (`#F76F53`), 32px / 700, in **both** light and dark. It is the brand's
  signature — one per view.
- `h2` 24 / 700, `h3` 20 / 700 — inherit `foreground` (cream text in dark).
- Body/`p` inherit `foreground`. Keep line length comfortable; serif needs breathing room.

---

## Spacing, Layout & Grid

- **Container:** centered, `2rem` horizontal padding, max width `1400px` at `2xl`.
- **Breakpoints (Tailwind):** `sm 640` · `md 768` · `lg 1024` · `xl 1280` · `2xl 1400`.
  Desktop/tablet-first; stay usable down to `sm`.
- **Spacing rhythm:** the workhorses are `px-4 py-2` for interactive controls and `p-6` for card
  padding; `gap-1`/`gap-2` for inline clusters, `gap-3`+ for grouped sections. Prefer the 4px
  step scale (`1,2,3,4,6`) — avoid arbitrary values.
- **Radius scale** (all derived from `--radius: 0.5rem`): `rounded-sm` 4px · `rounded-md` 6px ·
  `rounded-lg` 8px. Plus `rounded-full` for pills/avatars. Keep corners soft — sharp corners read
  as cold.

---

## Components & UI Chrome

Baseline is **shadcn/ui + Radix primitives**. Deviations must stay warm and token-driven.

- **Cards:** `rounded-lg bg-card text-card-foreground shadow-sm`, `p-6` content padding. The
  default elevation is subtle (`shadow-sm`); reserve `shadow-lg` for overlays/popovers.
- **Buttons:** `rounded-md`, medium weight, `transition-colors`, `focus-visible` ring.
  - *Primary* action → coral (`bg-primary` + on-coral foreground).
  - *Secondary* → high-contrast dark chip (`secondary`).
  - *Ghost/outline* → transparent with token border/hover.
  - Sizes: `h-8` (sm) · `h-9` (default) · `h-10` (lg) · `h-9 w-9` (icon).
- **Inputs / textareas:** `bg-input` (or `background`) with `border-border`, `rounded-md`, focus
  ring = `ring` (coral). Placeholders use `muted-foreground`.
- **Badges / pills:** `rounded-full`, `text-xs`, warm surface (`muted`/`accent`) — coral only for
  a genuinely active/selected pill.
- **Elevation:** shadows are soft and warm-neutral. Glass/`backdrop-blur` is an accepted accent
  for floating chrome (headers, overlays) — use sparingly, keep it subtle.
- **Borders:** the border token is intentionally **coral-tinted** (light) / warm-charcoal (dark).
  Don't replace with neutral gray borders.

> **Known drift (migrate toward tokens; don't add new):** the shadcn `button.tsx` variants and
> ~200 spots across `src/` still use hardcoded `*-gray-*` / `*-red-*` / `*-amber-*` / raw hex
> (e.g. button `default` is `bg-gray-700 text-gray-50`, focus ring `ring-gray-950`). These
> predate the token system and read cold. New/changed components must use tokens
> (`bg-secondary`, `text-muted-foreground`, `ring-ring`, …); when you touch a drifted component,
> retheme it as you go.

---

## Motion & Interaction

Defined in `tailwind.config.js` + `tailwindcss-animate`.

- **Hover/state transitions:** `transition-colors` (or `transition`), **~300ms default**. Nearly
  all interactive elements have a hover state — keep it a colour/opacity shift, not a jump.
- **Accordion / disclosure:** `0.2s ease-out` (`accordion-down`/`accordion-up`).
- **Item entrance (`animate-fadeIn`):** `600ms cubic-bezier(0.22, 1, 0.36, 1)` (ease-out-quint) —
  slides down 8px + fades in + a soft **coral halo pulse** (`0 0 0 4px rgba(247,111,83,0.18)`) so
  the user sees exactly where a new task landed. This is the signature motion; reuse the same
  curve + halo for "new thing appeared" moments rather than inventing new ones.
- **Feel:** snappy settle, never bouncy or slow. Durations 150–300ms for feedback, ~600ms max for
  entrances.
- Respect `prefers-reduced-motion`: reduce transforms/halo to a plain opacity fade.

---

## Theming (Dark / Light)

- **Mechanism:** `darkMode: ['class']` — the `.dark` class on the root toggles the theme; all
  colours come from CSS variables redefined under `.dark`. Preference persists in `localStorage`
  (`theme`, default `dark`) and is applied before first paint to avoid a flash.
- **Contract:** every colour a component uses must be a token that is defined in **both** `:root`
  and `.dark`. Never hardcode a dark-mode value in a component. Adding a token means adding it to
  both blocks.
- **Per-theme intent:** light = warm cream/parchment; dark = warm charcoal (`#1F1F1F`) with ember
  accents (`--accent` deep coral). The **coral `--primary` and the `h1` colour are identical in
  both themes** — the brand mark doesn't shift.
- Always verify a change in **both** themes before commit.

---

## Iconography & Imagery

- **Icon set:** [`lucide-react`](https://lucide.dev) exclusively — clean, rounded-stroke line
  icons that suit the warm, friendly tone. Don't mix in another icon library.
- **Sizing:** align to the type/spacing grid — `h-4 w-4` inline with text, `h-5 w-5` for standalone
  controls; icon buttons are `h-9 w-9`. Keep the default stroke width; scale with `size`, not
  transforms.
  - **Exception: the navigation chrome** (top bar, plans panel, drawer; FS-3YT0H R36). Its
    look is text first ("Quiet ink"), so its few icons are lucide at a **1.5 stroke**
    (`strokeWidth={1.5}`), and appear only where words don't fit: Home below `sm` (`House`),
    the board item (`Shapes`), the theme toggle (`Moon` / `Sun`), the rail toggle
    (`PanelLeftClose` / `PanelLeftOpen`) and the drawer's menu button (`Menu`). The heading,
    the filter, plan rows and "New plan" carry none. Everywhere else, the default stroke holds.
- **Navigation marks:** "you are here" in the chrome is a mark, not a fill. In the top bar the
  current place's word turns semibold `foreground` with a small coral dot (~5px, a soft glow
  of the same coral) centred under it. In the plans panel the current plan's name is coral
  with a very small, soft dot before it (~4px, `bg-primary/60`, no glow), so it reads almost
  as a list bullet; the filter's chosen tab is underlined in coral. No hover fills on these.
- **Colour:** icons inherit `currentColor` — they follow the text token. Coral only when the icon
  *is* the primary action/active state.
- **Imagery:** favour warmth and light (hearth/ember tones). Avoid cold stock or hard neutrals.

---

## Accessibility

- **Contrast:** target WCAG AA — 4.5:1 for body text, 3:1 for large text/UI. Watch coral-on-cream
  and `muted-foreground` on tinted surfaces; if it fails, darken the text token, don't lighten the
  brand. (Defining `--primary-foreground` closes the biggest gap — text on coral.)
- **Focus:** every interactive element shows a visible `focus-visible` ring; standardize on the
  coral `ring` token (replace the legacy gray focus rings as you touch them).
- **Keyboard:** full keyboard operability (the app advertises power-user shortcuts) — no
  mouse-only affordances; Radix primitives give correct roles/focus management, keep them.
- **Reduced motion:** honour `prefers-reduced-motion` (see Motion).

---

## Voice & Tone

- **Warm, encouraging, unhurried** — a calm companion, not a taskmaster. Lightly leans on the
  hearth/fireplace metaphor where it fits ("It's cozy by the fire"), without overdoing it.
- **Concise and human.** Labels are short and plain; buttons are verbs ("Create plan", "Add
  task"). Sentence case, not Title Case, for UI copy.
- **Empty states** invite action rather than apologize ("No plans yet — start one by the fire").
- **Errors** are calm and constructive: what happened + what to do next, never blame.
- **Toasts** are brief and positive ("Welcome back, {name}", "Plan created").

---

## Out of Scope (not "design")

Changes that *look* like styling but are actually logic/architecture — do **not** alter these
under the banner of a visual pass:

- Data shapes, API request/response contracts, and the `src/services/` layer.
- Routing, page/component structure, and state management.
- Feature behaviour (what a control does), business rules, auth/token handling.
- **Token *values*** — changing a brand/semantic colour, the type scale, or `--radius` is a
  design-system decision, not a per-component style tweak; propose it as an edit to this doc +
  `globals.css`/`tailwind.config.js`, applied globally, not one-off in a component.
