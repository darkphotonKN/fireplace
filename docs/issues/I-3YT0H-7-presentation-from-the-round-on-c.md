---
id: I-3YT0H-7
status: done
implements: FS-3YT0H
blocked_by: [I-3YT0H-1, I-3YT0H-4, I-3YT0H-6, I-KP5R3-2]
labels: [feature]
title: "FS-3YT0H slice 7: the navigation's look, C3 \"Quiet ink\" with the owner's soft current-plan dot and plain board icon"
---
> **Pick landed 2026-12-11 (charter D17); no longer held.** The owner picked C3 "Quiet ink" from
> the variants round on C, with changes: (a) the current plan's mark is a very small, soft dot;
> (b) no Items / Calendar rows (I-3YT0H-2 closed unbuilt); (c) the board item shows a plain icon,
> not the sketch (I-3YT0H-5 closed unbuilt). FS-3YT0H R25–R36 specify it.

Implements FS-3YT0H §Requirements (R25–R36)

## What to Build

Dress the structure slices 1, 3, 4 and 6 built in C3's look, without moving any destination or
changing any link, name or `aria-current`. Source for anything the spec leaves to the eye:
`/private/tmp/claude-501/s/396170208082/scratchpad/variants-nav-c/index.html`, view C3 (served by
the "drawings-variants" launch entry on :8767 while the charter runs). Ignore C3's thumbnail and
its Items · Calendar line: (b) and (c) removed them.

Top bar
- **Home and the board item as words** (R26): `muted-foreground`, `foreground` on hover, no fill,
  border or background. The current one is `foreground` + semibold with a ~5px coral dot (soft
  glow of the same coral, e.g. a shadow from `hsl(var(--primary))`) centred under its word. Drop
  `HomeButton`'s coral `text-primary` mark and `hover:bg-muted`.
- **Icons where words don't fit** (R28, R36): from `sm` Home is its word alone (no `House`); below
  `sm` Home is `House` and the board item `Shapes`, both `strokeWidth={1.5}`, words `sr-only`.
  The board icon stays plain on `/board` (R27): no frame, ring or tint.
- **Theme** (R29): lucide `Moon` / `Sun` at stroke 1.5 replace the inline SVGs, same theme
  mapping as today. A small space before it, no divider.
- **Account** (R30): a round initials avatar (`bg-primary`, `text-primary-foreground`) replaces
  the name and chevron. Initials: first letters of the first and last words, upper case; one
  word gives one letter; loading shows the empty circle; today's "User" fallback gives "U". Put
  the rule in a small pure function with a table test. The button's accessible name is the
  user's name. The menu shows the name as a plain first line, then Profile, Sign out (R5 holds:
  the name line is not a `menuitem`).
- **Toggles** (R31): the drawer's menu button (`PlansMenuButton`, lucide `Menu`) and the rail
  toggle (`PanelLeftClose` / `PanelLeftOpen`) at stroke 1.5.

