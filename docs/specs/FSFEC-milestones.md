# FS-FSFEC: Milestones as blocks of progress

> Status: work-order · SPECIFICATION.md: client `## Checklists` "Milestones as blocks of progress", "New-milestone composer"; client `## Plans` "Plan progress across its milestones" → this FS · Brownfield sibling: client `## Checklists` "Card view of a plan's items" → FS-none (the grid as it ships today, commit 715764b) · Related ADRs: docs/adr/0014-milestones-are-a-client-reading-of-items.md, docs/adr/0013-home-composes-capped-fan-out.md · Related FS: FS-0007 (nesting, add-bar Tab), FS-0008 (paging, pinned add bar, page jumps, filter sets add type), FS-0009 (drag), FS-KSJFR (dashboard Continue cards)

## Summary

A plan's top-level tasks are its **milestones**: finishable pieces of the plan, each broken into
steps, each with its own progress. The grid view becomes the *milestone reading* of a plan: the
plan header carries a progress strip ("3 of 7 milestones", one segment per milestone filling
up), a milestone whose steps are all done offers to close itself, and the bottom bar becomes a
composer that names a new milestone and then fills it with steps while the grid traces which
card it is filling. The same strip appears on the dashboard's *Continue where you left off*
cards. Nothing changes on the server.

Terms used here (`milestone`, `step`, `progress strip`, `traced milestone`, `completion nudge`,
`checklist reading` / `milestone reading`) are defined in `client/CONTEXT.md` and used exactly as
defined there.

## Background: what ships today

- Grid view (`client/src/components/ChecklistGrid.tsx`) is the default view, **long-term list
  only**; daily and archived always render as rows (`canUseGrid` in `Todo.tsx`). Grid pages at
  6 cards (`GRID_PAGE_SIZE`), the list at 10 rows.
- A card is a top-level item; its steps are its children (one nesting level). Each card has its
  own "+ add step" composer. The meter is done/total over task children; notes never count.
- The pinned bottom add bar was built for rows. Tab nests under "the nearest top-level task
  walking up from the bottom of the page" (`findAddBarTarget`). In a grid that is whichever card
  is last in reading order, often nowhere near the input. **This mismatch triggered the
  feature.**
- Enter in the bar makes a top-level item, i.e. a new card at the end, and the view jumps to its
  page (FS-0008 R16/R17), but nothing ties the input to that card afterwards.
- Naming was split: the commit said "blocks of progress", the toggle says "Card view", code says
  `grid`, and the dashboard uses "block" for its sections.

## Decisions and why

Carried from the scope-it session (2026-10-09..11), with the reasoning that produced them.

