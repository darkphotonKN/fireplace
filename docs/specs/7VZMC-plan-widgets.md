# FS-7VZMC: Small widgets on the plan page

> Status: work-order · SPECIFICATION.md: client `## Widgets` "Small widgets on the plan page"; api-gateway `## Plan widgets` "Shared scratchpad per plan" → this FS · Builds on: FS-QMRB1 (the layout that places, shows and hides widgets), FS-02JBZ / FS-QVWTD (the day plan ticks the tally counts), FS-KK5FT (the day plan's plan date), FS-12ZMF (owners, members, R32's 404) · Related ADRs: docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0009-consolidate-to-gateway-plan-insights.md, docs/adr/0010-three-databases-one-postgres-instance.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0020-account-preferences-live-in-the-owning-service.md

## Summary

Four small, optional blocks for the plan page, so you can work your to-do list with a timer,
a place for stray thoughts and a sense of what you got done, without leaving the page:
**Pomodoro** (a 25/5/15 focus timer), **Scratchpad** (one shared sticky note per plan),
**Today tally** (today's ticks and focus rounds at a glance) and **Break reminder** (an in-app
nudge to stand up). This FS owns what each widget does. Where a widget sits, whether it shows,
and that every widget is off by default belong to FS-QMRB1.

Scoped 2026-12-10/11 with the owner, with clickable mock-ups (the variants skill; round 2
compared three Pomodoro designs). Locked 2026-12-11, not run through challenge-me. The open
questions the session left were settled by the owner's charter for this run, pre-approved;
each is marked **charter default** below with its reason. Terms follow `client/CONTEXT.md`
`### Plan page layout`: **widget**, **section**, **layout**.

Decisions and rejected alternatives carried from scoping:

