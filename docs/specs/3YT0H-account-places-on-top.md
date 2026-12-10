# FS-3YT0H: The account's places on top, plans and their places in the sidebar

> Status: shipped · SPECIFICATION.md: client `## Navigation` "The account's places on top, plans and their places in the sidebar" → this FS · **On `/board` only, supersedes FS-S6WVY R19 (content offset = docked width) and R23 (the toggle during a peek writes `open`)**; FS-S6WVY is shipped and not edited, and everywhere else it holds as written · Changes FS-49CQ2 (work-order) R16's "still linking home" and its "tap Home or the logo" edge row (not amended there; see Out of Scope) · Amends FS-KP5R3 (work-order) R19 and R25 (done in FS-KP5R3 itself) and supersedes its slice I-KP5R3-13 · Amended 2026-12-11 by write-a-spec for charter D17 (the owner's presentation pick, C3 "Quiet ink", with changes a–c): Summary, N7, N9–N12 and N14 retired or revised, N17 settled, N18–N19 added, R1, R4, R9–R11, R13–R17 (removed), R22–R25, R26–R36 (new), User Stories, Acceptance Criteria, Edge States, Out of Scope. Requirement and story numbers are kept; removed ones say so · Related FS: FS-S6WVY (the dock, rail and peek), FS-49CQ2 (the narrow drawer and top bar sizes), FS-KP5R3 (the Drawing board), FS-KSJFR (the dashboard home) · Related ADRs: none · Governing doc: `client/docs/design-guideline.md` · Charter: drawings, D15, D17

## Summary

Navigation splits by scope. What belongs to the account sits in the top bar: Home, the Drawing
board and the account menu. Everything plan-shaped sits in the sidebar: a "Plans" heading that
opens the overview, the plan switcher and "New plan". No destination is in both bars. The logo
becomes brand only, "My Plans" leaves the account menu, and `/board` keeps the slim rail. A plan's
calendar stays where it is today, behind the plan page's Schedule card.

The look is the owner's pick C3, "Quiet ink": text first, an italic "Plans", text tabs underlined
in coral, plain plan names, and lucide icons at a 1.5 stroke only where words don't fit. The owner
changed three things in it: the current plan's mark is a very small, soft dot, almost a list
bullet; no plan unfolds into Items and Calendar rows; and the Drawing board shows a plain icon,
not a preview of the sketch. Nothing in the plan page body changes.

Client-only. No endpoint, contract, proto or migration change.

## Background: what ships today (measured 2026-12-11, base 6783dad plus the dirty tree)

- **The top bar is in `LayoutContent.tsx`**, not `Header.tsx` (`Header.tsx` is imported nowhere;
  it is dead code). Left: `PlansMenuButton` (below md) and a `Link href="/"` around `Logo` and the
  `h1` "Fireplace". Right: `HomeButton` (`/`, coral with `aria-current` on `/`), `ThemeToggle`,
  `UserProfile`.
- **Duplicate:** the logo and `HomeButton` both link `/`.
- **"My Plans" is hidden in the account menu** (`UserProfile.tsx`: Profile, My Plans, Sign Out).
  Nothing else in the chrome reaches `/myplans`.
- **The sidebar** (`Sidebar.tsx` dock + `PlansPanel.tsx` body, shared with `PlansDrawer.tsx`
  below md): a "Plans" `h2` that links nowhere, the filter, the list (active row: coral +
  `aria-current`, matched by `pathname.split('/plan/')[1]`, so milestone and note pages mark
  nothing), "New plan". The plan calendar (`/calendar?planId=`) is reached only from the plan
  page's Schedule card.
- **The dock's geometry** comes from `<html data-sidebar>`, set before first paint by
  `SIDEBAR_HEAD_SCRIPT` (`lib/sidebarState.ts`, inlined in `app/layout.tsx`); `globals.css`
  sizes the dock and main from it.