**D1. The milestone is a product concept, not a model change.** A milestone is a top-level
checklist task; its steps are its children. No server entity, no API, no migration, no contract
change. Recorded as **ADR-0014**. Rejected: view-only polish (leaves progress unnamed and
unadvertisable) and a server-side milestone entity (migration, contract and plan-service work
for no behaviour the item model can't express).

**D2. It is called a Milestone.** *One finishable piece of a plan: a single outcome you're
working toward, broken into steps, whose progress is the share of its task steps done. A plan is
the sum of its milestones.* Milestones need no dates and imply no order. Rejected "Block"
(collides with the dashboard's `TodayBlock` and its blocks) and "Chunk" (not something to be
proud to finish).

**D3. Every top-level task is a milestone, in both views.** Grid is the milestone reading, list
the checklist reading of the same plan. List view keeps its mechanics, including the add bar's
Tab-to-nest (FS-0007/0008).

**D4. The grid's big input only ever creates new milestones.** It never targets an existing
milestone for naming. Steps for an older milestone go through that card's own "+ add step".

**D5. One entry point, a pinned composer with three states** (resting, naming, filling).
Creating a parent then its children is "the most natural thing". Tab's meaning inverts against
the list: in the grid Tab takes you *out* to a new milestone, not *in*. Rejected: a "+" tile at
the grid's end (two doors, and under paging it only exists on the last page), and a tile that
turns into an inline draft card (cramped typing, a composer that differs between views).
Exception: an empty plan shows a "Start your first milestone" invitation, since a lone bar under
nothing reads as broken.

**D6. Trace.** While filling, the target milestone is visibly traced in the grid and named in
the input, because it is not spatially next to the input.

**D7. Completion is nudged, not derived.** At full progress the milestone shows a complete state
and offers to close itself; the user confirms. It never auto-closes, so a not-yet-added step
can't find its milestone already shut. Rejected: a derived, non-settable checkbox; and an
independent meter (today). A milestone with no task steps keeps a manual checkbox.

**D8. A closed milestone stays in place, faded.** The record of what you finished is the
progress. Archiving stays a separate, deliberate action. Rejected: sinking to the end;
auto-archive.

**D9. Top-level notes are not milestones.** Drawn as note cards, excluded from the strip and
the count.

**D10. Plan progress rolls up as a strip.** Headline count plus one segment per milestone, each
filled to its own progress. Rejected: count only (a big milestone at 9/10 reads as zero) and a
step-weighted percentage (big milestones dominate and milestones vanish into a number).

**D11. The strip shows in the plan header and on the dashboard's Continue cards.** The dashboard
already holds the focused plans' items (ADR-0013), so it costs no request.

**D12. Daily stays a list.** Daily items recur and reset; they are not milestones you finish.

### Charter defaults

The scoping session left open questions; the charter settled them. Each is folded into the
requirements below, marked *(charter default)*.

| # | Question | Default | Reason |
| --- | --- | --- | --- |
| C1 | User pages away while filling | Stay in filling; Enter adds to the traced milestone and the view jumps back to its page | Reuses FS-0008 R16; no new mechanism |
| C2 | Traced milestone archived / converted / deleted mid-fill | Composer drops to naming | Mirrors FS-0007 R8.11 for the list bar |
| C3 | Notes filter, or the bar's type icon set to note, in grid view | The bar creates a top-level note card, with no filling state | Honors FS-0008 R19–R21; notes take no steps |
| C4 | Keyboard shortcut to open the composer | None in v1 | Smaller v1 |
| C5 | Strip with many milestones (30+) | Equal-width segments, no cap, gaps tighten past 12 | Keeps "a row of milestones" literally true at any count |
| C6 | Does the trace survive Esc | No, Esc clears it | Resting has no target |
| C7 | Tab / Shift+Tab | Both take filling → naming; in naming both are swallowed | Same rule as FS-0007's bar: focus never leaves mid-entry |
| C8 | What "close" means on the nudge, and dismissing it | Close = mark the milestone done; dismissing hides the nudge until that milestone's progress changes | No new server state |
| C9 | Where the plan-header strip shows, and what it counts | Long-term tab, both views; long-term, non-archived top-level tasks only | Milestones are long-term; archived work is out of the plan |
| C10 | Dashboard Continue card | Strip derived from items `useHomeData` already fetches; a plan with no milestones renders as today | ADR-0013's cap holds |
| C11 | View toggle labels | "Milestones" / "Checklist" | The two readings named in `client/CONTEXT.md` |

## Requirements

### Milestones and the two readings

- **R1.** A **milestone** is a non-archived, top-level (`parentId` empty), long-term item of type
  task. Its **steps** are its children. Only task steps count toward progress; note children are
  shown and never counted.
- **R2.** The feature is client-only (ADR-0014). No endpoint, proto, plan-service or database
  change. "Milestone" is a presentation term and must not appear in API calls, request bodies or
  server code. Code identifiers may keep `grid`; every **user-facing** string says milestone.
- **R3.** The view toggle's two buttons are labelled **"Milestones"** (grid) and **"Checklist"**
  (list), as accessible name and title. The "Card view" / "List view" strings are retired. The
  pair sits in a group named "View" so the toggle's "Checklist" stays distinguishable from the
  type filter's "Checklist" tab. *(charter default C11)*
- **R4.** The grid stays long-term only. Daily and archived render as rows whatever is
  remembered; the default view (grid) and its per-device memory are unchanged.
- **R5.** A top-level **note** is drawn as a note card and is not a milestone: it has no
  checkbox, no nudge, and no segment in the strip, and it is not counted.

### Milestone progress and closing

- **R6.** A milestone's progress is done task steps over task steps, archived steps excluded.
- **R7.** A milestone with **no task steps** (no children, or only note children) has no step
  progress and keeps a manual checkbox. Its progress reads as empty until it is done and full
  after.
- **R8.** A **closed** milestone (`done = true`) stays in its grid position, faded. It is not
  moved and not archived. Its strip segment is full whatever its steps say.
- **R9.** The milestone's checkbox stays hand-settable at any progress: closing early and
  reopening are both allowed. Reopening returns its segment to its step progress (R6/R7).

### Completion nudge (grid)

- **R10.** A milestone with at least one task step, all of them done, and itself not done is
  **complete**: its meter is full, the card wears a glow, and it shows a nudge offering to
  close it.
- **R11.** The nudge's **Close** marks the milestone done through the same optimistic path as
  its checkbox; a failure reverts it and surfaces the existing error. *(charter default C8)*
- **R12.** **Dismissing** the nudge hides it until that milestone's progress (its done/total
  pair) changes. Dismissal is in memory only: no server state and no storage, so a reload or
  remount shows the nudge again. *(charter default C8)*
- **R13.** A milestone never closes itself. Adding a step or unticking one ends the complete
  state; the nudge disappears with it.
- **R14.** The nudge is a milestone-reading behaviour: it appears in grid view only. List view
  is unchanged.

### Progress strip: plan header

- **R15.** On the long-term tab, in **both** views, the items section opens with the progress
  strip and its headline **"N of M milestones"**, where N counts closed milestones and M all
  milestones. *(charter default C9)*
- **R16.** The strip is computed over the whole long-term list: every milestone per R1,
  independent of paging, the type filter and collapse state. *(charter default C9)*
- **R17.** One segment per milestone, in list order (the order the grid draws them). Each is
  filled to that milestone's own progress per R6–R8. No averaging, no step weighting.
- **R18.** Segments are equal width with no cap on their number. Past 12 segments the gaps
  between them tighten. The strip never wraps and never scrolls horizontally. *(charter
  default C5)*
- **R19.** A plan with no milestones shows no strip and no headline. There is no "0 of 0".
- **R20.** The strip reads the same optimistic state the items do: ticking a step moves its
  segment immediately, and a reverted tick reverts the segment.
- **R21.** The headline is the strip's text equivalent. Each segment carries its milestone's
  name and progress as a title; the fills themselves are decorative.
- **R22.** No strip on the daily tab, the archived view or settings.

### Progress strip: dashboard

- **R23.** A *Continue where you left off* card for a plan with at least one milestone shows that
  plan's progress strip and milestone count in place of its done/total. *(charter default C10)*
- **R24.** The card's strip is derived from the items `useHomeData` already fetched for that
  plan, filtered per R1 (long-term scope, non-archived, top-level, task). No request is added;
  home still issues `1 + min(planCount, 3)` requests (ADR-0013). *(charter default C10)*
- **R25.** Items ticked from *Today* during the visit count toward the card's strip as they
  already do toward its done/total (FS-KSJFR single-derivation rule).