- **Why widgets:** "customize our productivity space and really hone in". Small blocks beside a
  large section (FS-QMRB1's row rule) let you track time while looking at your to-do list.
- **Pomodoro is design P2 "Strip"**, picked from three. It is the shortest, so it stacks under a
  second widget beside a section without making the row taller, and its pips show where you are
  in the set at a glance. Rejected: **P1 Ring** (dial and mode chips; familiar, but the tallest at
  about 330px); **P3 linked to a task** (pick a Day plan item and count rounds against it; it
  turns a widget into a feature with stored data, so it's parked as a possible later change).
- **Pomodoro state is device-local** and survives reloads and plan switches: one timer per
  browser, not per plan, no backend (owner's pick).
- **Scratchpad is one per plan, stored on the account, shared by every member** (owner's pick
  over private per member). The scoping phrase: "capture it, don't chase it".
- **Today tally counts today's day plan ticks plus today's focus rounds** (owner's pick).
  Rejected: "any item ticked today", which needs a completion time on items in plan-service: a
  migration and a contract change.
- **Break reminder is in-app, at an interval you pick**, with a pulsing widget and a toast.
  Rejected: a browser notification (needs a permission prompt); widget-only with no toast.

"Focus" in this FS is the Pomodoro's **focus round** (its 25-minute work mode). It is not
**Focus mode**, the Day plan's List | Focus view (FS-BQ6GA), and not the **focus style**.

## Requirements

### All widgets

1. **R1.** The four widgets are identified as `pomodoro`, `scratchpad`, `today_tally` and
   `break_reminder`. These ids are what FS-QMRB1's layout stores. (Charter default: the ids are
   the contract between the two FSs, so they are fixed here and never renamed; a renamed id
   would read as an unknown widget in stored layouts.)
2. **R2.** Each widget is a **self-contained component** that the layout can mount anywhere: in a
   side column beside a section (about 300px wide) or in a widget row (half a row, or a full
   row on narrow screens). It fetches or reads everything it needs itself, given at most the
   plan id, and lays itself out correctly at **any width from 300px up to the full page width**.
   It never assumes a height from its neighbour. (Charter default: FS-QMRB1 owns placement, so a
   widget can't know where it will be put.)
3. **R3.** The widgets live under `client/src/components/widgets/`, one component per widget,
   with a shared **widget frame** (title in the widget's header, body below, the design
   guideline's card surface, tokens and radius). A **registry** there maps each id in R1 to its
   title, its component and, where it has one, its **on-hidden action** (R4). FS-QMRB1's layout
   mounts widgets only through this registry.
4. **R4.** **Hidden means no running work.** When the layout hides a widget, or the layout as read
   on this device has it hidden, the layout calls the widget's on-hidden action: the Pomodoro
   pauses (R16) and the Break reminder turns off (R52). A hidden widget is not mounted, runs no
   timer and fires no toast. Scratchpad and Today tally have no on-hidden action.
5. **R5.** **No widget calls a model**, on any path (ADR-0019). Nothing a widget stores or shows is
   read by FireIntelligence or any AI context.
6. **R6.** On-device state (the Pomodoro, the Break reminder's interval and clock) is kept in
   `localStorage` (ADR-0020 rule 5), each under one versioned key: `fireplace:pomodoro` and
   `fireplace:break-reminder`. A stored value that doesn't parse, or carries an unknown version,
   reads as no state. If storage is blocked, the widget works for the life of the page and
   remembers nothing.
7. **R7.** Every widget follows `client/docs/design-guideline.md`: tokens only, the coral
   primary used once per widget at most, sentence-case copy, `prefers-reduced-motion` honoured
   (a pulse or bar transition becomes a static highlight or an instant change). Icon buttons
   use `lucide-react` (already a dependency) and carry an accessible name. No new client
   dependency.

### Pomodoro (`pomodoro`)

8. **R8.** **Modes and durations are fixed:** Focus 25:00, Short break 5:00, Long break 15:00.
   (Charter default D1: the owner settled on the classic Pomodoro and a settings UI would make
   the strip taller; configurable durations are out of scope for v1.)
9. **R9.** **The set:** focus rounds are numbered 1 to 4. After focus round 1, 2 or 3 comes a
   Short break; after focus round 4 comes a Long break, and after it focus round 1 again.
   (Charter default D1: the standard rhythm, and what the four pips show.)
10. **R10.** The timer is **idle** (full time of its mode, not started), **running** or
    **paused**. Its stored state is: the mode, the focus round (1–4), the status, the **end
    time** while running, the remaining time while paused, today's local date with today's
    round count, and the end time of the last round counted (R14). The time shown is always
    computed from the stored end time, never counted down in memory, so a background tab, a
    sleeping laptop or a reload shows the right time. (Charter default D4: it survives reloads
    and plan switches.)
11. **R11.** **One timer per browser.** Every plan page in this browser, and every tab, shows the
    same timer. Switching plans neither resets nor restarts it. A change in one tab shows in the
    others (the `storage` event); a change in this tab shows in every widget here that reads it
    (an in-tab subscription, since `storage` doesn't fire in the tab that wrote). (Charter
    default D4.)
12. **R12.** **Controls**, as icon buttons: **Play/Pause** (one button: idle or paused → running
    with end time = now + remaining; running → paused with the remaining time kept), **Reset**
    (the current mode back to its full time, idle; the round and today's count don't change)
    and **Skip to next** (the mode advances by R9 as if it had ended, idle at the next mode's full
    time; a skipped focus round is **not** counted in today's rounds).
13. **R13.** **When a mode runs out**, the mode advances by R9 and the timer waits, idle, at the
    next mode's full time. **The next mode doesn't auto-start.** (Charter default D1: starting a
    break or a round is a deliberate act.) Until the next Play, Skip or Reset, the label carries a
    short note of what ended: "Focus done" or "Break over". There is **no sound** (charter default
    D2: a chime needs a mute control and an audio decision; out of v1).
14. **R14.** **A finished focus round counts once.** When a running focus round reaches its end
    time, today's count goes up by one, and the round's end time is stored as the last counted.
    A round whose end time equals the last counted is never counted again, so two tabs, a reload
    or a late timer can't double count. The whole advance is one read-modify-write of the stored
    value whose result is the same whichever tab writes it. A round that ran out while no tab was
    open is counted, once, at the next load. (Charter default D4.)
15. **R15.** **Today's rounds reset at local midnight.** A round counts on the local date of its
    end time. When the stored date isn't today's local date, today's count reads as 0 and the
    next count starts the new date. The round position (the pips) isn't tied to the day and
    carries on. (Charter default D4.)
16. **R16.** **Hiding a running Pomodoro pauses it** at its remaining time (R4); a paused or idle
    one is left as it is. Showing it again doesn't resume it. This also applies when this device
    reads a layout in which the Pomodoro is hidden, for instance hidden on another device.
    (Charter default D3: a timer you can't see shouldn't end a round behind your back.)
17. **R17.** **The P2 "Strip" design**, top to bottom:
    - the **mode label**: "Focus · round 3 of 4" for a focus round, "Short break" or "Long break"
      for a break, plus the R13 note when one applies;
    - the **time** as `mm:ss` in big tabular digits (about 54px, `tabular-nums`, so the width
      doesn't jump), updated at least once a second while running;
    - **one progress bar** of the current mode's elapsed fraction;
    - a row with **four round pips** (the pips before the current focus round are filled, the
      current one is marked; in a break, the pips up to and including the round just finished
      are filled), the icon buttons Play/Pause, Reset and Skip to next, and **"N today"**,
      today's round count.
    At 300px it fits without wrapping the time or the buttons.
18. **R18.** Accessibility: the buttons are named "Start", "Pause", "Reset" and "Skip to next";
    the time is not announced every second; a mode change is announced politely.

### Scratchpad (`scratchpad`)

#### Storage and access (api-gateway)

19. **R19.** The scratchpad is stored in api-gateway, in a new package beside `internal/notes`, in
    its own table `plan_scratchpads` in the gateway's database: `plan_id` (UUID PK, no FK: plans
    live in plan-service's database, ADR-0010), `text` (TEXT NOT NULL), `version` (BIGINT NOT
    NULL), `updated_at` (TIMESTAMPTZ NOT NULL DEFAULT NOW()). One migration adds it, taking the
    next free number when it lands. (Charter default D5: plan-service and `common/` beyond errcode
    are out of this run's bounds, and the gateway already stores plan-keyed data in `notes`; the
    access decision stays plan-service's, R21.) It is not the gateway's hidden notes system and
    shares no table, type or route with it.
20. **R20.** **No row means an empty scratchpad:** a read answers `text: ""`, `version: 0`,
    `updatedAt: null`, and nothing is written until the first save. (Charter default D5.)
21. **R21.** **Access is the plan's relation** (ADR-0015): both operations ask the gateway's one
    access seam (`plangw.Access`, through the same owner-or-member check the notes routes use)
    before touching the table. The plan's **owner and every member** may read and write; all of
    them see and edit the same text. A caller with no relation, or no such plan, gets **404
    `NOT_FOUND`**, the same answer as for the plan itself (FS-12ZMF R32). (Charter default D7.)

#### Saving

22. **R22.** **A save carries the version it started from.** A save whose `version` equals the
    stored version (0 when there is no row) writes the text, sets the version to that number
    plus one and `updated_at` to now, and answers the new state. Any other version is **stale**:
    nothing is written and the answer is **409 `VERSION_CONFLICT`**. The compare and the write
    are one atomic statement, so two saves from the same version can't both win. (Charter
    default D5: last write wins would silently drop a member's text.)
23. **R23.** A save whose text equals the stored text, at the current version, is a no-op: it
    answers the current state and doesn't bump the version.
24. **R24.** **Length:** the text is 0 to **10,000 characters** (Unicode code points), stored as
    sent: not trimmed, line breaks and whitespace kept. Empty text is valid (it clears the pad).
    Over 10,000 is refused with **400 `VALIDATION_FAILED`**, decided by the gateway, which owns
    the scratchpad; the HTTP schema carries no `maxLength` on `text` (ADR-0005: a domain rule, the
    same split as FS-65B3N R9). Text Postgres can't store (a NUL character) is refused the same
    way. (Charter default D6: a sticky note, not a document; the bound keeps a row small.)
25. **R25.** `version` is a required integer, minimum 0, and `text` a required string; a missing
    or mistyped field, a negative version, or an unknown member is **422 `VALIDATION_FAILED`**
    (shape, ADR-0005). No request carries a plan id in the body or any identity field: the plan
    is the path's, the caller is the verified token's.
26. **R26.** `VERSION_CONFLICT` is a new code in `common/errcode` (additive, ADR-0004): **409**,
    "the write named a version that is no longer current; read again and retry". It is named
    generically so that the next optimistic write can reuse it. The gateway attaches it itself
    (it decides the rule), through an `apierr` helper that answers a 409 problem with a chosen
    code, the 409 counterpart of `apierr.Refusal`.

#### On screen (client)

27. **R27.** The widget loads the plan's scratchpad when it mounts and again when the plan
    changes. Until the read lands the text box is disabled with "Loading…". A failed read shows
    "Couldn't load the scratchpad." with **Retry**. A **404** shows "This plan isn't reachable."
    and no text box.
28. **R28.** A plain multi-line text box labelled "Scratchpad", placeholder "Capture a stray
    thought…", filling the widget's width and growing to a capped height, then scrolling.
29. **R29.** **Autosave, debounced:** a save is sent about **800ms after the last keystroke**, and
    at once on blur and when the widget unmounts or the plan switches with unsaved text. One save
    is in flight at a time; edits made meanwhile are saved after it, from the version it
    returned. A small status reads "Saving…", then "Saved". (Charter default D6: no save button
    to forget.)
30. **R30.** **Length on screen:** past 9,000 characters a count shows ("9,412 / 10,000"). Over
    10,000 the count turns destructive, the status reads "Too long to save", and autosave holds
    until the text is back within the limit. The client never truncates. The client counts code
    points, as the server does.
31. **R31.** **A stale save (`VERSION_CONFLICT`)**: the widget reads the scratchpad again and shows
    a conflict view: "Someone else changed this." with **their text** (newer, read-only) above
    **your draft** (still editable), and two actions: **Keep mine** (saves your draft from the
    new version; it may conflict again, which repeats this) and **Use theirs** (drops your draft
    and shows theirs). Autosave holds while the conflict shows. At 300px the two stack. (Charter
    default D5.)
32. **R32.** **Other members' edits** show on the next read: on mount, on plan switch, and when
    the window regains focus while this widget has nothing unsaved and no save in flight. There
    are no live updates.
33. **R33.** A save that fails for another reason (503, network) keeps the text, shows
    "Couldn't save." with **Retry**, and retries on the next edit. A 404 on save shows the R27
    "not reachable" state; the unsaved text is shown read-only so it can be copied.
34. **R34.** The widget branches on `code`, never `detail` (ADR-0004). Request and response types
    come from the generated client (`client/src/api/generated/`), wrapped in
    `client/src/api/scratchpad.ts`; none is hand-written. `VERSION_CONFLICT` joins the client's
    `ErrorCode` list.

### Today tally (`today_tally`)

35. **R35.** The tally shows two figures for this plan: **ticked**, the number of distinct entries
    ticked on today's day plans, FireIntelligence's plan and My day together, with an item
    ticked in both counted once (by item id; an entry with no item id by its entry id); and
    **focus rounds**, today's count from the Pomodoro's state (R14, R15). Copy: "3 ticked" and
    "2 focus rounds" ("1 focus round" singular), under the title "Today". The two aren't summed.
    (Charter default D8: the owner's pick, which needs no done-at time on items.)
36. **R36.** **No new endpoint and no second read.** The ticked figure comes from the day plans the
    Day plan section has already loaded (`useDayPlans`, behind `DayPlanSection`): the section
    publishes its ticked set for the plan and its plan date on the page, and the tally reads it.
    The tally never calls a day plan or checklist endpoint itself. (Charter default D8: the data
    is already on the page; a second read could disagree with what the section shows.)
37. **R37.** "Today" for ticks is the day plans' own day, the **plan date** under the plan's daily
    reset (FS-KK5FT); for focus rounds it is the local calendar day (R15). The two can differ
    between midnight and a later reset hour, and that is accepted.
38. **R38.** The tally updates as ticks land in the section (both plans' rows, ticks and unticks)
    and as rounds are counted (R11's subscription and the `storage` event), without a reload.
    The ticked figure follows what the section shows, optimistic ticks included, and goes back
    with them when one fails.
39. **R39.** While the day plans are loading, or failed to load, the ticked figure shows "–" and
    focus rounds still show. An empty or not-yet-planned day shows "0 ticked". The tally works the
    same whether or not the Pomodoro is shown (its state is read from storage).

### Break reminder (`break_reminder`)

40. **R40.** **The interval** is one of **30, 45, 60 or 90 minutes**, default **60**, picked in the
    widget and kept in `localStorage` on this device. (Charter default D9: a short fixed list is
    enough and fits 300px.)
41. **R41.** **The clock starts when the widget is shown** (mounted and not hidden), from a full
    interval, unless a live clock is already stored. The clock is stored as a **due time** while
    running, or as the remaining time while held, so it survives reloads, plan switches and
    other tabs, like the Pomodoro. A stored due time more than one interval in the past is stale
    (no plan page was open; nobody was sitting there) and the clock restarts from a full
    interval. A due time in the past by less than that is due at once.
42. **R42.** **Held during a Pomodoro break:** while the Pomodoro is running a Short or Long break,
    the clock holds at its remaining time; it runs on when that stops being true (the break ends,
    is paused, reset or skipped). (Charter default D9: a break is already a break.)
43. **R43.** The widget shows the time to the next nudge ("Next break in 42 min"), "Held during
    your break" while R42 holds, and the interval picker.
44. **R44.** **When the clock reaches the due time:** the widget turns **due**: it pulses (a
    primary ring; a static highlight under reduced motion), reads "Time to stand up and stretch.",
    and offers **Snooze 10 min** and **Dismiss**. At the same moment an **in-app toast** appears
    (the existing `use-toast` / `Toaster`) with the same line and the same two actions, once per
    due time per tab. The toast may close on its own (the Toaster's timing is unchanged); the
    widget stays due until one of the actions is taken. There is no browser notification and no
    sound. (Charter default D9.)
45. **R45.** **Snooze** makes it due again in **10 minutes**. **Dismiss** restarts the clock from a
    full interval. Either, from the widget or any tab's toast, clears the due state in every tab
    (shared storage). (Charter default D9.)
46. **R46.** **Changing the interval** restarts the clock from the new full interval and clears a
    due state.
47. **R47.** While due, the clock doesn't run; nothing more fires until Snooze or Dismiss.
48. **R48.** Several tabs share one clock (R41). Each tab that shows the widget may show its own
    toast for the same due time; that is accepted.
49. **R49.** The clock is checked at least once a second while shown and again when the tab
    becomes visible, so a background tab turns due when it is next seen.
50. **R50.** The pulse is the widget's one coral moment; at rest the widget uses no primary.
51. **R51.** The Break reminder reads the Pomodoro's stored state only through the Pomodoro's own
    state module, never by parsing its storage key itself.
52. **R52.** **Hidden means off** (R4): hiding the widget clears the stored clock and any due
    state; the interval is kept. Showing it again starts a fresh clock (R41). (Charter default
    D9.)

## User Stories

1. As a user working my to-do list, I want a Pomodoro beside it, so that I can time focused work
   without leaving the plan page.
2. As a user, I want a familiar 25/5/15 rhythm with a long break every fourth round, so that I
   don't have to set anything up.
3. As a user, I want the time in big, steady digits, so that I can read it at a glance from the
   corner of my eye.
4. As a user, I want to see which round of the set I'm on, so that I know when the long break
   is coming.
5. As a user, I want the next round or break to wait for me, so that a timer never starts while
   I'm away.
6. As a user, I want to pause, reset and skip ahead, so that the timer fits an interrupted day.
7. As a user, I want my timer to keep going when I reload or switch plans, so that moving around
   the app never loses my round.
8. As a user with two tabs open, I want both to show the same timer and count a round once, so
   that my count is honest.
9. As a user, I want "N today" to start at zero each morning, so that it shows today's work, not
   yesterday's.
10. As a user, I want hiding the Pomodoro to pause it, so that a timer I can't see never runs out
    on me.
11. As a member of a shared plan, I want one scratchpad we all see, so that stray thoughts about
    the plan land in one place.
12. As a user, I want the scratchpad to save as I type, so that I never lose a thought to a
    forgotten button.
13. As a user, I want to be told when someone else changed the scratchpad while I was typing,
    and to see both texts, so that neither of us silently loses words.
14. As a user, I want to keep my draft or take theirs in one click, so that a conflict is quick
    to settle.
15. As a user, I want a clear limit with a count near it, so that a long paste doesn't fail
    without warning.
16. As a user, I want the scratchpad to show the latest text when I come back to the tab, so that
    I'm not editing an old copy.
17. As a user removed from a plan, I want the scratchpad to say the plan isn't reachable and
    still let me copy what I hadn't saved, so that my last thought isn't lost.
18. As a plan owner, I want strangers to learn nothing about my plan from its scratchpad, so that
    private plans stay private.
19. As a user, I want to see how many entries I ticked today and how many focus rounds I did, so
    that I can feel the day's progress at a glance.
20. As a user, I want an item ticked on both day plans counted once, so that the tally isn't
    inflated.
21. As a user, I want the tally to move the moment I tick, so that it matches the Day plan.
22. As a user, I want the tally to cost the page no extra loading, so that the page stays quick.
23. As a user who sits too long, I want a nudge to stand up at an interval I choose, so that I
    take care of myself while I work.
24. As a user, I want to snooze the nudge for ten minutes, so that I can finish a thought first.
25. As a user, I want the nudge held while I'm on a Pomodoro break, so that it doesn't nag me
    when I'm already resting.
26. As a user, I want the nudge to show as a toast even when the widget is out of view, so that I
    notice it.
27. As a user, I want a hidden reminder to never fire, so that hiding it really turns it off.
28. As a user, I want every widget to look right in a narrow side column and in a full row, so
    that I can place it wherever I like.
29. As a user with reduced motion set, I want no pulsing or sliding, so that the widgets are
    comfortable to use.
30. As a developer, I want each widget self-contained behind a registry of fixed ids, so that the
    layout can mount any of them anywhere and stored layouts never break.
31. As a developer, I want no widget to call a model, so that opening the page never spends
    tokens (ADR-0019).

## Acceptance Criteria

### Widget kit

- [ ] `client/src/components/widgets/` holds a widget frame, one component per widget, and a
      registry keyed by exactly `pomodoro`, `scratchpad`, `today_tally`, `break_reminder` with
      title, component and the on-hidden actions of R4.
- [ ] Each widget renders without overflow or clipped controls at 300px and at full page width,
      checked visually in a browser at both widths in both themes and recorded in the change's
      report, not as a unit test. *Coordinator decision (charter), review round 1: jsdom does
      no layout, so a component test can't see overflow at any width; the check is a visual
      one.*
- [ ] No widget, and nothing it imports, calls an insights or model endpoint.
- [ ] `client/package.json` dependencies are unchanged.

### Pomodoro

- [ ] A fresh browser shows "Focus · round 1 of 4", 25:00, an empty bar, the first pip marked and
      "0 today".
- [ ] Start runs it; Pause holds the remaining time; Start again resumes from it.
- [ ] Reset puts the current mode back to full time, idle, and leaves round and count unchanged.
- [ ] Skip to next advances by R9, idle, and does not change today's count.
- [ ] A focus round running out adds one to "N today", shows a Short break (Long break after
      round 4) at full time, idle, with "Focus done"; a break running out shows the next focus
      round, idle, with "Break over".
- [ ] With the clock faked forward past the end time while the tab is hidden, the time shown on
      return is correct and the round counts once.
- [ ] Two simulated tabs processing the same finished round leave the count up by exactly one;
      a reload after the round counted doesn't count it again.
- [ ] A round that ended while no tab was open counts once at the next load.
- [ ] A stored count from yesterday reads as "0 today"; the pips are unchanged.
- [ ] The Pomodoro's on-hidden action pauses a running timer at its remaining time and leaves an
      idle or paused one alone.
- [ ] Switching plans (remounting the widget with another plan id) shows the same timer.
- [ ] Corrupt or unknown-version storage reads as a fresh timer; blocked storage works for the page.
- [ ] Digits use `tabular-nums`; buttons carry the R18 names; no sound is played.

### Scratchpad (api-gateway)

- [ ] A migration creates `plan_scratchpads` per R19; its down migration drops it.
- [ ] `getPlanScratchpad` and `putPlanScratchpad` are typed (Huma) operations; `make openapi
      client` regenerates `openapi.yaml` and the TS client, and `make gates` passes.
- [ ] GET with no row → 200 `{text: "", version: 0, updatedAt: null}` and no row is written.
- [ ] PUT version 0 with no row → 200 version 1; PUT from the current version → version + 1.
- [ ] PUT from a stale version (lower or higher) → 409 `VERSION_CONFLICT`, nothing written;
      two concurrent PUTs from the same version → exactly one 200 and one 409.
- [ ] PUT version 0 when a row exists → 409 `VERSION_CONFLICT`.
- [ ] PUT of the unchanged text at the current version → 200 with the version unchanged.
- [ ] Exactly 10,000 code points (multi-byte characters included) is stored; 10,001 → 400
      `VALIDATION_FAILED`; a NUL character → 400 `VALIDATION_FAILED`; empty text is stored.
- [ ] Missing `text` or `version`, a string `version`, a negative `version` or an unknown member
      → 422 `VALIDATION_FAILED`.
- [ ] Owner and member both read and write the same row; a stranger and a missing plan get 404
      `NOT_FOUND` on both operations; unauthenticated → 401.
- [ ] Problem responses are `application/problem+json` (asserted on the 409 and one 400).
- [ ] `VERSION_CONFLICT` is added to `common/errcode/errcode.go` (additive; nothing else in
      `common/` changes).

### Scratchpad (client)

- [ ] The widget shows "Loading…", then the text; a failed read offers Retry; 404 shows "This
      plan isn't reachable."
- [ ] Typing saves once about 800ms after the last keystroke (fake timers), and at once on blur
      and on unmount with unsaved text; status reads "Saving…" then "Saved".
- [ ] Edits made during a save are saved after it, from the returned version.
- [ ] The count shows past 9,000 code points; over 10,000 it turns destructive, reads "Too long
      to save" and no save is sent.
- [ ] A 409 re-reads and shows the conflict view with their text and the draft; Keep mine saves
      the draft from the new version; Use theirs replaces the draft; autosave holds meanwhile.
- [ ] Window focus re-reads only when nothing is unsaved and no save is in flight.
- [ ] A failed save keeps the text with Retry; a 404 on save shows the unsaved text read-only.
- [ ] Branches on `code` only; types come from the generated client.

### Today tally

- [ ] With FireIntelligence's plan and My day both holding the same ticked item plus one other
      ticked entry each, the tally reads "3 ticked".
- [ ] A tick or untick in the Day plan section moves the tally without a reload or a network
      request from the tally (asserted on the request log).
- [ ] A round counted by the Pomodoro, in this tab or another, moves "focus rounds".
- [ ] Loading or failed day plans show "–" ticked with focus rounds still shown; an empty day
      shows "0 ticked".
- [ ] "1 focus round" is singular.

### Break reminder

- [ ] A first show starts a 60-minute clock; the picker offers 30, 45, 60 and 90 and remembers
      the pick across a reload.
- [ ] At the due time (fake timers) the widget pulses with Snooze 10 min and Dismiss, and one
      toast appears with the same actions.
- [ ] Snooze makes it due 10 minutes later; Dismiss restarts a full interval; either clears the
      due state in another (simulated) tab.
- [ ] A running Pomodoro break holds the clock; it runs on when the break ends, pauses or is
      skipped.
- [ ] Changing the interval restarts the clock and clears a due state.
- [ ] A stored due time more than one interval old restarts the clock on load; one less old is
      due at once.
- [ ] The on-hidden action clears the clock and due state and keeps the interval; a hidden
      reminder never toasts.
- [ ] Under `prefers-reduced-motion` the due state is a static highlight.

## Edge States

| Situation | Behavior |
| --- | --- |
| No widgets shown (the default) | Nothing here runs: no timer, no read, no toast (FS-QMRB1 owns the default) |
| Pomodoro: two tabs open | Same timer in both; a finished round counts once (R14) |
| Pomodoro: tab in the background when a round ends | Time is computed from the end time; the round counts on the next tick or visibility change, once |
| Pomodoro: browser closed during a round | At the next load the round has ended: counted once if it was a focus round, mode advanced, idle |
| Pomodoro: a round ends after midnight | Counted on the new date; yesterday's count is gone from view |
| Pomodoro: hidden while running | Paused at its remaining time (R16); stays paused when shown again |
| Pomodoro: hidden on another device | This device pauses it when it reads that layout |
| Pomodoro: skip a focus round | Advances to the break; not counted |
| Pomodoro: storage blocked or corrupt | Works for the page / reads as fresh |
| Pomodoro: system clock changed while running | Time shown follows the clock against the stored end time; accepted |
| Scratchpad: no row yet | Empty text, version 0; first save creates the row |
| Scratchpad: two members save from the same version | One wins; the other gets 409 and the conflict view |
| Scratchpad: conflict, then Keep mine conflicts again | The conflict view refreshes with the newest text; repeat |
| Scratchpad: text over 10,000 | Not sent; "Too long to save"; if sent anyway, 400 `VALIDATION_FAILED` |
| Scratchpad: cleared to empty | Saved as `""`; the row stays |
| Scratchpad: plan switched with unsaved text | The pending save is sent for the old plan; the new plan's pad loads |
| Scratchpad: unsaved text when the tab closes | Lost if the last save hadn't gone; accepted (no unload save in v1) |
| Scratchpad: member removed while typing | Next save 404s; "This plan isn't reachable."; unsaved text shown read-only |
| Scratchpad: stranger, or guessed plan id | 404 `NOT_FOUND`, identical to the plan's |
| Scratchpad: plan deleted | Reads and saves 404 (the access check); the row is left orphaned, as `notes` rows are today: the gateway consumes no `plan.deleted` event |
| Scratchpad: plan-service unreachable for the access check | The access seam's error, as on the notes routes (503 where wired); the widget offers Retry |
| Today tally: day plans loading or failed | "–" ticked; focus rounds shown |
| Today tally: item ticked on both plans | Counted once |
| Today tally: reset hour later than midnight | Ticks follow the plan date, rounds the local date (R37) |
| Break reminder: Pomodoro hidden | It is paused, so no break runs and nothing holds the clock |
| Break reminder: due in two tabs | Each may toast; Snooze or Dismiss in one clears both |
| Break reminder: back after a long time away | Stale clock restarts (R41) rather than nudging on arrival |
| Break reminder: hidden | Clock and due state cleared; no toast; interval kept |

## API surface

### HTTP (gateway, new resource: plan scratchpad)

Both are typed (Huma) operations on the plan route, behind the owner-or-member access check
(R21), with strict request bodies (ADR-0005). The path parameter is `id`, as on every plan
route (`/api/plans/{id}/…`); it is the plan id.

**`ScratchpadResp`**

| Field | Type | Notes |
| --- | --- | --- |
| `text` | string | As stored; `""` when no row |
| `version` | integer (int64, ≥ 0) | 0 when no row; +1 per write |
| `updatedAt` | date-time \| null | Null when no row |

**`ScratchpadReq`** (writable fields only; no plan id, no identity)

| Field | Type | Notes |
| --- | --- | --- |
| `text` | string, required | 0–10,000 code points (R24, a domain rule: no `maxLength` in the schema) |
| `version` | integer (int64), required, minimum 0 | The version the edit started from (R22) |

| Op | Method + Path | Query/Params | Request body | Response | Errors |
| --- | --- | --- | --- | --- | --- |
| getPlanScratchpad | GET `/api/plans/{id}/scratchpad` | path `id` (uuid) | — | 200 `ScratchpadResp` (empty state when no row) | 401 · `UNAUTHENTICATED`; 404 · `NOT_FOUND` (no relation, no plan); 422 · `VALIDATION_FAILED` (bad uuid); 503 · `SERVICE_UNAVAILABLE` |
| putPlanScratchpad | PUT `/api/plans/{id}/scratchpad` | path `id` (uuid) | `ScratchpadReq` | 200 `ScratchpadResp` (new version, or unchanged on a no-op) | 401 · `UNAUTHENTICATED`; 404 · `NOT_FOUND`; 409 · `VERSION_CONFLICT` (stale version); 400 · `VALIDATION_FAILED` (over 10,000 code points, NUL); 422 · `VALIDATION_FAILED` (missing or mistyped field, negative version, unknown member, bad uuid); 503 · `SERVICE_UNAVAILABLE` |

New code in `common/errcode` (additive, ADR-0004): `VERSION_CONFLICT`, 409, attached by the
gateway (R26). No existing endpoint changes shape. No gRPC change.

## Out of Scope

- Where widgets sit, showing and hiding them, the default-off state, the edit mode and the
  stored layout: FS-QMRB1.
- Configurable Pomodoro durations or set length; a sound or chime and its mute; auto-starting
  the next mode; a Pomodoro per plan or synced across devices; counting rounds against a task
  (the rejected P3); a round history beyond today's count.
- Browser notifications, the tab title or favicon changing, or any OS-level alert.
- Live updates of the scratchpad (polling, push), presence ("Kranti is typing"), who last edited
  it, edit history, rich text or markdown, more than one scratchpad per plan, a private pad per
  member, saving on page unload.
- Cleaning up a deleted plan's scratchpad row (no `plan.deleted` consumer in the gateway).
- A done-at time on items, "any item ticked today", or a tally across plans.
- Any change to plan-service, insights-service, or `common/` beyond the one errcode constant; any
  change to an existing endpoint's shape; any new client dependency.
- Any model call or AI reading of widget data.
