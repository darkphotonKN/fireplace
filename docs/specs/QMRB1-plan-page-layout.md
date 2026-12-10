# FS-QMRB1: Rearrangeable plan page layout

> Status: shipped · SPECIFICATION.md: client `## Layout` "Rearrangeable plan page with optional sections"; api-gateway `## Preferences` "Plan page layout stored per account" → this FS · Builds on: FS-043WP (R2: the plan layout's surrounding blocks, amended here, see §Amendments to FS-043WP; R3 still holds) · Related FS: FS-7VZMC (the widgets that sit in this layout, their registry and on-hidden actions; their behaviour is theirs), FS-49CQ2 (narrow-screen rules), FS-KSJFR (the "most recently updated" plan order), FS-12ZMF (shared plans) · Related ADRs: docs/adr/0021-client-only-preferences-live-in-the-gateway.md, docs/adr/0020-account-preferences-live-in-the-owning-service.md, docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0002-contract-planes-code-first-openapi.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md

## Summary

A planner can rearrange the plan page below its title card: move the four sections (Day plan,
Items, Schedule, Recommended videos), hide Recommended videos, and place small widgets beside a
section or in a row of their own. The arrangement is one **layout** per account, stored by
api-gateway, the same on every plan and every device. A planner who never opens the editor sees
today's page, unchanged.

Terms: **section**, **widget** and **layout**, and the **row rule**, are client terms defined in
`client/CONTEXT.md` (§Plan page layout) and used here exactly. **Schedule** is the calendar block
(`CalendarCard`); **Items** is the middle card, whose slot holds Items, a milestone page or a
note page by route (FS-043WP R2). **Edit mode**, **Customize layout**, **Reset to default** and
**Done** name the editor and its controls; they name UI, not domain concepts, so they get no
glossary rows.

## Background: what ships today

- `client/src/app/plan/[planId]/layout.tsx` stacks full-width blocks in a fixed order under the
  title card: Day plan (`DayPlanSection`), the middle card (`{children}`, route-swapped), Schedule
  (`CalendarCard`), Recommended videos (an inline card fed by `getSuggestedVideos(planId)`,
  fetched on every mount). `layout.test.tsx` pins that order and FS-043WP R3 (no remount between
  routes).
- No account preference lives in the gateway yet. The gateway already holds local packages with
  their own tables (`internal/notes`, `internal/useranalytics`) registered in `config/api.go`
  and built in `config/routes.go`. Its `users` table (migration `000023`) is in the same
  database. The last migration is `000023`.
- `@dnd-kit/core` and `@dnd-kit/sortable` are installed and used by `Todo` and `ChecklistGrid`
  (`client/src/components/SortableItem.tsx`, `client/src/lib/sortableCollision.ts`).
- Nothing records a "last-opened plan" today, on the server or the device.
- `/myplans` (`client/src/app/myplans/page.tsx`) is the plans page.

## Decision sources

Every requirement carries its source:

- **owner decision**: locked with the owner in scoping on 2026-12-11 (round-2 mock-ups, "lock
  it"). Not run through challenge-me.
- **charter default D1–D9 / Storage / Bounds**: the run's charter defaults, approved by the owner,
  which settle the draft's open questions. Each states its reason.
- **derived default**: filled here where neither said, picked as the reading that adds the
  least. Each states its reason and is open to the owner at review.

## Requirements

### The layout model (shared by the gateway and the client)

1. **R1. Ids.** Sections: `day_plan`, `items`, `schedule`, `videos`. Widgets: `pomodoro`,
   `scratchpad`, `today_tally`, `break_reminder`. These eight are the whole vocabulary in v1.
   *Charter default D1. Reason: snake_case ids that read as the section or widget they name, and
   that both sides can share without a mapping.*
2. **R2. Always on, hideable.** `day_plan`, `items` and `schedule` are **always on**: they can
   move but never hide. `videos` and every widget are **hideable**. *Owner decision.*
3. **R3. The layout document.** A layout is `rows` (top to bottom) plus `hidden` (a set of
   hidden ids). A row is `{ section?, widgets, side }`:
   - `section`: at most one section id; absent for a widget row;
   - `widgets`: widget ids in order: top to bottom in a side column beside a section, left to
     right in a widget row;
   - `side`: `left` or `right`, the side of the section the widget column sits on. It only means
     something on a row with a section and at least one widget; on every other row (a section
     alone, a widget row) it's stored as `right` whatever was sent, and ignored.
   *Derived default (the wire shape). Reason: one field per row makes "two sections in a row"
   unrepresentable, and an explicit `hidden` list is what lets R8 tell a hidden `videos` from a
   missing one.* *Coordinator decision (charter), review round 1: `side` is normalised to
   `right` on any row that isn't a section with widgets, not just filled when omitted; this
   rule wins over R8's fill. Reason: one stored value for a meaningless field, so a stored
   layout reads the same however it was sent.*
4. **R4. The row rule.** A layout is valid when all of these hold:
   - (a) every row is a section alone, a section with one or two widgets beside it, or one or
     two widgets with no section; no row is empty;
   - (b) two sections never share a row (structural, R3);
   - (c) each id appears at most once across all rows and `hidden`;
   - (d) `day_plan`, `items` and `schedule` each appear in a row, and none is in `hidden`;
   - (e) `hidden` holds only hideable ids;
   - (f) every id is one of R1's.
   A hideable id that appears nowhere is allowed (R8 places it on read). *Owner decision (the
   rule) and charter default D2 (the validation list). Reason: the owner wanted left and right
   only where a widget is involved, so the page never becomes a free grid.*
5. **R5. The default layout.** Rows `day_plan`, `items`, `schedule`, `videos`, each alone;
   `hidden` holds the four widgets. This is today's page. *Owner decision: "by default, it's set
   up how it is now".*

### Gateway (api-gateway)

6. **R6. Its own package and table.** A new package `services/api-gateway/internal/planlayout`
   owns the layout: model, validation (R4), repository, service and the typed operations. A
   migration `<next>_create_plan_layouts_table` (it takes the next free number in
   `services/api-gateway/migrations/` when it lands; FS-7VZMC adds a gateway migration too, so
   the number isn't fixed here) creates `plan_layouts (user_id UUID PRIMARY KEY
   REFERENCES users(id) ON DELETE CASCADE, layout JSONB NOT NULL, created_at, updated_at)`, one
   row per user, no plan in the key. The cascade is the purge on user deletion that ADR-0021
   names as a cost. *Charter default Storage. Reason: ADR-0021, a preference only the client reads
   lives in the gateway, in its own package and table keyed by user id; not on `users`
   (ADR-0020).*
7. **R7. Read: `getPlanLayout`.** `GET /api/preferences/plan-layout` returns the caller's stored
   layout, or the default (R5) when there is no row. A read never writes a row. The user id
   comes from the verified token (ADR-0001, ADR-0020 rule 3). There is no plan in the request
   and no plan-access check. *Charter default D2. Reason: the layout is an account preference,
   not plan-scoped (ADR-0020 rule 3).*
8. **R8. Write: `setPlanLayout`.** `PUT /api/preferences/plan-layout` takes a whole layout. The
   service checks R4; if it holds, it normalises `side` and upserts the caller's row, and
   returns the layout as stored. Normalising: on a section row with widgets, `side` is kept as
   sent, or `right` where omitted; on any other row it is `right` whatever was sent (R3). If R4
   fails for any reason, unknown ids included, nothing is written and the answer is
   `400 · VALIDATION_FAILED` (`apierr.Refusal`), with a `detail` naming the first broken clause.
   *Charter default D2 (validate and refuse); the code is R10's.* *Coordinator decision
   (charter), review round 1: R3 wins over R8; the write normalises `side`, not only fills it.*
9. **R9. One place per rule.** The request schema carries only shape: types, the `side` enum,
   strictness (an unknown member is `422`), and abuse caps (at most 16 rows, 16 widgets per row
   and 16 hidden ids, ids at most 64 characters). The schema does **not** encode the row rule;
   ids are strings, not an enum. A cap breach or a malformed body is `422 · VALIDATION_FAILED`;
   a rule breach is `400 · VALIDATION_FAILED`. *Derived default. Reason: ADR-0005's split. The
   row rule is a domain rule and the gateway owns it (ADR-0021), so it lives in one validator.
   Ids stay strings because an enum on the response would make every new widget id a
   breaking-looking contract change, and the client has to tolerate unknown ids on read anyway
   (R14).*
10. **R10. No new errcode.** A rule breach or an unknown id answers the existing
    `VALIDATION_FAILED` with status 400 (the domain layer), as FS-F6AEE's archived-source refusal
    does; a malformed body answers it with 422 (the shape layer). Nothing in `common/` changes.
    *Coordinator's instruction, overriding the charter's D2 note to add a code to
    `common/errcode`. Reason: a new code earns its place only when a client must tell a failure
    apart (`docs/agents/contract.md`), and here it needn't. The client never sends an invalid
    layout on purpose, and for a 400 or a 422 alike it does the same thing: offer Reset to
    default (R31).*
11. **R11. Last write wins.** No version or `updatedAt` travels with the layout; a later PUT
    replaces an earlier one, from any device. *Charter default D9. Reason: it's a personal
    preference, not shared data, and a conflict would only cost a re-arrangement.*
12. **R12. Reset is a PUT.** There is no DELETE operation. Reset to default PUTs R5's layout.
    *Charter default D4. Reason: one write path; "no row" and "the default row" read the same.*
13. **R13. Contract.** Both operations are registered through Huma beside the other operations
    in `config/api.go` (`Secured`, behind `protect`), so they land in the generated
    `openapi.yaml` and the generated TS client. `make -C services/api-gateway openapi client` is
    how both are produced, never by hand. `make -C services/api-gateway gates` is green and the
    contract diff is additive only: no existing operation changes shape. *Charter default
    Bounds; `docs/agents/contract.md`.*

### Client: reading and rendering the layout

14. **R14. Normalise on read.** A pure model module `client/src/lib/planLayout.ts` holds R1's ids,
    the default (R5), the rule check (R4) and `normalize`, which turns any stored layout into a
    valid one:
    - unknown ids are dropped, from rows and from `hidden`;
    - a repeated id is kept only where it first appears (rows top to bottom, then `hidden`);
    - an always-on section found in `hidden` is taken out of it;
    - a row with more than two widgets keeps its first two; the rest go to `hidden`;
    - a row left empty is removed;
    - a known section missing from the rows (and, for `videos`, not in `hidden`) gets a row of
      its own at its default position: directly after the row holding the nearest section that
      precedes it in R5's order, or at the top if none does;
    - a known widget missing everywhere goes to `hidden`;
    - a visible widget with no registry entry (R22) goes to `hidden`.
    *Charter default D7. Reason: a layout saved by an older or newer build never breaks the page,
    and adding a widget later never breaks old layouts.* The last bullet is a derived default
    from R22. *Coordinator decision (charter), review of I-QMRB1-2: a widget with no registry
    entry is hidden before the two-widget cap applies, so a row `[unbuilt, a, b]` keeps `[a, b]`.
    Reason: an unbuilt widget takes no space (R22), so it shouldn't cost a built one its place.*
15. **R15. Fetched once, shared.** The client reads the layout once per app load through
    `client/src/api/planLayout.ts` (the generated client, ADR-0002), keeps it in memory, and
    reuses it on every plan and route. A successful save updates the kept copy. *Derived
    default. Reason: the layout is account-wide, so a plan switch has nothing new to fetch.*
16. **R16. Nothing mounts before the layout is known.** Until the first read settles, the area
    under the title card shows a quiet placeholder and mounts no section. *Derived default.
    Reason: mounting today's order first and then moving sections would remount them (R20) and
    could fetch videos the layout hides (R21).*
17. **R17. A failed read.** If the read fails, the page renders the default layout and
    **Customize layout** is disabled, with a tooltip that the layout couldn't load. It is not
    retried until the next app load. *Derived default. Reason: editing from a default the user
    never chose would overwrite their stored layout on the first save.*
18. **R18. Rows on wide screens (md and up).** Rows render top to bottom. A section alone is full
    width. A section with widgets puts a widget column about 300px wide on its `side`, widgets
    stacked in order, and the section takes the rest. A widget row shows its widgets side by
    side, each half the width; a single widget in a widget row takes the left half. *Owner
    decision (the column beside a section, the pair); the lone widget's width is a derived
    default. Reason: a widget alone in a row is still a widget (`client/CONTEXT.md`), so it
    doesn't stretch to full width.*
19. **R19. Narrow screens (below md).** The same layout renders in one column: a section's widget
    column drops below the section whatever its `side`, and a widget pair stacks. *Owner
    decision; FS-49CQ2's breakpoint.*
20. **R20. The title card and the route slot.** The title card is not part of the layout and stays
    on top. The `items` section holds the route slot (`{children}`): the layout moves the card,
    never the route. FS-043WP R3 still holds: moving between the plan, a milestone page and a
    note page remounts and refetches no section. Further, **no section remounts when the layout
    changes** (a move, a hide of another block, a Reset). A flat, keyed render placed by CSS grid
    is the expected way; nesting sections in per-row wrappers is not, because moving a section
    to another row would change its parent. Widgets may remount on a move; their state is
    theirs (FS-7VZMC). *Owner decision (title card, route slot) and derived default (no remount
    on a layout change). Reason: Items holds paging, composer and search state, and Todo is the
    page's costliest fetch.*
21. **R21. Hidden means not fetched.** When `videos` is hidden, the Recommended videos section is
    not mounted and `getSuggestedVideos` is never called, not just left unrendered. Showing it
    mounts it, which fetches then. *Owner decision and charter default D8. Reason: a hidden
    block shouldn't cost a request. This doesn't fix the model call behind `SuggestVideos` on a
    read path (ADR-0019); that is its own task (Out of Scope).*
22. **R22. Widget slots through FS-7VZMC's registry, and only built widgets are offered.** The
    layout mounts a widget **only** through FS-7VZMC's registry,
    `client/src/components/widgets/registry.ts` (FS-7VZMC R3, built by I-7VZMC-1). Each entry
    gives an id's title, its component (given the plan id) and an optional **on-hidden action**.
    This FS defines no registry of its own. A widget whose component isn't built yet has no
    entry. The editor lists **only widgets that have a registry entry**, and there is no
    placeholder for an unbuilt widget. *Derived default (the charter asked for a pick), on
    FS-7VZMC's seam. Reason: placeholders would show users "coming soon" boxes whenever a layout
    ships ahead of a widget. Listing only built widgets means a registry with no entries gives
    exactly today's page.*

    **On-hidden actions (FS-7VZMC R4).** The layout calls a widget's on-hidden action, where it
    has one:
    - when the user hides it (R28), and when Reset to default (R29) hides a widget that was
      showing;
    - when the layout first **read** on this device (R15) has that widget hidden, R14's
      normalisation included. That covers a widget hidden on another device: the Pomodoro pauses
      and the Break reminder turns off. These calls happen once, after the read settles.
    After a **failed** read (R17) no on-hidden action is called, because the user's real layout
    is unknown and a network blip mustn't pause a running timer. A hidden widget is never
    mounted. *Coordinator's seam from FS-7VZMC R3/R4.*

### Client: edit mode

23. **R23. Customize layout.** The plan page's title card carries a **Customize layout** control.
    It turns edit mode on; in edit mode it is replaced by the edit bar (R24). It is disabled
    while the layout is loading and after a failed read (R17). *Owner decision.*
24. **R24. The edit bar.** In edit mode a bar under the title card shows **Reset to default** and
    **Done**, the hidden list (R28), and the save state (R30, R31). Sections and widgets keep
    working while the editor is open. *Owner decision (Reset, Done); derived default (content
    stays usable). Reason: the handle is the only edit target, so there is nothing to block.*
25. **R25. Outlines and handles.** In edit mode each visible section and widget has a dashed
    outline and a handle with ↑ ↓ ← →, and, for a hideable one, **Hide**. Each control is a
    button labelled with its effect and target ("Move Schedule up", "Hide Recommended videos")
    and is disabled where it would change nothing. Focus stays on the pressed button after a
    move. *Owner decision (outline, handle, arrows); derived default (labels, focus). Reason: the
    arrows are the keyboard path (D5), so they have to be usable without sight of the page.*
26. **R26. Section arrows.**
    - ↑ / ↓ moves the section's whole row one row up or down, its widgets with it. Disabled at
      the top / bottom.
    - ← / → moves the section to that side of its row, which puts its widget column on the other
      side. Disabled when the row has no widgets, or the section is already on that side.
    *Owner decision (round-2 mock-up).*
27. **R27. Widget arrows.**
    - ← / →, beside a section: puts the widget column on that side of the section. Disabled on the
      side it's already on.
    - ← / →, in a two-widget row: swaps the pair (← enabled on the right widget, → on the left).
      Disabled in a one-widget row.
    - ↑ / ↓, in a two-widget stack beside a section: first swaps within the stack (↑ on the lower
      widget, ↓ on the upper one).
    - Otherwise ↑ / ↓ moves the widget out of its row to the next row in that direction **if that
      row has room** (a section row with fewer than two widgets, or a one-widget row). Moving up,
      it joins at the bottom of a stack or the right of a widget row; moving down, at the top or
      the left. A section row with no widgets keeps its `side` (default `right`).
    - If that row has no room, or there is no row in that direction, the widget gets a new widget
      row of its own just past that row (or at that end of the page).
    - A row the widget leaves empty disappears. Disabled when the widget is already alone in the
      first row (↑) or the last row (↓).
    *Owner decision (round-2 mock-up); the join position and the end-of-page case are derived
    defaults. Reason: they're the readings where one more press keeps moving the same way.*
28. **R28. Hide and show.** **Hide** moves a hideable item to `hidden`. Hiding a section that has
    widgets leaves those widgets in its place as a widget row. The edit bar's hidden list shows
    every hidden item that can be shown (`videos`, and widgets with a registry entry, R22), each
    with **Show**. Show gives a section a row of its own at the bottom of the page, and a widget
    a new widget row of its own at the bottom. Hiding a widget calls its on-hidden action (R22).
    *Owner decision (hide); derived default (the
    hidden list and where Show puts things). Reason: every widget starts hidden (R5), so showing
    one is how a widget is added; the bottom is the one place that never breaks R4.*
29. **R29. Reset to default and Done.** Reset to default replaces the layout with R5 at once and
    saves it like any other change (R30), with no confirm; edit mode stays on. Done leaves edit
    mode; it saves nothing itself, but flushes a pending save at once (R30). *Charter default D3
    and D4. Reason: changes are already saved as they happen, so Done only ends editing; Reset
    is undone by rearranging, so a confirm would only slow it.*
30. **R30. Saving.** Every change shows at once (optimistic) and schedules a PUT of the whole
    layout, debounced about 500 ms; changes inside the window coalesce into one PUT. At most one
    PUT is in flight; a change made meanwhile is sent once it settles, so this device's last
    change is the one stored. A pending save is also flushed when the plan page unmounts. The
    edit bar shows "Saving…" while a save is pending or in flight and "Saved" after. *Charter
    default D3. Reason: no lost arrangement if the tab closes, and no Save button to forget.*
31. **R31. A failed save.** The layout stays as the user arranged it. The edit bar (or, outside
    edit mode, a toast) says "Couldn't save your layout." with **Retry**; the next change or
    Retry PUTs the current layout again. On `VALIDATION_FAILED` (400 or 422), switched on the
    code (ADR-0004), it says "This layout couldn't be saved." and offers **Reset to default** instead
    of Retry. A layout never saved is lost when the page is left; the next load shows the last
    stored one. *Derived default. Reason: the save is a whole-document PUT, so any later success
    saves everything, and rolling the page back under the user mid-edit would be worse than a
    message.*
32. **R32. Edit mode across routes.** Edit mode is state of the plan page's layout, so it stays on
    while moving between the plan, a milestone page and a note page of the same plan, and ends
    when the user leaves the plan. *Derived default. Reason: the layout component persists across
    those routes (FS-043WP R3); ending it there would need a rule of its own.*

### Client: drag and drop

33. **R33. Drag ships with the arrows.** Each handle has a drag grip (`@dnd-kit/core`,
    `@dnd-kit/sortable`, already installed; no new dependency). In edit mode, dotted **slots**
    show where an item can go:
    - a slot **between rows**, and above the first and below the last, takes a section or a
      widget; a section dropped there gets a row of its own, a widget a widget row of its own;
    - a **beside** slot appears next to any row with room (a section row with fewer than two
      widgets, a one-widget row) and takes widgets only. On a section row with no widgets it
      shows on both sides and the drop sets `side`; otherwise it shows on the row's `side` and
      the widget joins at the bottom of the column (the right of a widget row);
    - dragging a section out of a row with widgets leaves those widgets behind as a widget row;
    - an entry in the hidden list can be dragged into a slot, which shows it there;
    - dropping an item where it already is, or outside a slot, changes nothing.
    A drop is a change like any other (R30). Drag uses a pointer sensor; touch drag is not
    required, because the arrows are the touch and keyboard path. *Charter default D5 (both in
    v1); owner decision (the slots); derived default (the hidden list as a drag source, sensors).
    Reason: the arrows already cover keyboard and touch, so drag adds the mouse path without a
    second accessibility design.*

### Client: the plans page entry

34. **R34. Customize layout on the plans page.** `/myplans` shows a **Customize layout** link to
    `/plan/<id>?edit=1` for the last-opened plan (R35). It's hidden while the plan list loads,
    when it fails, and when the user has no plans. *Charter default D6. Reason: the layout is
    account-wide, so any plan can host the editor, and "you can jump from there" (owner).*
35. **R35. The last-opened plan.** When a plan page loads its plan successfully (not a 404), the
    client stores the plan id on this device (`localStorage`, key `lastOpenedPlanId`). On
    `/myplans` the link uses that id if it's in the user's plan list, otherwise the plan with the
    latest `updatedAt` (the order FS-KSJFR R36 uses). *Derived default. Reason: nothing records a
    last-opened plan today; ADR-0020 rule 5 keeps on-device view state in `localStorage`, and
    this needs no endpoint.*
36. **R36. `?edit=1`.** A plan URL with `edit=1` opens edit mode once the layout has loaded, then
    removes the parameter from the URL (replace, no history entry), so a reload or a shared link
    doesn't reopen it. If the read failed (R17), edit mode doesn't open and the parameter is
    still removed. *Charter default D6 (the param); derived default (consumed once).*

### Shared plans

37. **R37. The layout is the viewer's.** A member sees their own layout on a shared plan, never the
    owner's; nothing about the layout is stored on the plan. *Owner decision.*

## Amendments to FS-043WP

FS-043WP R2 fixes the order of the plan's surrounding blocks (title card and Day plan above the
middle slot, Calendar and Recommended videos below). From this FS on, that order is **the
default layout** (R5): the title card stays on top, and the user's layout decides where Day
plan, the middle card (the `items` section), Schedule and Recommended videos sit. FS-043WP R3
(nothing remounts or refetches between routes) is unchanged and is restated in R20. FS-043WP's
own text is not edited.

## User Stories

1. As a planner, I want to move the Day plan, Items, Schedule and Recommended videos sections up and down, so that the page reads in the order I work.
2. As a planner, I want a widget beside a long section, so that the section is shorter and the widget is in view while I work.
3. As a planner, I want up to two widgets stacked beside a section, so that I can keep a timer and a note next to my items.
4. As a planner, I want to choose whether the widgets sit left or right of a section, so that the page suits how I read.
5. As a planner, I want two widgets side by side in a row of their own, so that small blocks don't each take a full width.
6. As a planner, I want sections never to share a row, so that no section gets squeezed.
7. As a planner who doesn't watch the videos, I want to hide Recommended videos, so that the page is shorter.
8. As a planner who hid Recommended videos, I want the page not to fetch them at all, so that hiding saves the request too.
9. As a planner, I want Day plan, Items and Schedule always there, so that I can't lose the core of the page by accident.
10. As a planner who never customizes, I want the page exactly as it is today, so that nothing moves under me.
11. As a planner, I want one layout for every plan, so that I set it up once.
12. As a planner on a second device, I want the same layout there, so that the page is where I left it.
13. As a planner, I want a Customize layout control on the plan page, so that I can rearrange it where I see it.
14. As a planner on the plans page, I want a Customize layout link, so that I can jump straight into editing on the plan I last opened.
15. As a planner with no plans, I want no Customize layout link, so that I'm not sent to a page that doesn't exist.
16. As a planner, I want each block outlined with its own arrows in edit mode, so that I can see what I can move and where.
17. As a keyboard user, I want arrow buttons with clear labels, so that I can rearrange without dragging.
18. As a phone user, I want the arrows to work by tapping, so that I can rearrange without a precise drag.
19. As a mouse user, I want to drag a block into a dotted slot, so that I can move it far in one go.
20. As a planner, I want each change saved as I make it, so that closing the tab never loses my arrangement.
21. As a planner, I want Done to just close the editor, so that I don't have to remember to save.
22. As a planner, I want Reset to default, so that I can get back to the standard page in one press.
23. As a planner, I want to show a hidden block again from a list in edit mode, so that hiding is never permanent.
24. As a planner, I want to see only widgets that actually work in that list, so that I'm never offered an empty box.
25. As a planner whose save failed, I want to be told and to retry, so that I know whether my layout is stored.
26. As a planner whose layout failed to load, I want the standard page and no editor, so that I can't overwrite my real layout by mistake.
27. As a planner moving a section in edit mode, I want my Items list to keep its page, search and composer, so that rearranging doesn't reset my work.
28. As a planner on a milestone page, I want the same layout around it, so that the page doesn't change shape between routes.
29. As a member of a shared plan, I want my own layout on it, so that the owner's arrangement doesn't override mine.
30. As a planner on a narrow screen, I want the same layout in one column, so that nothing is squeezed side by side.
31. As a planner using an older build after a newer one saved my layout, I want unknown blocks ignored, so that the page still works.
32. As a client developer, I want the layout operations in the generated client, so that a contract change breaks my build, not my users.
33. As a widget author (FS-7VZMC), I want one registry entry to make my widget placeable, so that I don't touch the layout code.
34. As a planner who hid the Pomodoro on another device, I want it paused here too, so that a hidden timer never runs on.

## Acceptance Criteria

### Gateway
- [ ] `GET /api/preferences/plan-layout` with no stored row returns `200` with R5's default and writes no row.
- [ ] `PUT` with a valid layout returns `200` with the layout as stored, `side` filled with `right` where omitted and set to `right` on any row that isn't a section with widgets, even when `left` was sent (R3, R8); a following `GET` returns the same.
- [ ] A second `PUT` replaces the first (last write wins); the table still holds one row for the user.
- [ ] `PUT` answers `400 · VALIDATION_FAILED` and writes nothing for each of: three widgets beside a section; a widget row of three; an empty row; an id twice; `day_plan`, `items` or `schedule` missing from the rows; one of them in `hidden`; an unknown id in a row; an unknown id in `hidden`.
- [ ] A layout that leaves out `videos` or a widget entirely is accepted (`200`).
- [ ] An unknown body member, a wrong type, a `side` outside `left`/`right` or a cap breach (R9) answers `422 · VALIDATION_FAILED`.
- [ ] No token answers `401 · UNAUTHENTICATED` on both operations.
- [ ] The user id comes from the token; no request field names a user.
- [ ] One user's PUT never changes another user's GET.
- [ ] Deleting a user deletes their `plan_layouts` row (cascade).
- [ ] Nothing in `common/` changes; no new errcode is added.
- [ ] `openapi.yaml` and `client/src/api/generated/` are regenerated with `make -C services/api-gateway openapi client`; `make -C services/api-gateway gates` passes; the diff adds the two operations and their schemas and nothing else.
- [ ] At least one error test asserts `Content-Type: application/problem+json`.

### Client: model and rendering
- [ ] `normalize` drops unknown ids, keeps the first of a repeated id, pulls an always-on section out of `hidden`, trims a row to two widgets (extras hidden), removes empty rows, places a missing section at its default position, hides a missing widget, and hides a visible widget with no registry entry. Each case has a unit test.
- [ ] `normalize` of R5's default returns it unchanged; `normalize` is idempotent.
- [ ] The layout is read once per app load; moving between two plans makes no second read.
- [ ] Until the read settles no section mounts and `getSuggestedVideos` is not called.
- [ ] With the default layout, the page renders Day plan, Items, Schedule, Recommended videos in today's order under the title card (the existing `layout.test.tsx` expectations still hold).
- [ ] With `videos` hidden, `getSuggestedVideos` is never called.
- [ ] A stored layout with Schedule first renders Schedule first.
- [ ] A section row with a registered test widget on `left` renders the widget column before the section at md and up, and after it below md.
- [ ] Moving between `/plan/<id>`, `/plan/<id>/m/<mid>` and `/plan/<id>/n/<nid>` remounts no section and refetches nothing (FS-043WP R3).
- [ ] Moving a section in edit mode does not remount it (a mount counter on a mocked section stays at 1).
- [ ] A failed read renders the default layout and disables Customize layout.

### Client: edit mode
- [ ] Customize layout on the title card opens edit mode: dashed outlines, a handle per visible block, the edit bar with Reset to default, Done and the hidden list.
- [ ] Every arrow in R26 and R27 does what it says, and is disabled where it would do nothing (unit-tested on the model's move functions, one test per bullet).
- [ ] Hide is offered on `videos` and widgets only; hiding a section with widgets leaves a widget row in its place.
- [ ] The hidden list shows `videos` when hidden and only widgets with a registry entry; Show puts the item at the bottom in a row of its own.
- [ ] A change shows at once; several changes within 500 ms send one PUT; a change during an in-flight PUT is sent after it settles, and the last change is what's stored.
- [ ] Done leaves edit mode and flushes a pending save; leaving the plan page flushes it too.
- [ ] Reset to default shows and saves R5 with one PUT; there is no DELETE call.
- [ ] A failed save keeps the arrangement on screen and shows "Couldn't save your layout." with Retry; Retry sends the current layout.
- [ ] A `VALIDATION_FAILED` answer shows "This layout couldn't be saved." with Reset to default, chosen by `code`, not `detail`.
- [ ] Hiding a widget, or a Reset that hides a showing widget, calls that widget's on-hidden action once.
- [ ] After the first read, every hidden widget with an on-hidden action has it called once; after a failed read, none is called.
- [ ] Edit mode stays on across the plan's routes and ends on leaving the plan.

### Client: drag
- [ ] Dragging a section into a between-rows slot moves it into its own row; widgets it had stay as a widget row.
- [ ] Dragging a widget into a beside slot joins it to that row on that side; into a between-rows slot gives it its own widget row.
- [ ] Beside slots appear only on rows with room; sections can't be dropped beside anything.
- [ ] Dragging a hidden-list entry into a slot shows it there.
- [ ] Every drop saves through the same debounced path.

### Client: plans page
- [ ] `/myplans` shows Customize layout linking to `/plan/<lastOpenedPlanId>?edit=1` when that id is in the user's list.
- [ ] With no stored id, or a stored id not in the list, it links to the plan with the latest `updatedAt`.
- [ ] With no plans, or while the list loads or after it fails, there is no link.
- [ ] Opening a plan records its id; a 404 plan page doesn't.
- [ ] `?edit=1` opens edit mode after the layout loads and is removed from the URL without a history entry.

## Edge States

- **No stored layout:** GET returns the default; no row exists until the first save (Reset
  included, which writes the default row).
- **Stored layout from an older or newer build:** unknown ids dropped, missing ids placed (R14).
  The page renders; the stored row changes only if the user then edits.
- **Stored layout breaks the rule** (written before a rule change, or by hand in the database):
  the client normalises it on read (R14). The server doesn't rewrite it until the next PUT.
- **A visible widget whose component this build doesn't have:** treated as hidden (R14, R22),
  so it takes no space and isn't listed. A save from this build stores it as hidden.
- **Read fails** (gateway down, 500): default layout, editor disabled (R17), no retry until the
  next app load.
- **Read slow:** the placeholder (R16) holds the area; the title card renders as today.
- **Save fails** (network, 500): R31. **Save rejected** (`VALIDATION_FAILED`, a client bug):
  R31's second message; Reset to default always produces a valid layout.
- **Token expired mid-edit:** the existing session refresh (FS-ZESEF) handles the PUT like any
  other call; if refresh fails the app's usual sign-out applies and the unsaved change is lost.
- **Two tabs or two devices editing:** each PUTs its whole layout; the last write wins (R11).
  Neither tab refreshes the other's layout until its next app load.
- **Rapid presses:** coalesced into one PUT per 500 ms window, never out of order (R30).
- **Tab closed within the debounce window:** the unmount flush sends the PUT; a browser that
  kills the page before it leaves loses at most that last change.
- **`?edit=1` on a plan that 404s:** the "This plan isn't here" page renders; no edit mode.
- **`?edit=1` while the read fails:** no edit mode; the param is removed (R36).
- **`lastOpenedPlanId` names a deleted plan, or one the user was removed from:** it isn't in the
  list, so the link falls back to the latest-updated plan (R35).
- **`localStorage` blocked:** nothing is recorded; the link uses the latest-updated plan.
- **Shared plan:** each viewer's own layout (R37). A member removed mid-edit sees the 404 page;
  their layout is unaffected (it isn't the plan's).
- **Hidden videos shown again in edit mode:** the section mounts and fetches then (R21).
- **Hiding videos while its fetch is in flight:** the section unmounts; the late answer is
  ignored and nothing renders.
- **Narrow screen in edit mode:** the arrows work as on wide screens; ← / → change `side`, which
  only shows at md and up. Beside slots still appear, rendered below the section.
- **Only some widgets built** (FS-7VZMC lands its widgets one slice at a time): the hidden list
  offers only those with a registry entry. With none showing, no widget arrows or beside slots
  appear.
- **A widget hidden on another device while running here** (the Pomodoro): this device calls
  its on-hidden action once its next app load reads the layout (R22), so the timer pauses. Until
  that read, this device keeps showing it (no re-read while the app is open).
- **Layout read fails while the Pomodoro is running:** no on-hidden action is called (R22); the
  default layout hides it from view, and the next good read decides.
- **User deleted:** the row goes with the user (R6 cascade).

## API surface

Two new operations, both JWT-protected (`Secured`), served by the gateway's own `planlayout`
package with no downstream call. Additive: no existing path, schema or field changes. Every typed
operation also declares `500 · INTERNAL_ERROR`; a database failure lands there (there is no
downstream service to be unavailable).

New schemas. The request and the response are separate types: `side` is optional in one and
required in the other, so one shape can't say both. *Coordinator decision (charter), review
round 1.*

| Schema | Field | Shape |
|---|---|---|
| `PlanLayout` (response) | `rows` | `PlanLayoutRow[]`, required, max 16 items |
| | `hidden` | string[], required (may be empty), max 16 items, each max 64 chars |
| `PlanLayoutRow` (response) | `section` | string, max 64 chars, optional: present only on a section row |
| | `widgets` | string[], required (may be empty), max 16 items, each max 64 chars |
| | `side` | enum `left \| right`, **required**: always present, `right` on any row that isn't a section with widgets (R3) |
| `SetPlanLayoutRequest` (request) | `rows` | `PlanLayoutRowRequest[]`, required, max 16 items |
| | `hidden` | string[], required (may be empty), max 16 items, each max 64 chars |
| `PlanLayoutRowRequest` (request) | `section` | string, max 64 chars, optional (`omitempty`): absent for a widget row |
| | `widgets` | string[], required (may be empty), max 16 items, each max 64 chars |
| | `side` | enum `left \| right`, optional: the server fills `right` where omitted, and stores `right` on any row that isn't a section with widgets whatever was sent (R3, R8) |

Ids are plain strings (R9); the row rule and the id vocabulary are checked by the service, not
the schema. The request body is strict (unknown member → 422).

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `getPlanLayout` | `GET /api/preferences/plan-layout` | none | none | `200` `PlanLayout`: the stored layout, or the default (R5) when none is stored | `401 · UNAUTHENTICATED` · `500 · INTERNAL_ERROR` |
| `setPlanLayout` | `PUT /api/preferences/plan-layout` | none | `SetPlanLayoutRequest` (writable fields only; no user id) | `200` `PlanLayout`: the layout as stored, `side` normalised (R8) | row rule broken or unknown id: `400 · VALIDATION_FAILED` · malformed body, unknown member, `side` outside the enum, cap breach: `422 · VALIDATION_FAILED` · `401 · UNAUTHENTICATED` · `500 · INTERNAL_ERROR` |

No new errcode (R10): the domain refusal is `400 · VALIDATION_FAILED`, the shape failure
`422 · VALIDATION_FAILED` (ADR-0005).

## Out of Scope

- **Per-plan layouts, a per-plan override, or a per-device layout.** One layout per account
  (owner decision). **Trigger:** people asking for different pages on different plans.
- **Sections side by side, or a free grid.** Rejected in scoping (round 1 B). Left and right
  exist only where a widget is involved.
- **A sticky widget rail** (round 1 C). **Trigger:** people losing the timer when they scroll.
- **The widgets themselves**: Pomodoro, Scratchpad, Today tally and Break reminder, their
  behaviour, storage, endpoints, registry and on-hidden actions, belong to FS-7VZMC. This FS
  ships the slots, mounts widgets through FS-7VZMC's registry and calls the on-hidden actions
  (R22).
- **Placeholders for unbuilt widgets** (R22).
- **Moving or hiding the title card.**
- **Hiding Day plan, Items or Schedule** (R2).
- **A DELETE operation** for the layout (R12).
- **Conflict detection between devices** (R11).
- **Undo** in the editor beyond moving things back or Reset to default.
- **Touch drag** (R33): arrows are the touch path. **Trigger:** phone users trying to drag.
- **A keyboard drag sensor** in dnd-kit: the arrows are the keyboard path.
- **Re-reading the layout while the app is open** (another device's change shows on the next app
  load).
- **Fixing `SuggestVideos`' model call on a read path** (ADR-0019). Hiding videos stops the
  fetch for those who hide it (R21); the read-path generation is proposed as its own task.
- **A settings page** listing account preferences (ADR-0021's revisit trigger).
- **Server-side record of the last-opened plan** (R35 keeps it on the device).
- **Changes to plan-service, insights-service or `common/`**, a new errcode included (R10).

## Change: Plan settings cog
Status: shipped
Date: 2026-12-11

The title card's always-visible **Customize layout** button (R23) becomes one entry in a plan
settings cog, and the Items card's plan-wide **Sharing** (FS-12ZMF R28) moves into the same cog.
The owner's words, paraphrased: customizing belongs on the title banner's cog, top right, showing
on hover rather than always; sharing is plan-wide too, so it goes there; the Items cog keeps the
archived tasks.

### Requirements

- **C1. The cog.** The title card carries a **Plan settings** cog in its top right. It shows
  while the title card is hovered or the cog has keyboard focus, and stays while its panel is
  open. On a device with no hover (a phone) it always shows. Hovering the title card doesn't
  open the focus tooltip in its bottom right.
- **C2. The panel.** Pressing the cog opens a panel under it with **Layout** (a line saying what
  it does and the **Customize layout** button) and then **Sharing**. Escape closes it and returns
  focus to the cog; a press outside closes it; moving to another plan closes it. It fits a 375px
  screen without sideways scroll.
- **C3. Customize layout (amends R23).** The panel's Customize layout turns edit mode on and
  closes the panel. It is disabled while the layout reads, after a failed read (with "Your layout
  couldn't load." as its hint, R17), and while edit mode is already on. The edit bar (R24) is
  unchanged.
- **C4. Sharing (amends FS-12ZMF R28, R31).** The panel's Sharing is FS-12ZMF's Sharing section,
  unchanged in behaviour: the owner adds and removes, a member sees the list. It is hidden until
  the plan has loaded, and when the plan's relation isn't known.
- **C5. The Items cog.** The Items card's cog no longer holds Sharing. It opens the archived
  items straight away ("Archived Tasks", with **Back to tasks**); there is no Settings shift left
  in the Items card. The Items card no longer reads the plan for its relation.

### Acceptance Criteria

- [x] The title card shows no cog at rest on a desktop, and shows it on hover and on keyboard focus.
- [x] On a 375px no-hover screen the cog shows at rest, and its panel fits the screen.
- [x] The cog's panel offers Customize layout and, for a plan with a known relation, Sharing.
- [x] Customize layout from the panel opens edit mode and closes the panel; it is disabled while
  loading, after a failed read (with its hint) and in edit mode.
- [x] Escape closes the panel and focuses the cog; a press outside or another plan closes it.
- [x] The owner's Sharing in the panel has the email field and Remove; a member's has neither.
- [x] The Items card's cog opens Archived Tasks directly, and Back to tasks returns to the list.
- [x] `/myplans`' Customize layout link and `?edit=1` (R34–R36) still open edit mode.

### Out of Scope

- Other plan-wide settings in the panel (rename, daily reset, delete): they stay where they are.
- A keyboard shortcut for the cog.