Sidebar (`PlansPanel`, so dock, peek and drawer alike)
- **Heading** (R32): italic "Plans", medium weight, `text-xl`, then a small muted lowercase "all"
  (no "›"), in the one link I-3YT0H-1 built. No hover fill: "all" turns `foreground` and
  underlines on hover. On `/myplans` the word "Plans" is coral, no `bg-muted`. Keep the link's
  accessible name ("Plans, all plans", from I-3YT0H-1's round-2 fix) and its `aria-current`.
- **Filter** (R33): text tabs; no track, no raised tab; active = `foreground`, medium, 1.5px
  coral underline. `aria-pressed` unchanged.
- **Rows** (R34, owner change a): names in `foreground` at reduced emphasis, full on hover, no
  hover fill. Remove the coral edge bar. The current plan: coral, medium, and **a very small,
  soft dot** before the name: ~4px, round, coral at reduced opacity (e.g. `bg-primary/60`), no
  glow, centred on the name's line, so it reads almost as a list bullet. No other row has one.
  Focus ring and shared mark unchanged.
- **New plan** (R35): plain `muted-foreground` text "+ New plan", no border, fill or `Plus`
  icon; `foreground` on hover.

Guideline
- `client/docs/design-guideline.md` §Iconography: record the chrome's exception (lucide at a 1.5
  stroke, only where words don't fit, R36) beside "keep the default stroke width"; and a line on
  the nav's marks (top bar: coral dot under the word; sidebar: soft dot before the current plan).

No new colour token, no raw colour. `globals.css` is **not expected**: Tailwind classes on
existing tokens should cover all of it. If a CSS rule proves necessary, stop and report.

## Acceptance Criteria

- [ ] Every "Presentation: C3" line of FS-3YT0H §Acceptance Criteria holds (each owner pick
      (D17)): words not buttons with the coral dot under the current one; `Shapes` at 1.5 with no
      thumbnail; icons only below `sm` for Home; lucide 1.5 for theme, rail toggle and menu; the
      initials avatar named with the user's name; italic "Plans" + "all", coral on `/myplans`;
      text-tab filter; the current plan's ~4px soft dot, no glow, no coral bar, no dot on other
      rows; plain "+ New plan".
- [ ] Initials table test: two words, three words, one word, empty/"User", loading.
- [ ] No link, accessible name or `aria-current` changes: the structure tests from slices 1, 3,
      4 and 6 pass unchanged; tests that asserted the old look (e.g. `bg-muted` on the heading,
      the coral bar, `text-primary` on Home) are updated to the new look.
- [ ] At 375px the top bar still fits with 40×40 targets.
- [ ] Checked by eye against C3 in light and dark, sidebar open, collapsed and peeking, on `/`, a
      plan, `/myplans` and `/board`, at desktop width and 375px (screenshots in the PR).
- [ ] Every colour from a token defined in both themes; no raw colour; no new token.
- [ ] `design-guideline.md` records the 1.5-stroke chrome exception.
- [ ] `npm test`, `npm run lint` pass. (`npm run build` only where it can't break a running dev
      server's `.next`.)

## Blocked By

- I-3YT0H-1 (the heading link and its accessible-name fix; `PlansPanel.tsx`, `UserProfile.tsx`)
- I-3YT0H-4 (`BoardButton`; behind I-3YT0H-3 and I-KP5R3-5, so `LayoutContent.tsx` is settled)
- I-3YT0H-6 (`Sidebar.tsx`, the rail toggle)
- I-KP5R3-2 (its round-2 fix edits `client/docs/design-guideline.md`; serial on that file)

No external blocker: the owner's pick is recorded (D17).

## Expected files

- `client/src/components/HomeButton.tsx` + `HomeButton.test.tsx`
- `client/src/components/BoardButton.tsx` + `BoardButton.test.tsx` (from I-3YT0H-4)
- `client/src/components/ThemeToggle.tsx`
- `client/src/components/UserProfile.tsx` + `UserProfile.test.tsx`
- `client/src/lib/initials.ts` + `client/src/lib/initials.test.ts` (new)
- `client/src/components/PlansDrawer.tsx` (`PlansMenuButton` icon stroke) + `PlansDrawer.test.tsx`
  if it asserts the look
- `client/src/components/Sidebar.tsx` (toggle stroke) + `Sidebar.test.tsx` if it asserts the look
- `client/src/components/PlansPanel.tsx` + `PlansPanel.test.tsx`
- `client/src/components/LayoutContent.tsx` (the space before theme) + `LayoutContent.test.tsx`
  if needed
- `client/docs/design-guideline.md`
- **Not expected:** `client/src/app/globals.css`

Regenerates contract: no. Touches no charter in-flight file.

## Spec Reference

FS-3YT0H §Requirements R25–R36 (and R5, R8 kept); §Decisions N17, N18, N19; §User Stories 6, 7,
29–34; §Acceptance Criteria "Presentation: C3", "General"; §Edge States (name loading, no name,
long name; current plan filtered out).

## TDD Approach

- RED: `initials('Alex Moreno') === 'AM'`, `initials('Cher') === 'C'`, `initials('') === ''`.
- RED: render `PlansPanel` on `/plan/<id>`; the current row contains an `aria-hidden` dot element
  and no other row does; no element carries the old edge-bar classes.
- GREEN: the class changes above; look checked by eye against C3.