- **R26.** A plan with **no milestones** renders exactly as today, with done/total. A plan whose
  items are loading or failed keeps today's empty progress slot, never an empty strip or a
  zero. *(charter default C10)*
- **R27.** The strip sits in the card's existing footer row, so it settling in changes no card
  height (FS-KSJFR R22).
- **R28.** On the dashboard the strip is drawn in neutral tokens; coral stays reserved for the
  Today block (FS-KSJFR R49).

### New-milestone composer (grid view only)

- **R29.** In grid view the pinned bottom bar becomes the **new-milestone composer**, with three
  states: **resting**, **naming**, **filling**. In list view the add bar is unchanged (FS-0007
  R8, FS-0008 R15–R22).
- **R30.** **Resting** is a quiet "+ New milestone" bar. It is a button: click, Enter or Space
  opens naming with focus in the input. There is no global keyboard shortcut to open it.
  *(charter default C4)*
- **R31.** **Naming** shows the big input, placeholder "Name a new milestone…". Enter with text
  creates a top-level task at the end of the list and, on success, moves to filling with that
  milestone traced; the view jumps to the page holding it (FS-0008 R17). Enter on empty text
  does nothing. A failed create stays in naming with the text kept and the existing error shown.
- **R32.** **Filling** labels the input "↳ steps for ‹title›" with placeholder "Add a step…".
  Enter with text creates a task step under the traced milestone; the composer stays filling,
  the input clears and focus stays. Steps made here are always tasks: the type control is not
  offered while filling.
- **R33.** The **traced milestone** is visibly marked in the grid (ring and ✦) and named in the
  input's accessible label ("Add a step to ‹title›"). At most one milestone is traced, and it is
  only ever the one the composer just created, never an existing one picked by position.
- **R34.** A step added to a collapsed traced milestone opens it, so the step is seen arriving.
- **R35.** In filling, **Tab** and **Shift+Tab** both go to naming: the trace clears and typed
  text is kept. In naming both are swallowed, with no state change and focus kept in the input.
  *(charter default C7)*
- **R36.** **Esc** from naming or filling goes to resting. The trace clears and typed text is
  discarded, as the per-card step composer does today. *(charter default C6)*
- **R37.** Paging away while filling keeps filling and the trace. Enter adds the step to the
  traced milestone and the view jumps back to the page holding it (FS-0008 R16). *(charter
  default C1)*
- **R38.** If the traced milestone stops being a milestone that can take steps (archived,
  deleted, converted to a note, nested under another item, or hidden by the type filter), the
  composer drops to naming with typed text kept (FS-0007 R8.11). *(charter default C2)*
- **R39.** Under the **Notes** filter, or with the bar's type icon set to note, the composer
  creates **top-level note cards**. There is no filling state: after Enter it stays in naming
  with the input cleared and focus kept. Resting then reads "+ New note" and naming's
  placeholder "Jot down a note…". The filter sets the type only when chosen, and the icon wins
  afterwards (FS-0008 R19–R21). The type icon is offered in naming only. *(charter default C3)*
- **R40.** Leaving the input (blur, clicking a card, ticking a step) does not change the
  composer's state or the trace.
- **R41.** Switching to list view ends filling and clears the trace. The list's add bar starts at
  top level (FS-0007 R8.10) with any typed text kept. Coming back to grid opens naming if text
  remains, otherwise resting.
- **R42.** Composer state is not persisted: every load starts at resting.
- **R43.** While a create is in flight, Enter is ignored and the input stays focused (read-only,
  not disabled), as the add bar does today.
- **R44.** The FS-0007 "Tab to nest" tip never fires from the grid composer: Tab means something
  else here.
- **R45.** Each card's own "+ add step" composer stays as it is, for adding steps to older
  milestones. Using it does not change the big composer's state or trace.

### Empty plan

- **R46.** In grid view, when the long-term list holds no items at all and the filter is All or
  Checklist, the grid shows a single **"Start your first milestone"** invitation in place of the
  empty-list text, and the resting bar is not shown beneath it. Activating it opens the composer
  in naming with focus. Once a milestone exists, the normal grid and resting bar return.
- **R47.** When items exist but the filter hides them all, today's filter-empty text stays
  ("No notes yet." / "No tasks yet.") with the composer below it.

## User Stories

1. As a planner, I want my plan's top-level tasks called milestones, so that the cards mean
   something I can be proud of finishing.
2. As a planner, I want to see how far along the whole plan is at a glance, so that I know where
   I stand without opening every card.
3. As a planner, I want each milestone's own progress visible in the plan's strip, so that one
   big milestone at 9/10 doesn't read as nothing done.
4. As a planner, I want milestones counted equally in the headline, so that a big milestone
   doesn't swamp the small ones.
5. As a planner, I want to name a new milestone and then type its steps straight after, so that
   creating a parent and its children is one motion.
6. As a planner, I want the card I'm filling to be marked in the grid, so that I can see where my
   steps are landing even when it's far from the input.
7. As a planner, I want the input to name the milestone I'm filling, so that I never add a step
   to the wrong one.
8. As a planner, I want Tab to take me to a fresh milestone, so that I can outline milestone
   after milestone without the mouse.
9. As a planner, I want Esc to put the composer away, so that the page goes quiet when I'm done.
10. As a planner who paged back to check something, I want my next step to still land in the
    milestone I was filling, and the view to follow it, so that paging doesn't lose my place.
11. As a planner, I want the composer to let go of a milestone I just archived or deleted, so
    that I can't type steps into something that's gone.
12. As a planner with the Notes filter on, I want the bar to make a note card, so that what I
    create matches what I'm looking at.