- **`/board`** does not exist yet (FS-KP5R3, I-KP5R3-5). FS-KP5R3 R19 as first written gave it no
  sidebar and no top bar; I-KP5R3-13 held its sidebar entry for this pick.
- **Icons today:** Home and the rail toggle use lucide at its default stroke (2); the theme toggle
  and the account chevron are inline SVGs. The design guideline says "keep the default stroke
  width".

## Decisions and why

Each item is marked *owner pick* (the owner chose it in a variants round: D15 for the structure,
D17 for the look) or *charter default* (not discussed; the smallest choice consistent with the
pick, with its reason).

| # | Decision | Source and reason |
|---|----------|-------------------|
| N1 | The rule is scope: the account's places on top, plan-shaped places in the sidebar. No destination in both bars | *Owner pick* (D15, variant C) |
| N2 | Top bar: brand (not a link), Home, the board item, theme, account menu | *Owner pick* (C's table) |
| N3 | Sidebar: "Plans" heading → `/myplans`, filter, list, "New plan". No Items or Calendar rows under the open plan | *Owner pick* (C's table; the sub-rows dropped by D17b) |
| N4 | The logo stops linking | *Owner pick* (D15; it duplicated Home) |
| N5 | Account menu: Profile, Sign out | *Owner pick* (C: "My Plans" moves to the Plans heading) |
| N6 | `/board` keeps the top bar and the slim rail; opening the panel there floats it over the canvas | *Owner pick* (D15; C's frames) |
| N7 | The board item shows a plain icon beside its label, not a preview of the sketch | *Owner pick* (D17c; was "a live thumbnail chip", D15) |
| N8 | Collapsed, the rail holds only the toggle; nothing in the chrome names the open plan | *Owner pick* (C as shown, its weak spot accepted; B's monogram is not imported) |
| N9–N12 | *Retired by D17c.* They settled the on-device board preview (where it is made, its empty state, its refresh, its owner). There is no preview | *Owner pick* (D17c) |
| N13 | On `/board` the rail is shown whatever the remembered state, from the first paint; the toggle there floats the panel and never writes `sidebar`; leaving `/board` shows the remembered state | *Charter default*: D15's rail without spending the user's remembered choice (FS-S6WVY R3) |
| N14 | The current plan is the one whose page `/plan/<id>` is showing, matched as today. Its milestone, note and calendar pages mark no row, as today | *Charter default* (revised for D17b): marking those routes existed for the Items and Calendar sub-rows; without them, today's rule is the smallest |
| N15 | The "Plans" heading and its "all" are one link | *Charter default*: one destination, one link |
| N16 | `/create-plan`, `/profile` and `/learning/*` mark nothing | *Charter default*: smallest; C shows none of them |
| N17 | All presentation is C3 "Quiet ink" from `scratchpad/variants-nav-c/index.html`, with the owner's changes (a) the current plan's soft dot, (b) no sub-rows, (c) a plain icon for the board | *Owner pick* (D17) |
| N18 | The board's icon is lucide `Shapes` | *Charter default*: C3 shows no board icon (its thumbnail was the icon), so the plainest lucide glyph that fits. The board draws shapes (rectangle, ellipse, line, arrow, text) and has no pen, so a pencil or pen glyph would promise a tool it lacks; `Presentation` reads as slides |
| N19 | The account shows the user's initials in a round coral avatar, filled with `--primary` | *Owner pick* (D17: C3 shows the initials avatar, as every variant in the round did). The fill is a *charter default*: the mockup's gradient isn't a token, and no token is added |

Dropped by the owner (D17c): the on-device board preview this FS first specified (made by the
board page with FS-KP5R3's thumbnail maker and kept in browser storage), and with it the
alternatives it had rejected (reading the board document in the top bar; a server-stored board
thumbnail). The board item reads nothing about the board.

## Requirements

### Where each destination lives (owner pick, C)

- **R1.** Each destination lives in exactly one bar, as this table says. *(owner pick, N1–N3)*

  | destination | top bar | sidebar |
  |---|---|---|
  | Home (`/`) | Home | |
  | All plans (`/myplans`) | | the "Plans" heading |
  | Plan switcher (filter, list) | | as today |
  | New plan (`/create-plan`) | | at the panel's foot, as today |
  | Drawing board (`/board`) | the board item | |
  | Profile (`/profile`) · Sign out | account menu | |
  | Theme | toggle | |
  | Logo and "Fireplace" | brand, not a link | |

  A plan's items (`/plan/<id>`) are its row in the list. Its calendar (`/calendar?planId=<id>`)
  is in neither bar: the plan page's Schedule card keeps its "Open calendar" link, as today. It
  is page body, not a bar, and this FS changes nothing in the page body. *(owner pick, D17b)*

### Top bar

- **R2.** The logo and the "Fireplace" title are not a link and not focusable. The `h1` stays
  (read but not shown below `sm`, as FS-49CQ2 R16 has it). *(owner pick, N4)*
- **R3.** Home stays where it is today and keeps its behaviour: it links `/` and is marked, with
  `aria-current="page"`, on `/` only. *(owner pick, N2)*
- **R4.** The **board item** (called the "board chip" in FS-KP5R3 and this FS's first draft) sits
  after Home. It is a link to `/board` with the accessible name "Drawing board", reachable by
  keyboard, and is marked, with `aria-current="page"`, on `/board`. It shows a plain icon (R27)
  beside the "Drawing board" label. It shows no preview of the board, and it reads, requests and
  stores nothing about the board. *(owner pick, N2, N7 as amended by D17c)*
- **R5.** The account menu holds **Profile** and **Sign out**, in that order. "My Plans" is
  removed. *(owner pick, N5)*
- **R6.** The theme toggle stays in the top bar. The order after the board item is theme, then
  the account. *(owner pick, C)*
- **R7.** Nothing in the top bar links to `/myplans`, a plan, or a plan's calendar. *(owner pick,
  N1)*

### Sidebar

- **R8.** The panel's "Plans" heading is a link to `/myplans`; its "all" affordance is part of
  that one link. It is marked, with `aria-current="page"`, on `/myplans`. *(owner pick N3; one
  link per charter default N15)*
- **R9.** No plan row unfolds: there are no Items or Calendar rows under the open plan, or under
  any plan. *(owner pick (D17b); this R9 first specified the two sub-rows)*
- **R10.** *Removed (D17b).* It gave the Items and Calendar sub-rows their links and marks.
- **R11.** The current plan's row is marked on `/plan/<id>`, matched as today, with
  `aria-current="page"`. Its milestone (`/plan/<id>/m/…`), note (`/plan/<id>/n/…`) and calendar
  pages mark no row, as today. *(charter default, N14 as revised for D17b)*
- **R12.** The filter, the list, the shared mark and "New plan" are otherwise unchanged in
  behaviour (FS-S6WVY R26–R32, FS-12ZMF). If the filter hides the current plan, its row is
  hidden with it, as today. Their look is R32–R35. *(charter default)*

### The board item's preview

- **R13–R17.** *Removed (D17c).* They specified an on-device preview of the board for the board
  item. There is none: the board item never shows the sketch (R4, R27), and FS-KP5R3 R49 is
  unchanged (the board's saves carry no thumbnail, and nothing here makes one).

### `/board`

- **R18.** `/board` shows the top bar (with the board item marked, R4) and, at docked widths, the
  sidebar as its **rail**, whatever the remembered state, from the first paint (the pre-paint
  script knows the path). The editor fills the rest. *(owner pick N6; first paint per charter
  default N13)*
- **R19.** On `/board` the toggle opens the panel as an **overlay** over the canvas (the canvas
  does not reflow) and closes it again. It **never writes** `sidebar`. Hover peek works as on
  every route (FS-S6WVY R21–R22). The overlay closes on `Escape`, on navigation and when focus
  leaves it. *(charter default N13; supersedes FS-S6WVY R19 and R23 on `/board` only)*
- **R20.** Leaving `/board` shows the remembered state again, with no write to `sidebar`.
  *(charter default, N13)*
- **R21.** Below md, `/board` behaves as every route: the top bar's menu button and the drawer
  (FS-49CQ2), no rail. *(owner pick, C's 390px frames)*

### Collapsed and narrow (owner pick, C)

- **R22.** Collapsed (hidden), the rail holds only the toggle (FS-S6WVY R17, unchanged). Peeking
  shows the panel with the heading link. Nothing in the chrome names the open plan while
  collapsed. *(owner pick, N8: C's accepted weak spot)*
- **R23.** Below md the top bar holds, left, the menu button and the logo (not a link); right,
  Home, the board item, the theme toggle and the account. Below `sm`, Home and the board item
  show only their icons, their labels read but not shown (R28). Every control keeps FS-49CQ2
  R17's 40×40 tap target, and the bar fits 375px. *(owner pick, C's 390px frames)*
- **R24.** The drawer shows the same panel as the dock, the heading link included (FS-49CQ2 R4).
  A tap on any of its links closes it (FS-49CQ2 R5, R8). *(owner pick)*

### Presentation: C3 "Quiet ink" (owner pick (D17))

- **R25.** The chrome's look is C3 "Quiet ink" from the variants round on C
  (`scratchpad/variants-nav-c/index.html`, C3), with the owner's changes (a)–(c), as R26–R36
  say. Where they are silent, today's tokens and controls hold (`FOCUS_RING`, the 40×40 and
  `md:h-8` sizes). No new colour token and no raw colour: every colour comes from a token defined
  in both themes, coral being `--primary`. Sizes follow the C3 source mapped to the nearest
  Tailwind step. *(owner pick (D17))*

Top bar

- **R26.** Home and the board item read as **words, not buttons**: `muted-foreground`, turning
  `foreground` on hover, with no hover fill, no border and no background. The current one is
  `foreground` and semibold, with a small coral dot (about 5px, round, with a soft glow of the
  same coral) centred just under its word. Apart from the avatar's fill (R30) and the focus
  ring, that dot is the bar's only coral. *(owner pick (D17), C3)*
- **R27.** The board item shows lucide **`Shapes`** at 16px with a 1.5 stroke before its "Drawing
  board" label, in the item's own text colour, where C3 showed a 22px square of the sketch. The
  icon is plain: no frame, fill, ring or tint, and it doesn't change on `/board` beyond following
  the item's text colour; R26's dot marks the place. *(owner pick (D17c); the icon is charter
  default N18)*
- **R28.** From `sm`, Home is the word alone, with no icon, and the board item is its icon and
  word. Below `sm`, Home is lucide `House` and the board item is `Shapes`, each at a 1.5 stroke,
  their words read but not shown (as Home's label is today). *(owner pick (D17), C3: icons only
  where words don't fit)*
- **R29.** A small space, not a divider, separates the board item from the theme toggle. The
  theme toggle shows lucide `Moon` or `Sun` at a 1.5 stroke in place of today's inline glyphs;
  which shows in which theme is as today. *(owner pick (D17), C3)*
- **R30.** The account control is a round avatar showing the user's initials (the first letters
  of the first and last words of the name, one letter for a one-word name, upper case), filled
  `bg-primary` with `text-primary-foreground`. It replaces today's name and chevron. The button's
  accessible name is the user's name. The menu opens with the name as a plain first line (not a
  menu item), then Profile and Sign out (R5). While the name loads the avatar keeps its size and
  shows no letters. *(owner pick (D17), C3 as shown, N19)*
- **R31.** The top bar's other icons, the drawer's menu button (lucide `Menu`) and the rail's
  toggle (lucide `PanelLeftClose` / `PanelLeftOpen`), use a 1.5 stroke. *(owner pick (D17), C3)*

Sidebar

- **R32.** The heading reads "Plans" in italic, medium weight, a step larger than today
  (`text-xl`), followed by a small muted lowercase "all" (no "›"), both inside the one link (R8).
  No hover fill: on hover "all" turns `foreground` and is underlined. On `/myplans` the word
  "Plans" is coral; there is no fill. The link's accessible name stays "Plans, all plans".
  *(owner pick (D17), C3)*
- **R33.** The filter is **text tabs**: no track and no raised background. Inactive tabs are
  `muted-foreground`; the active one is `foreground`, medium weight, underlined with a 1.5px coral
  line. Behaviour and `aria-pressed` are unchanged. *(owner pick (D17), C3)*
- **R34.** Plan rows are plain names in `foreground` at reduced emphasis, full `foreground` on
  hover, with no hover fill; today's coral bar at the row's edge is removed. The **current plan**
  (R11) is coral and medium weight, with **a very small, soft dot** before its name: about 4px,
  round, coral at reduced opacity, with no glow, centred on the name's line, so it reads almost
  as a list bullet. No other row has a dot. The shared mark and the focus ring are unchanged.
  *(owner pick (D17a), the owner's "very small and sweet"; C3 had a 6px glowing dot)*
- **R35.** "New plan" is plain `muted-foreground` text, "+ New plan", with no border, fill or
  icon; `foreground` on hover. Its link is unchanged. *(owner pick (D17), C3)*
- **R36.** In the chrome, icons are lucide only, at a 1.5 stroke, and appear only where words
  don't fit: Home below `sm`, the board item, the theme toggle, the rail toggle and the drawer's
  menu button. The heading, the filter, plan rows and "New plan" have none. This is the chrome's
  exception to the design guideline's "keep the default stroke width", and the guideline records
  it. *(owner pick (D17), C3)*

## User Stories

1. As a user, I want the top bar to hold only places that are mine, so that I can tell what's
   account-wide from what belongs to a plan.
2. As a user, I want everything about plans on the left, so that plans stay the centre of the
   app.
3. As a user, I want each destination in one place only, so that I don't wonder whether two
   links go to different places.
4. As a user, I want Home where it has always been, so that the change costs me nothing.
5. As a user, I want the Drawing board one click away from any page, so that I can sketch the
   moment an idea comes.
6. As a user, I want the Drawing board to read as a quiet word with a plain icon, so that the top
   bar stays calm. *(revised for D17c: was "show my sketch")*
7. As a user who hasn't drawn yet, I want the board item to look the same as for anyone else, so
   that nothing about it looks empty or broken. *(revised for D17c)*
8. *Removed (D17c): a new device before it has a preview.*
9. *Removed (D17c): never showing another account's sketch.* (Nothing of the board shows.)
10. As a user, I want to reach all my plans from the sidebar's "Plans" heading, so that the
    overview isn't hidden in the account menu.
11. As a user, I want the account menu to hold only my profile and sign-out, so that it reads as
    "me", not as navigation.
12. As a user inside a plan, I want its calendar still reachable from the plan page's Schedule
    card, so that dropping the sidebar's sub-rows loses nothing. *(revised for D17b)*
13. *Removed (D17b): the sidebar marking the plan on its calendar.*
14. *Removed (D17b): the plan and its Items marked on milestone and note pages.*
15. As a user on the board, I want the board item marked, so that I know I'm on the board.
16. As a user on `/myplans`, I want the "Plans" heading marked, so that the overview has a "you
    are here" too.
17. As a user, I want the logo not to be a second Home, so that there is one way home and the
    brand is just the brand.
18. As a user on the board, I want the slim rail still there, so that my plans are one click away
    while I sketch.
19. As a user on the board, I want the opened panel to float over the canvas, so that my drawing
    doesn't jump sideways.
20. As a user who keeps the sidebar open, I want visiting the board not to change that choice, so
    that every other page looks as I left it.
21. As a user reloading the board, I want the rail on the first frame, so that the canvas doesn't
    shift.
22. As a user with the sidebar hidden, I want the rail to stay quiet and the peek to show the
    whole panel, so that hiding still means hiding.
23. As a phone user, I want Home, the board and my account in the top bar at 375px, so that I can
    reach them with a thumb.
24. As a phone user, I want the drawer to show the same Plans heading, so that the phone isn't a
    lesser app.
25. As a phone user, I want a tap on a drawer link to close the drawer, so that I see the page I
    chose.
26. As a keyboard user, I want the board item and the heading link in the tab order with names
    and a focus ring, so that I can navigate without a mouse.
27. As a screen-reader user, I want the current place announced (`aria-current`), so that I know
    where I am without seeing the marks.
28. *Removed (D17c): a fresh sketch showing in another tab's chip.*
29. As a user, I want the navigation to read as text rather than buttons, so that the chrome
    takes as little attention as possible from my plans. *(D17)*
30. As a user, I want my current plan marked by a small soft dot rather than a loud bar, so that
    the list stays calm and still tells me where I am. *(D17a)*
31. As a user, I want the place I'm on in the top bar marked by a small coral dot under its word,
    so that "where am I" is there when I look for it. *(D17)*
32. As a phone user, I want icons where the words don't fit, so that the bar still fits my
    screen. *(D17)*
33. As a user, I want my initials in the top bar instead of my full name, so that a long name
    never crowds the bar. *(D17)*
34. As a screen-reader user, I want the avatar to be announced with my name, so that I know whose
    account menu it opens. *(D17)*

## Acceptance Criteria

Top bar
- [ ] The logo and "Fireplace" are not inside a link and take no focus; the `h1` is still in the
      document.
- [ ] Home links `/` and carries `aria-current="page"` only on `/`.
- [ ] The board item is a link to `/board` named "Drawing board", after Home; `aria-current="page"`
      on `/board` only.
- [ ] The board item renders no image or thumbnail and makes no board request on any route (a
      test spies on the board API).
- [ ] The account menu lists Profile then Sign out, and no "My Plans".
- [ ] No top-bar link points at `/myplans`, `/plan/…` or `/calendar…`.

Sidebar
- [ ] The "Plans" heading is one link to `/myplans` (the "all" inside it), `aria-current="page"`
      on `/myplans`.
- [ ] On `/plan/<id>`, `/plan/<id>/m/<mid>`, `/plan/<id>/n/<nid>` and `/calendar?planId=<id>` no
      plan shows Items or Calendar rows.
- [ ] The current plan's row carries `aria-current="page"` on `/plan/<id>` only, as today.
- [ ] Filter, list, shared mark and "New plan" behave as before (existing behaviour tests pass;
      tests that asserted today's look are updated with R32–R35).

`/board`
- [ ] At docked widths with `sidebar=open`, `/board` paints the rail on the first frame, with the
      top bar and the board item marked.
- [ ] The toggle on `/board` floats the panel over the canvas (no offset change) and never writes
      `sidebar` (a test spies on storage writes); `Escape`, navigation and focus-out close it.
- [ ] Navigating from `/board` to `/` with `sidebar=open` shows the sidebar open, with no write.
- [ ] Below md, `/board` shows the menu button and drawer, no rail.

Collapsed and narrow
- [ ] Collapsed, the rail holds only the toggle; a peek shows the heading link.
- [ ] At 375px the top bar fits without overflow: menu, logo, Home (icon), board item (icon,
      named), theme, account, each at least 40×40.
- [ ] The drawer shows the heading link; tapping any link closes it.

Presentation: C3 "Quiet ink" (each *owner pick (D17)*)
- [ ] Home and the board item have no fill, border or background at rest or on hover; the current
      one is semibold `foreground` with a small coral dot under its word; nothing else in the top
      bar is coral apart from the avatar. *(owner pick (D17))*
- [ ] The board item shows lucide `Shapes` with `strokeWidth` 1.5 before "Drawing board", and no
      thumbnail, frame or ring, on every route including `/board`. *(owner pick (D17c))*
- [ ] From `sm` Home shows its word and no icon; below `sm` Home shows `House` and the board item
      `Shapes`, their words in the accessible name but not shown. *(owner pick (D17))*
- [ ] The theme toggle, the rail toggle and the drawer's menu button render lucide icons with
      `strokeWidth` 1.5; no inline SVG glyph is left in the top bar. *(owner pick (D17))*
- [ ] The account control shows the user's initials in a round `bg-primary` avatar, is named with
      the user's name, and its menu shows the name, then Profile, then Sign out. *(owner pick
      (D17))*
- [ ] The heading shows italic "Plans" and a lowercase "all" with no "›", in one link; "Plans" is
      coral on `/myplans`, with no fill. *(owner pick (D17))*
- [ ] The filter is text tabs: no track, the active tab underlined in coral, `aria-pressed`
      unchanged. *(owner pick (D17))*
- [ ] The current plan's name is coral with a dot no wider than about 4px, soft (reduced opacity),
      with no glow; no other row has a dot; no coral bar is left on any row. *(owner pick (D17a))*
- [ ] "New plan" is plain text "+ New plan" with no border, fill or icon. *(owner pick (D17))*
- [ ] Checked in light and dark, sidebar open, collapsed and peeking, on `/`, a plan, `/myplans`
      and `/board`, at desktop width and 375px. *(owner pick (D17))*

General
- [ ] No new colour token and no raw colour (R25); both themes checked.
- [ ] `client/docs/design-guideline.md` records the chrome's 1.5-stroke exception (R36).
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Edge States

| Situation | Behaviour |
|---|---|
| Never drew on the board, new device, storage blocked | The board item looks and works the same: icon and word, links `/board` (R4, R27). |
| `/board` reload with `sidebar=open` | Rail on first frame; no write (R18, R20). |
| Panel opened on `/board`, user navigates away | Overlay closes; the destination shows the remembered state (R19, R20). |
| Collapsed inside a plan | Nothing in the chrome names the plan; the page title does (R22, accepted). |
| Current plan filtered out | Its row, and its dot, are hidden; the filter is the user's choice (R12). |
| On a plan's milestone, note or calendar page | No row is marked, as today (R11). The calendar is reached from the plan page's Schedule card (R1). |
| Plan list fails to load | The heading link still works; the list shows its error row as today. |
| `/create-plan`, `/profile`, `/learning/*` | Nothing marked (N16). |
| Drawer open, tap Home or the board item | Navigates; drawer closes (FS-49CQ2 R8). The logo is no longer a link. |
| The user's name is still loading | The avatar keeps its size with no letters; its accessible name is today's loading text (R30). |
| No name (today's "User" fallback) | The avatar shows "U" (R30). |
| A one-word or very long name | One initial, or two; the avatar never grows, so the bar never overflows (R30). |

## Out of Scope

- **Items and Calendar rows under the open plan**, and marking a plan on its milestone, note or
  calendar pages. Dropped by the owner (D17b); today's matching stays (R11).
- **Any preview of the board in the top bar**: on-device or server-stored, and the board item
  reading the board document. Dropped by the owner (D17c).
- B's monogram or any rail content beyond the toggle; a breadcrumb; naming the plan in the
  collapsed chrome.
- The other variants' looks (C1, C2, C4), C4's custom glyphs, and the mockup's avatar gradient.
- The plan page body, the Schedule card and its "Open calendar".
- The plan drawing page (FS-KP5R3 R46, `/plan/<id>/d/<itemId>`): D15 doesn't cover it, so it
  keeps whatever FS-KP5R3 says.
- `/learning/genai`, `/learning/microservices`: linked from nowhere today, and stay so.
- Removing the dead `Header.tsx`.
- Editing FS-49CQ2: its R16 clause "still linking home" and its "tap Home or the logo" edge row
  are overridden here, not amended there.
- Drawing counts per plan in the sidebar (charter Out).