13. As a planner, I want to add steps to an older milestone from its own card, so that the big
    composer doesn't have to guess which one I mean.
14. As a planner, I want a milestone with every step done to offer to close itself, so that
    finishing is a moment I notice.
15. As a planner, I want closing to wait for my say-so, so that a step I haven't written yet
    can't find its milestone already shut.
16. As a planner, I want to dismiss the nudge, so that a milestone I'm not ready to close stops
    asking.
17. As a planner, I want a closed milestone to stay where it was, faded, so that the record of
    what I finished is the progress.
18. As a planner, I want a milestone with no steps to keep a plain checkbox, so that small
    milestones are still finishable.
19. As a planner, I want my notes kept out of the milestone count, so that notes I keep don't
    read as unfinished work.
20. As a planner, I want the progress strip in both views, so that switching to the checklist
    reading doesn't hide where the plan stands.
21. As a returning user, I want each Continue card on home to show its plan's strip, so that I
    can pick the plan that's closest to done.
22. As a returning user, I want home to stay as fast as it is, so that the strip costs no extra
    request.
23. As a planner with an empty plan, I want an invitation to start my first milestone, so that
    the plan doesn't look broken.
24. As a planner with thirty milestones, I want the strip still to fit on one line, so that a
    large plan stays readable.
25. As a planner using the checklist reading, I want my add bar to behave as it always has, so
    that Tab-to-nest still works there.
26. As a keyboard user, I want Tab in the composer never to throw focus out of the input, so that
    I don't lose what I'm typing.
27. As a screen-reader user, I want the strip's headline and the input's label to say what they
    mean in words, so that the trace and the progress aren't visual only.
28. As a developer, I want milestones to stay a client reading of items, so that no migration or
    contract change rides on a presentation idea.

## Acceptance Criteria

- [ ] The view toggle reads "Milestones" / "Checklist"; "Card view" appears nowhere.
- [ ] Daily and archived still render as rows; the grid's default and memory are unchanged.
- [ ] On the long-term tab, both views show "N of M milestones" and a strip with one segment
      per milestone, in list order.
- [ ] Top-level notes are not segments and are not counted.
- [ ] The strip counts across all pages and ignores the type filter and collapse.
- [ ] A milestone at 3/4 steps fills its segment 75%; a closed milestone fills it fully; a
      no-step milestone is empty until ticked.
- [ ] A plan with no milestones shows no strip and no headline.
- [ ] At 30 milestones the strip is one line, equal-width segments, no horizontal scroll; gaps
      are tighter than at 12.
- [ ] Ticking a step moves its segment immediately; a failed tick moves it back.
- [ ] No strip on daily, archived or settings.
- [ ] A milestone whose task steps are all done, and which is not done, shows a full meter, a
      glow and a Close nudge.
- [ ] Close marks the milestone done; it stays in place, faded, and its segment is full.
- [ ] Dismissing the nudge hides it; ticking or adding a step on that milestone and returning to
      full progress shows it again.
- [ ] A milestone never becomes done without a person setting it.
- [ ] No nudge appears in list view.
- [ ] Continue cards for plans with milestones show the strip and milestone count; plans without
      milestones show done/total as today.
- [ ] Home still issues `1 + min(planCount, 3)` requests.
- [ ] A Continue card's strip counts items ticked from Today in this visit.
- [ ] A Continue card's height does not change as its strip settles in.
- [ ] The dashboard strip uses neutral tokens; coral appears only in the Today block.
- [ ] In grid view, the bottom bar rests as "+ New milestone" and opens to naming on click,
      Enter or Space.
- [ ] Naming + Enter creates a top-level task, jumps to its page, and switches to filling with
      that card traced (ring, ✦) and named in the input.
- [ ] Filling + Enter adds a task step to the traced milestone; the composer stays filling with
      focus kept.
- [ ] Tab and Shift+Tab in filling go to naming with typed text kept; in naming they do nothing
      and focus stays in the input.
- [ ] Esc from naming or filling goes to resting and clears the trace.
- [ ] Paging away while filling, then Enter, adds the step to the traced milestone and jumps
      back to its page.
- [ ] Archiving, deleting or converting the traced milestone drops the composer to naming with
      text kept.
- [ ] Under the Notes filter (or with the type icon on note) the composer creates top-level note
      cards and never enters filling.
- [ ] Switching to list view mid-fill clears the trace and leaves the list's add bar at top
      level with text kept.
- [ ] The "Tab to nest" tip never appears from the grid composer.
- [ ] A card's own "+ add step" still adds steps to that card and does not disturb the composer.
- [ ] An empty long-term plan in grid view shows "Start your first milestone" and no resting bar;
      activating it opens naming.
- [ ] List view's add bar, Tab-to-nest and page jumps behave exactly as FS-0007/0008 specify.
- [ ] No API call, request body or server file mentions "milestone".
- [ ] Tests pass.

## Edge States

| Situation | Behavior |
| --- | --- |
| Empty long-term list, grid view, filter All/Checklist | "Start your first milestone" invitation; no resting bar (R46). |
| Items exist but the filter hides them all | Today's filter-empty text, composer below (R47). |
| Only notes at top level | No strip, no headline (R19); notes draw as note cards (R5). |
| Milestone whose children are all notes | No step progress; manual checkbox; segment empty until ticked (R7). Card still says "N notes". |
| All steps done, milestone not closed | Segment full, not counted in N until closed; nudge offered (R10). |
| Milestone closed early with steps undone | Allowed (R9); faded, segment full, counted. |
| Closed milestone reopened | Segment returns to its step progress; nudge returns if every step is done and it was not dismissed at that progress. |
| Step added to a complete milestone | Progress drops below full, complete state and nudge end (R13). |
| Nudge dismissed, then reload | Nudge shows again; dismissal is in memory only (R12). |
| Close fails | Milestone reverts to not done, existing error shown (R11). |
| 30+ milestones | Equal-width segments, tighter gaps past 12, one line (R18). |
| Traced milestone collapsed | A step add opens it (R34). |
| New milestone lands on another page | View jumps to it so the trace is visible (R31). |
| Paged away while filling | Stays filling; Enter jumps back to the traced milestone's page (R37). |
| Traced milestone archived, deleted, converted, nested or filtered out | Composer drops to naming, text kept (R38). |
| Type icon set to task under the Notes filter, then a milestone is named | It is created but hidden by the filter, so R38 applies at once: composer stays in naming. |
| Create fails (naming or filling) | State unchanged, text kept, existing error shown (R31, R32). |
| Enter while a create is in flight | Ignored, focus kept (R43). |
| Switch to list mid-fill | Trace clears; list bar at top level with text kept (R41). |
| Leave the long-term tab or reload mid-fill | Composer state is gone; next visit starts resting (R42). |
| Dashboard plan items loading or failed | Today's empty progress slot; no strip, no zero (R26). |
| Dashboard plan with only daily items | No milestones, so done/total as today (R24, R26). |
| Toggle's "Checklist" vs the filter's "Checklist" | Distinguished by the toggle's "View" group (R3). |

## Out of Scope

- **Any server change.** No endpoint, proto, plan-service or database change, and so no API
  surface section. Milestones stay a client reading of items (ADR-0014).
- **List view behaviour.** The list's add bar (FS-0007/0008 Tab-to-nest), its paging and its
  rows are unchanged. No nudge in list view.
- **Daily and archived as milestones.** They stay rows.
- **Persisted nudge dismissal**, or any new server or storage state for closing.
- **A keyboard shortcut to open the composer** (C4). N was floated; not in v1.
- **Navigating from a strip segment to its milestone.** Segments are not links in v1.
- **The grid composer targeting an existing milestone.** Older milestones use their card's
  "+ add step" (D4).
- **Dates or ordering on milestones.** Items keep their optional start/due dates; milestones
  imply neither.
- **Renaming code identifiers** from `grid` to `milestone`.
- **AI breakdown of a milestone** ("suggest steps" in the filling state). Belongs to the
  fireplace-ai work on `feat/ai`.
- **Product tour and landing copy** rewritten around milestones.

## Change: bounded milestone card
Status: work-order
Date: 2026-12-10

A milestone card draws every one of its steps, and a step's text is never clamped (only note text
is, `NOTE_CARD_LINES` in `lib/noteText.ts`). So a card grows without bound as steps pile up, and
since the grid sizes each row to its tallest card (`grid-cols-cards`, `items-start`), one 30-step
card leaves holes beside its short neighbours. Most of that growth is done steps. FS-0008 already
bounds the board (12 cards a page, one `min(80vh,60rem)` cap); this change bounds each card. The
card becomes a summary of the milestone: its done steps fold into one line, at most five open rows
show, and the rest is one link away on the milestone's page (FS-043WP), the full workspace. The
user likes today's card too, so one client flag brings it back unchanged.

Client only: `ChecklistGrid.tsx` and a small pure helper in `client/src/lib`. No API, data model,
route, paging (FS-0008) or milestone page (FS-043WP) change. R1–R47 stand unchanged; R48–R63 add
to the grid's card. Decisions marked *(charter default N)* were settled by the owner's charter for
this run (2026-12-10), each with its reason; where the charter was silent this section chose,
marked *(spec default)* with its reason. None was run through challenge-me (not challenged); the
change is cheap to reverse (R49).

### Requirements

#### Which cards, and the flag

- **R48.** A **bounded card** is a milestone card (R1, as `readMilestones` reads it) in grid view
  that has a milestone page link (`milestoneHref`). Note cards, any top-level item that is not a
  milestone, and a milestone card given no page link draw as today. *(charter default 1. Reason:
  the overflow points at the milestone page, and only milestones have one. The no-link case is a
  spec default: with nothing to point at, folding would hide steps for good. The app always
  passes the link.)*
- **R49.** One client **flag**, on by default, turns bounding on. It is a single exported constant
  in the helper module, and the grid takes an optional override so tests can set either state.
  With it **off**, every card renders exactly as before this change: every step drawn, no done
  line, no overflow link, no step clamp. A test pins the off state. *(charter default 11. Reason:
  keeps today's card one flip away.)*

#### What a bounded card draws

- **R50.** A card's **rows** are the steps it draws today: its children in the grid's input (task
  and note steps, after the type filter), in plan order. An **open row** is a task step not done,
  or any note step. *(charter default 3. Reason: notes are never done, so uncounted they would
  stay unbounded.)*
- **R51.** The **window** is the first **5** open rows in plan order that are not kept steps
  (R56). A kept step, open or done, is drawn beside the window and takes no slot in it, so keeping
  a step can only add a row to the card, never push one off. The window is never re-sorted, by
  date, done state or recency. *(charter defaults 3 and 4. Reason: drag and Move up/down keep
  their meaning. Kept steps taking no slot is an amendment found in build: if a kept open step
  held a slot, unticking it took its slot back and the row its tick had let in left the card, and
  a Duplicate landing inside the window pushed the window's last row off, both against R57 and
  charter default 7.)*
- **R52.** A bounded card draws, in order: the **done line**, then its drawn rows (R55), then the
  **overflow link**, then the add-step composer as today.
- **R53.** Done task steps fold into the **done line**, "✓ N done", where N counts the done steps
  the card does not draw. A done step kept on the card by R56 is drawn, not counted. With N = 0
  there is no done line. The line is a link to the milestone's page, named "N done steps: open
  ‹title›" for assistive tech, singular at N = 1 ("1 done step: open ‹title›"). *(charter default 2. Reason: most growth over time is done steps.
  What N counts is a spec default: a kept step is already visible, struck through, and counting
  it again would count it twice.)*
- **R54.** Open rows past the window that are not drawn give the **overflow link**, "+N more →",
  where N counts them. It links to the milestone's page, named "N more steps: open ‹title›"
  ("1 more step: open ‹title›" at N = 1). With
  N = 0 there is no overflow link. It never expands the card inline. *(charter default 5, the
  user's pick (a). Reason: the card's height limit stays absolute.)*
- **R55.** The **drawn rows** are the window plus any kept steps (R56), in plan order. A row
  outside them is not rendered at all, so on the card it has no checkbox, menu or grip.
- **R56.** A **kept step** is a step ticked, unticked or added on this grid during the visit: by
  its checkbox, by the card's add-step composer, by the new-milestone composer's filling (R32), or
  by Duplicate. It stays drawn on its card, struck through when done as today, until the grid
  unmounts (leaving the plan page, switching to list view, reloading). Paging does not forget it.
  The memory is in the component only: no storage, no server state. *(charter default 7.
  Reason: a row vanishing under the cursor reads as a bug and can't be un-clicked. "Until the grid
  unmounts" is the spec default reading of "until leave or reload".)*
- **R57.** Because the window counts only open rows that are not kept (R51), ticking a step in
  the window keeps it (R56) and lets the next hidden open row in, if any: the overflow count drops
  by one and the card grows by at most one row per tick until it is left. Unticking a kept step
  leaves it drawn and kept: no row leaves the card, and the overflow count does not go back up. A
  failed tick reverts as today and the step stays drawn.
- **R58.** On a bounded card a task step's text **clamps to 2 lines**, line breaks kept and long
  words wrapping, as the note row does (`NOTE_ROW_LINES`, `clampClass`). Renaming opens today's
  input holding the full text; after saving, the text clamps again. Note steps keep their existing
  2-line chip. The milestone's own title is not clamped. *(charter default 6. Reason: the same
  approach as the note clamp. That it applies to small cards too (R59) is a spec default: the
  clamp is what bounds one long step, and a step under two lines looks the same either way.)*
- **R59.** A **small card**, with at most 5 open rows and no done task steps, draws every step with
  no done line and no overflow link: exactly as today, save a step longer than two lines, which
  clamps (R58). *(charter default 9.)*

#### Drag and move

- **R60.** On a bounded card only drawn rows can be dragged, and only drawn rows are drop
  targets: the steps' sortable set is the drawn ids. A drop reorders the whole set as today
  (FS-0009): the step lands beside its drop target, and hidden steps keep their places relative
  to each other. Reordering among hidden steps happens on the milestone page. Dragging cards among
  cards is unchanged. *(charter default 8.)*
- **R61.** Move up and Move down keep their meaning over the whole set of siblings (`moveProps`,
  unchanged). Moving a step past the window's edge can move it into the hidden part; moving is not
  a touch under R56, so it goes. *(Scoping edge, accepted. Reason: consistent with charter
  default 4.)*

#### Unchanged, and bounds

- **R62.** Unchanged on a bounded card: chevron collapse (a collapsed card draws no steps, no done
  line and no overflow link, as today), the meter (done/total over **all** task steps, folded and
  hidden ones included), the completion nudge (R10–R14), the add-step composer (R45), the trace
  (R33), the card's menu and its Open link. A card whose task steps are all done draws the done
  line, any note rows, a full meter and the nudge. *(charter default 10.)*
- **R63.** The change is client only, in `ChecklistGrid.tsx` and a pure helper in `client/src/lib`
  that, given a card's rows and its kept ids, returns the folded done count, the drawn rows and the
  overflow count. The list view, the archived view, the day plan, the milestone page, board paging
  (FS-0008 R25–R32) and every request are unchanged.

### Acceptance Criteria

- [ ] With the flag on, a milestone with 14 done and 8 open task steps draws "✓ 14 done", the
      first 5 open steps in plan order, and "+3 more →", above the add-step composer.
- [ ] The done line and the overflow link both go to `/plan/‹planId›/m/‹milestoneId›`, with
      accessible names "14 done steps: open ‹title›" and "3 more steps: open ‹title›".
- [ ] Note steps count as open rows: a milestone with 3 open tasks and 4 notes, interleaved,
      draws the first 5 of those 7 rows in plan order and "+2 more →".
- [ ] A small card (≤5 open rows, nothing done) draws every step, with no done line and no
      overflow link.
- [ ] A milestone with done steps and ≤5 open rows draws the done line and no overflow link; with
      >5 open rows and nothing done, the overflow link and no done line.
- [ ] Note cards, and a milestone card without `milestoneHref`, draw every step as today.
- [ ] Ticking a step in the window leaves it drawn, struck through; the next open row appears and
      "+N more" drops by one. Unticking it leaves it drawn, the row that joined stays, and
      "+N more" does not go back up.
- [ ] A step duplicated inside the window is drawn after its source and no drawn row leaves the
      card; "+N more" is unchanged.
- [ ] At N = 1 the accessible names are singular: "1 done step: open ‹title›" and
      "1 more step: open ‹title›".
- [ ] A step added by the card's "+ add step" to a card with 5 open rows already is drawn, and the
      overflow count does not include it. The same holds for a step added by the new-milestone
      composer's filling and for a duplicated step.
- [ ] Kept steps stay drawn after paging away and back; after the grid remounts (reload, or list
      view and back) they fold or hide again by R51–R54.
- [ ] Hidden steps render no checkbox, menu or grip; the card's step sortable set holds only the
      drawn ids.
- [ ] A step's text longer than two lines is clamped on the card; Rename shows the full text in
      the input.
- [ ] The meter still counts every task step, folded and hidden ones included.
- [ ] A collapsed card draws no done line and no overflow link.
- [ ] A milestone whose task steps are all done draws the done line, a full meter and the nudge.
- [ ] With the flag off, a 14-done/8-open milestone draws all 22 steps, no done line, no overflow
      link and no step clamp: the card's markup matches today's (pinned by a test).
- [ ] The helper is pure and unit-tested: open rows, window, kept ids, folded count, overflow
      count.
- [ ] No request, route or other view changes; the list view is unchanged.
- [ ] Client test suite, lint and build pass.

### Edge States

| Situation | Behavior |
| --- | --- |
| No steps | As today: date chip, add-step composer (R59). |
| ≤5 open rows, nothing done | As today, step clamp aside (R59). |
| All task steps done, no notes | Done line, no rows, full meter, nudge (R62). |
| All task steps done, 7 notes | Done line, first 5 notes, "+2 more →", nudge. |
| Only note steps, 8 of them | No meter (as today, "8 notes"), first 5 notes, "+3 more →". |
| Closed milestone (R8) with open steps | Bounded as any other, faded as today. |
| Step ticked in the window | Kept, struck through; next open row joins; overflow drops by one (R57). |
| Kept step unticked again | Stays drawn and kept; no row leaves, overflow stays (R51, R57). |
| Duplicate lands inside the window | Copy kept and drawn; no row leaves; overflow unchanged (R51). |
| Tick fails | Reverts as today; the step stays drawn (R57). |
| Step added to a full card | Kept and drawn; not in the overflow count (R56). |
| Add fails | No step, nothing kept; today's error. |
| Drawn step deleted or archived | It goes; the next hidden open row joins the window. |
| Drawn step converted to a note, or a note to a task | Still an open row; no jump. |
| Drawn step outdented | It leaves the card as today; the next open row joins. |
| Move down from the window's last row | Swaps with a hidden step and leaves the card (R61). |
| Drag onto a drawn step | Reorders the whole set; hidden steps keep their relative order (R60). |
| Checklist filter on | Note steps are not in the input, so not rows; tasks bound as above. |
| Traced milestone filling past 5 open rows | Each new step is kept and drawn (R56). |
| Paging away and back | Kept steps still drawn (R56). |
| Reload, or list view and back | Kept steps forgotten; done ones fold, extra open ones hide. |
| Step with a date chip and long text | Text clamps to 2 lines, chip beside it as today. |
| Flag off | Today's card, unchanged in every row (R49). |

### Out of Scope

- The list view, the archived view, the day plan and the dashboard.
- The milestone page (FS-043WP): it already shows every step and is where hidden steps are worked.
- Board paging and height (FS-0008 R25–R32).
- Expanding a card inline, a per-card pager or scroll, masonry and virtualization (rejected in
  scoping: scroll inside scroll, controls on every card, reading order and drag).
- Remembering kept steps across reloads, or any stored per-card state.
- Clamping the milestone's own title.
- A per-user setting for the cap or the flag; the flag is a code constant.
- Any API, gRPC, data or route change.

## Change: fit-first milestone card
Status: work-order
Date: 2026-12-10

The bounded card (§Change: bounded milestone card) folded done steps as soon as there was one,
so a card that would have fit whole showed "3 done" and one step, saving space for nothing. Its
kept-step rule also meant ticking left rows crossed out in place, and a step added past the cap
stayed drawn, so the card only snapped to its bound after a reload. This change makes the card
fit first: everything is drawn while it fits, done steps fold only when that is what makes it fit,
and the card re-folds live, with a short fold-up animation, the moment a break point is crossed.
The done summary becomes a chip with a hover show/hide toggle, and the overflow becomes a faded
last row with a count. Picked in two rounds of `/variants`: D3 (chip) + M4 (fade and count),
then A1 (fold up) + T3 (show / hide, small, beside the chip).

Client only, in `ChecklistGrid.tsx` and the pure helper in `client/src/lib/boundedCard.ts`.
**Superseded** from the previous change: R50–R57 and R59 (rows, window, done line, overflow link,
drawn rows, kept steps, small card), and the acceptance criteria and edge states that quote them.
**Standing:** R48 (which cards), R49 (the flag; off is today's full card), R58 (2-line step
clamp), R60 (only drawn rows drag), R61 (Move up/down), R62 (unchanged parts), R63 (client only).

### Requirements

#### Fit

- **R64.** A card's **rows** are its children in the grid's input, task and note steps alike, in
  plan order. A note is never done. The **row budget** is **7**: the most step-area lines a bounded
  card draws, counting the chip and the overflow line as one each. Rows count one each whatever
  their text length; the 2-line clamp (R58) bounds a long one. *(Default. Reason: 7 is the tallest
  the bounded card already was, chip plus 5 rows plus overflow.)*
- **R65.** **Fits:** with at most 7 rows the card draws every row in plan order, done steps
  crossed out in place, with no chip and no overflow. *(User: "try to get everything to fit, and
  only if it can't it shows more.")*
- **R66.** **Fold:** with more than 7 rows and **at least 2** done task steps, every done step
  folds into the **done chip**, and the card draws the chip, then its open rows in plan order. One
  done step never folds: a chip reading "1 done" takes the same line the step does. *(User: a
  single item is not worth collapsing. Folding is all or nothing: never some done steps crossed
  out and the rest in the chip.)*
- **R67.** **Overflow:** if the folded card still needs more than 7 lines (more than 6 open rows),
  it draws the chip, the first **5** open rows and the overflow line. A card with at most 1 done
  step and more than 7 rows draws its first **6** rows in plan order (a done one crossed out) and
  the overflow line. Either way the card is 7 lines.
- **R68.** The **overflow line** reads "N more", right-aligned and quiet, where N counts the rows
  not drawn. It links to the milestone's page, named "N more steps: open ‹title›". N is always
  at least 2, because a line that stood for one row would take that row's place. The last drawn
  row above it is faded, so the list reads as continuing. It never
  expands the card inline.
- **R69.** The **done chip** is a small pill reading "N done", N counting the folded done steps. The
  chip links to the milestone's page, named "N done steps: open ‹title›". N is at least 2 (R66).
- **R70.** Order on a bounded card: the chip, the drawn rows, the overflow line, then the add-step
  composer as today.

#### Show and hide

- **R71.** Beside the chip sits a **show/hide toggle**: a small text button, the chip's size and
  colour, reading "Show" or "Hide", no border or fill. It appears while the pointer is over the
  chip's line or it has focus, and always on devices without hover. *(User: "small with a slicker
  design that fits the theme, right next to it".)*
- **R72.** **Show** draws every row in plan order, done ones crossed out, with the chip (and its
  "Hide") still on top and no overflow line: the card may then run past 7 lines, by choice.
  **Hide** returns to R66–R67. The shown state is per card, in the grid only, and forgotten when the
  grid unmounts. No storage, no server state.

#### Live re-fold and motion

- **R73.** The card re-folds **live**. Ticking, unticking, adding, duplicating, deleting,
  archiving, outdenting or converting a step re-applies R65–R67 at once; nothing waits for a
  reload, and no step is kept drawn past its rule. *(User: "x more should be fixed to be hidden".
  This removes the previous change's kept steps.)* Ticking an open row on a folded card sends it
  into the chip and lets the next hidden open row in.
- **R74.** Crossing a break point animates: a row leaving the drawn set **folds up** (its height
  closes while it fades and lifts slightly), and a row joining **unfolds** the same way in
  reverse, about 300 ms. When the chip's or the overflow's count changes, the number pulses once.
  A leaving row is inert while it folds. *(Picked: A1 fold up.)*
- **R75.** Under `prefers-reduced-motion` nothing moves: rows appear and disappear at once, and no
  pulse plays.
- **R76.** Motion plays only for a card that was already on screen with its steps open. First
  render, paging to a card, expanding a collapsed card and a card's own arrival draw it at rest.

### Acceptance Criteria

- [ ] 3 done + 4 open (7 rows): all seven drawn, done ones crossed out; no chip, no overflow.
- [ ] 1 done + 6 open (7 rows): all seven drawn.
- [ ] 3 done + 5 open (8 rows): chip "3 done", then the 5 open rows; no overflow.
- [ ] 3 done + 6 open: chip, the 6 open rows, no overflow (7 lines).
- [ ] 14 done + 8 open: chip "14 done", the first 5 open rows, "3 more"; the 5th row is faded.
- [ ] 1 done + 8 open: the first 6 rows (the done one crossed out where it sits), "3 more".
- [ ] 0 done + 9 open: the first 6 rows, "3 more".
- [ ] Notes count as open rows in every rule above.
- [ ] Chip and overflow link to `/plan/‹planId›/m/‹milestoneId›` with the names in R68–R69.
- [ ] "Show" draws every row with the chip and "Hide" on top and no overflow; "Hide" folds back.
      The toggle is hidden at rest and shown on hover or focus of the chip's line.
- [ ] Ticking an open row on a folded card: it leaves the drawn rows, the chip reads one more, the
      next hidden open row joins, the overflow reads one less, with no reload.
- [ ] Adding a step that takes a card from 7 to 8 rows folds its done steps (when there are 2 or
      more) without a reload.
- [ ] A leaving row is rendered inert during its fold, then removed; reduced motion skips it.
- [ ] The flag off still draws today's full card (R49).
- [ ] The helper is pure and unit-tested: budget, fold, overflow, one-done, notes, shown.
- [ ] Client test suite, lint and build pass.

### Edge States

| Situation | Behavior |
| --- | --- |
| No steps | As today. |
| Exactly 7 rows | Fits: all drawn (R65). |
| 8th row added, 2+ done | Done steps fold into the chip, animated (R66, R74). |
| 8th row added, 0–1 done | First 6 rows and "2 more" (R67). |
| All task steps done, 8+ rows, no notes | Chip, no rows, full meter, nudge. |
| Shown, then a step ticked | Stays shown; the step crosses out in place. |
| Shown, then rows drop to 7 or fewer | Fits; chip and toggle go; the shown state no longer matters. |
| Untick a step while shown | Stays shown; the chip count drops by one. |
| Last done step unticked so done < 2 | Unfolds: the done one is drawn crossed out in place (R67). |
| Drawn step deleted | It goes; the next hidden row joins, animated. |
| Ticking several steps quickly | Each fold runs on its own; the counts are always current. |
| Collapsed card | Draws no steps, chip or overflow, as today (R62). |
| Paging away and back | The card draws at rest; the shown state survives on the same mount. |
| Reduced motion | No animation (R75). |
| Flag off | Today's full card (R49). |

### Out of Scope

- Measuring rendered height: the budget counts rows (R64).
- Remembering the shown state across reloads.
- Animating cards among cards, or the list view.
- Any API, gRPC, data or route change.
