# FS-QVWTD: Custom day plan ("My day")

> Status: shipped · SPECIFICATION.md: insights-service `## Day Plan` "Custom day plan picked from the plan's own items"; api-gateway `## Insights` "Custom day plan and pickable-item endpoints"; client `## Suggestions` "Hand-built day plan beside the AI one" → this FS · Builds on: FS-02JBZ (day plan storage, entries, day ticks, revision ladder, date rule, plan access, the Day plan section; amended from outside here, §Amendments to FS-02JBZ) · Related ADRs: docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0014-milestones-are-a-client-reading-of-items.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md, docs/adr/0002-contract-planes-code-first-openapi.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md

## Summary

The Day plan card on a plan's page gets a second plan beside the AI's. **My day** is a day plan the
user builds by hand: a picker lists every open to-do of the plan, grouped by milestone and
filtered as you type, and a click adds one. It is one card of up to 20 entries with the same rows
as the AI plan (done-for-today tick, Don't revise, Also mark done), but no reasons and no time
estimates, and nothing in it is ever written by the AI. The AI gets a name, **FireIntelligence**.
On a day with no plan yet the card offers **Cook up my day** (FireIntelligence's existing Plan my
day) or **Build it myself** (My day with the picker open), and once either plan exists a switch
moves between them. Day ticks are shared: ticking an item in one plan shows it ticked in the
other.

Terms (`custom day plan`, `generated day plan`, `pickable item`, `FireIntelligence`, plus
FS-02JBZ's `day plan`, `entry`, `day tick`, `revision`, `plan date`) are defined in
`services/insights-service/CONTEXT.md`. Client terms (`My day`, `FireIntelligence`, `Cook up my
day` / `Build it myself`, `picker`, `plan switch`) are in `client/CONTEXT.md`.

## Background: what exists when this FS starts

As the code stands on this branch (base `79e428f`):

- **insights-service** (`internal/dayplan`): FS-02JBZ is built. `day_plans` holds one row per
  (plan, user, plan date) (`day_plans_key`, migration 000008), with `draw_id`, `source`
  (`ai` | `rules`, CHECK), `plan_state_hash`, `free_draw_used` and `tick_version` (000012); a
  unique index on `draw_id` (000011). `day_plan_entries` is append-only per draw, keyed
  (draw_id, id) (000009), with `position` CHECK 0–5, `group_position` 0–2, `group_label` 1–40,
  `kind` (`existing_item` | `new_step`), `reason` CHECK non-empty, `minutes` 5–240, `revision`
  1–3. `day_ticks` is per (user, plan, plan date, item) with the entry it was ticked through
  (000009). `revisions` / `revision_switches` hold the ladder (000010). `day_plan_settings` is
  000014, the latest migration. `Repository.Find`, `Save` and `bumpTickVersion` key on
  (plan, user, date); `FindByEntry` joins entries to plans on `draw_id`, and tick / untick go
  through it. `TickEntry` checks the entry's item against plan-service as the caller and moves the
  ladder on learning plans; `UntickEntry` removes the tick on the item and undoes the ladder.
- **proto** (`common/api/proto/insights/insights.proto`): `GetDayPlan`, `PlanMyDay`,
  `TickDayPlanEntry`, `UntickDayPlanEntry`, `SetItemRevisions`, `SetDayPlanSettings`; messages
  `DayPlan`, `DayPlanGroup`, `DayPlanEntry` (`reason` is a plain string), `DayPlanSettings`.
- **gateway** (`internal/insights/typed_day_plan.go`): the six day plan ops, typed Huma, plan ops
  guarded by `authorizer(access)` (plan relation, ADR-0015), entry ops entry-scoped. Domain
  refusals arrive as `ErrorInfo` on `FailedPrecondition` and map to `400 · <code>`
  (`DAY_PLAN_ENTRY_NOT_TICKABLE` is the precedent). `DayPlanEntryResponse.reason` is a required
  string with no minimum length.
- **client**: `client/src/components/DayPlanSection.tsx` (with `DayPlanHours.tsx`) renders the
  section, mounted from `client/src/app/plan/[planId]/layout.tsx`; `client/src/api/insights.ts`
  wraps the generated client. The not-planned card shows "Plan my day", or the hours ask in its
  place when `settings.asked` is false (FS-02JBZ R108).

No unserialized endpoint is touched, so there is no slice ⓪.

## Decisions and why

Every decision was pre-answered by the owner's charter for this run (`custom-day-plan`) and is
marked **(charter default)** with its reason, except D1's name, which the owner later overrode
(marked **(owner decision)**). Where the charter was silent this FS chose, marked
**(spec default)** and listed in §Spec defaults. Nothing was run through challenge-me (not
challenged). The expensive parts: the insights migration that adds `kind` to the `day_plans` key
and loosens two entry CHECKs, and the new contract surface (four operations, two error codes).

**D1. Names.** (owner decision, overrides the charter default) The AI is **FireIntelligence**, one
word; the hand-built plan is **My day**. The UI always shows the AI's name as **FireIntelligence™**:
the ™ marks it as the product's own unregistered trademark, which needs no registration. One shared
client component renders it wherever the name appears, so the spelling and the mark never drift.
The switch reads "FireIntelligence™" | "My day". "Fire Intelligence" (two words, the charter's
default) is a term to avoid. Both terms are minted in `services/insights-service/CONTEXT.md` and
`client/CONTEXT.md`. *Reason:* the AI needed a name to stand beside the user's own plan, and the
owner chose one word with a trademark mark. Server names stay generic (`custom day plan`); no
server, proto, path or code identifier says "fire" or "My day".

**D2. Storage reuses the day plan tables.** (charter default) `day_plans` gains `kind`
(`generated` | `custom`); its key becomes (plan, user, date, kind). A custom plan reuses entries,
day ticks, the revision ladder, Don't revise and Also mark done unchanged. *Reason:* the smallest
change that gets every row feature.

**D3. One card.** (charter default) A custom plan is one group of `existing_item` entries with no
reason and no minutes; its `source` is `custom`. *Reason:* the user asked for a single card.

**D4. Cap 20.** (charter default) At most 20 entries; the 21st add is refused with
`400 · CUSTOM_DAY_PLAN_FULL`. *Reason:* bounded, and roomy for power users.

**D5. Pickable items.** (charter default) FS-02JBZ R8's candidates without the revision clause:
open, non-archived, long-term task items of the plan, top-level or child. Adding anything else is
`400 · DAY_PLAN_ITEM_NOT_PICKABLE`. Adding an item already in the plan is idempotent. *Reason:* the
user picks from to-dos that are still to do; a done item's revision comes back through
FireIntelligence.

**D6. Candidates API.** (charter default) A read that returns every pickable item with its parent
(milestone) id and text, in tree order, with an optional case-insensitive substring filter `q`
on the item's or parent's text. The client fetches once per picker open and filters locally.
*Reason:* a plan's to-dos fit in one response, and local filtering is instant.

**D7. Remove.** (charter default) Removing an entry deletes it from the custom plan and leaves any
day tick on its item alone. *Reason:* the tick is a fact about the user's day (FS-02JBZ D1), not
about the entry.

**D8. Shared ticks.** (charter default) Day ticks stay per (user, plan, item, date): ticking an
item in My day shows it ticked in FireIntelligence's plan, and the other way round. *Reason:* one
"done for today" per item and day, whichever list the user ticked it from.

**D9. Date rule and access.** (charter default) FS-02JBZ R22 (plan date within one day of the
server's UTC date, else `400 · BRIEF_DATE_OUT_OF_RANGE`) applies to every read and write of a
custom plan; a plan the caller cannot access is `404 · NOT_FOUND` (ADR-0015). *Reason:* one date
rule and one access rule across the day plan surface.

**D10. Client.** (charter default) An unplanned day offers **Cook up my day** (FireIntelligence:
the existing Plan my day flow, the hours ask included) and **Build it myself** (opens My day with
the picker). The switch shows when either plan exists, and defaults to the one that exists, else
the last chosen (`localStorage`). The picker is a search box over a scrollable list grouped by
milestone; a click adds; already-added items show as added. *Reason:* the owner's flow, with the AI
one click away and the hand-built one equally near.

**Bounds.** (charter) No plan-service change. No new model call: nothing in this FS generates
(ADR-0019). FireIntelligence's draw, refresh cap, rule gate and rules fallback are unchanged.
`insights.proto` gets additions only. One new insights migration. Typed Huma endpoints only;
`openapi.yaml` and the generated client are regenerated together, never hand-edited.

## Amendments to FS-02JBZ

FS-02JBZ is a work order in its own right and is **not edited** (the charter asked for a new FS,
not a `## Change:` on it). This FS changes it from the outside; where they disagree, this FS wins
for the slices that implement it.

- **A1. The day plan key gains a kind.** FS-02JBZ R1's "at most one day plan per (plan, user,
  date)" becomes at most one **generated** and at most one **custom** plan per key. Everything
  FS-02JBZ says about a day plan (R1–R23, R36–R40, the hash, the counter, the gate, the free draw)
  is about the generated one, and only the generated one: `getDayPlan` and `planMyDay` never read
  or write a custom plan (R6).
- **A2. An entry's reason may be empty.** FS-02JBZ R3 gives every entry a one-line reason; a custom
  plan's entries have none, and carry `reason` as the empty string on the wire (R18, S1).
- **A3. Day ticks reach an item from two plans.** FS-02JBZ R24's key is unchanged; a tick through a
  custom entry is the same tick (D8, R13).
- **A4. The not-planned card has two actions.** FS-02JBZ R65's "Plan my day" button reads **Cook up
  my day** and sits beside **Build it myself**; the hours ask (R108) shows after Cook up my day is
  pressed instead of in place of the button (R27, S4). "Plan again" and the rest of R62–R84 stand.
- **A5. FireIntelligence.** The UI names the AI FireIntelligence, shown as FireIntelligence™
  through one shared component (D1, R23). The card keeps its "Day
  plan" title and its "i" tooltip.

## Requirements

### Storage (insights-service)

- **R1.** A new migration (000015) adds `day_plans.kind` TEXT NOT NULL, CHECK `generated` |
  `custom`, `generated` for every existing row. `day_plans_key` becomes UNIQUE (plan_id, user_id,
  plan_date, kind). `source`'s CHECK gains `custom`, and a row is `custom` in `kind` iff it is
  `custom` in `source`. (D2, D3)
- **R2.** In `day_plan_entries`, `position`'s CHECK widens to 0–19 and `reason` becomes nullable,
  CHECK NULL or non-blank. The generated plan's own bounds (6 entries, 3 groups, a non-empty
  reason) stay enforced where they are enforced today, in validation and the rules draw; nothing
  in the generated path writes a NULL reason or a position above 5. (D3, D4)
- **R3.** A **custom day plan** is one `day_plans` row with `kind = custom` and `source = custom`,
  created by the key's first successful add (R9). It has one `draw_id`, minted at creation and kept
  for the plan's life, so that `FindByEntry`'s join finds its entries for tick and untick.
  `generated_at` is the creation time; `plan_state_hash` is empty and never read; `free_draw_used`
  stays false. (D2)
- **R4.** A custom plan's entries are rows under its one draw, all `existing_item`, one group
  (`group_position` 0, a fixed internal label that is never shown), `reason` NULL, `minutes` NULL.
  Unlike a generated draw's they are **mutable in place**: an add inserts a row, a remove deletes
  one. Positions stay dense: an add appends at the next position, a remove closes the gap (later
  entries move up one) in the same transaction. The per-draw unique position must allow that shift
  (for example a deferrable constraint, or a two-step renumber). (D3, D7)
- **R5.** An item appears at most once in a custom plan. (D5)
- **R6.** Every existing read and write of the generated plan (`Find`, `Save`'s insert and its
  conditional update, `GetDayPlan`, `PlanMyDay`, the rule gate, the refresh counter, the rules
  draw) is scoped to `kind = generated`, so the generated plan behaves exactly as before. A custom
  plan never satisfies or changes the gate, never spends or reads the counter, and never appears in
  the generated plan's ticked (pinned) entries or hash input. (Bounds)
- **R7.** `bumpTickVersion` stays across **both** rows of the key: a tick or untick through either
  plan moves both rows' `tick_version`. (spec default S8: ticks are shared, so a tick through My
  day on an item in the generated plan changes what that plan shows, and an in-flight
  FireIntelligence redraw must lose to it exactly as FS-02JBZ R21 requires.)
- **R8.** Down migration: delete custom rows (their entries cascade), restore the old key, the
  `source` CHECK, the `position` CHECK 0–5 and a non-null, non-blank `reason`, then drop `kind`. Day
  ticks made through custom entries are kept (they are keyed by item, D7).

### Add, remove, read (insights-service)

- **R9.** **Add** (`AddCustomDayPlanEntry`, plan, user, date, item) adds the item to the caller's
  custom plan for the date and returns the plan. It creates the plan if none exists. In order:
  the date rule (D9) → plan access through plan-service as the caller (`404 · NOT_FOUND`) → the
  item already in the plan: return the plan unchanged (idempotent, checked before the cap,
  S7) → the item not pickable (R16): `400 · DAY_PLAN_ITEM_NOT_PICKABLE` → the plan at 20 entries:
  `400 · CUSTOM_DAY_PLAN_FULL` → insert at the end.
- **R10.** The new entry's `text` is the item's description at add time; `parentItemId` is the
  item's parent when it has one. On a learning plan, an item with revision N due for the date is
  stamped `revision = N` at add time and keeps it, as a generated entry keeps the stamp it was drawn
  with (FS-02JBZ R10; spec default S5).
- **R11.** Adds of one key are serialized (one transaction holding the key's custom row, or the
  insert that creates it), so two concurrent adds never exceed 20 entries and never add one item
  twice. Two concurrent first adds create one plan.
- **R12.** **Remove** (`RemoveCustomDayPlanEntry`, entry, user) deletes the entry from the caller's
  custom plan. It leaves the day tick on its item, the revision ladder and the revisions switch
  alone (D7, S15). The date rule applies to the entry's plan date; plan access is checked through
  plan-service as the caller. An entry that is not in a custom plan of the caller (unknown, another
  user's, already removed, or an entry of a generated plan) is `404 · NOT_FOUND` (S6). A plan
  emptied by removes stays stored, `planned` with no entries, for the rest of the date (S3).
- **R13.** **Tick and untick** of a custom entry are FS-02JBZ's `tickDayPlanEntry` and
  `untickDayPlanEntry`, unchanged: addressed by entry id, found through `FindByEntry`, refused as
  FS-02JBZ R26 and R30 say, idempotent, never touching the item's `done`, and moving the revision
  ladder on learning plans (R42–R47). A custom entry is always `existing_item`, so it never binds.
  Unticking removes the item's tick for the date whichever plan the tick came from (D8).
- **R14.** **Read** (`GetCustomDayPlan`, plan, user, date) returns the caller's custom plan for the
  date: `planned` with its entries in order, or `not_planned` with no entries when nothing was ever
  added for the date. Each entry's `ticked` is the day tick on its item for the date (D8);
  `revisionsEnabled` is set as FS-02JBZ R49 sets it. The date rule and plan access apply (D9).
- **R15.** None of these operations calls the model, runs a rules draw, records a ledger row,
  touches the refresh counter, reads or writes the day plan setting, or changes the generated
  plan's stored draw (ADR-0019, Bounds). Nothing is carried over from another date.

### Pickable items (insights-service)

- **R16.** A **pickable item** is an item of the plan, read from plan-service as the caller, that is
  a task, long-term, not archived and not done, top-level or child (D5). A done item with a due
  revision is **not** pickable, though FireIntelligence may still place it (FS-02JBZ R8).
- **R17.** **Candidates** (`ListDayPlanCandidates`, plan, user, optional `q`) returns every
  pickable item of the plan, in tree order: each top-level item in plan order, the top-level item
  itself first if it is pickable, then its pickable children in stored order. Each candidate
  carries `itemId`, `text` (the item's description) and, for a child, `parentItemId` and
  `parentText` (the parent's description, whatever the parent's state). With `q` (trimmed, 1–200
  characters), only candidates whose text or parent text contains `q`, case-insensitively, are
  returned; an empty or blank `q` filters nothing. The operation takes no date (spec default S2)
  and checks plan access (`404 · NOT_FOUND`). It is read-only and never generates.

### Gateway and contract

- **R18.** The operations in §API surface are typed Huma handlers. Plan-addressed ops
  (`getCustomDayPlan`, `addCustomDayPlanEntry`, `listDayPlanCandidates`) go through the same
  `authorizer` as `getDayPlan`; `removeCustomDayPlanEntry` is entry-scoped like
  `untickDayPlanEntry`. Request types list writable fields only; identity comes from the JWT and
  travels as gRPC metadata and `user_id` (ADR-0001). The custom plan's entries reuse
  **DayPlanEntry**; on them `reason` is always the empty string and `minutes` is absent (S1). The
  `reason` field's description says so; its shape does not change.
- **R19.** New codes in `common/errcode`: `CUSTOM_DAY_PLAN_FULL` and `DAY_PLAN_ITEM_NOT_PICKABLE`,
  both 400, carried from insights-service as `ErrorInfo` on `FailedPrecondition` like
  `DAY_PLAN_ENTRY_NOT_TICKABLE`. No others.
- **R20.** `insights.InsightsService` gains `GetCustomDayPlan`, `AddCustomDayPlanEntry`,
  `RemoveCustomDayPlanEntry` and `ListDayPlanCandidates`, with messages `CustomDayPlan` and
  `DayPlanCandidate` (§API surface, Plane 2). Additions only. `openapi.yaml`,
  `client/src/api/generated/` and the Go under `common/api/proto` are regenerated together, never
  hand-edited; `make gates` is green with no breaking finding.
- **R21.** No API path, contract type, proto message or server name contains "milestone"
  (ADR-0014), "fire" or "my day".
- **R22.** Every operation also returns `401`, `403`, `503 · SERVICE_UNAVAILABLE` and `500`, as the
  existing day plan operations do.

### Client: the card and the switch

- **R23.** The Day plan card (FS-02JBZ R62) holds two plans: **FireIntelligence**'s (the generated
  plan, AI or basic) and **My day** (the custom plan). Each is its own view inside the card; the
  card keeps its "Day plan" title, its "i" tooltip and its Hide/Show toggle, which hides both.
  Wherever the UI shows the AI's name (at least the plan switch label and the **Cook up my day**
  action), it reads **FireIntelligence™**, with the ™, rendered by one shared component; no view
  types the name out itself (D1).
- **R24.** On mount and when the local date changes, the card reads `getDayPlan`,
  `getCustomDayPlan` and the plan's items together. If any read fails, the card shows FS-02JBZ
  R71's quiet retry for the whole card (spec default S10); a `404` follows FS-02JBZ R70.
- **R25.** **Unplanned day:** neither plan exists (generated `not_planned` and custom
  `not_planned`). The card shows one not-planned card with a short line and two actions, **Cook up
  my day** and **Build it myself**, and no switch.
- **R26.** **The plan switch** ("FireIntelligence™" | "My day") shows in the card's header once
  either plan exists for the date. It defaults to the plan that exists; when both exist, to the last
  choice stored in `localStorage` (one key across plans), else FireIntelligence (S9). Every switch
  stores the choice.
- **R27.** **Cook up my day** is FS-02JBZ's Plan my day and names FireIntelligence™ through the
  shared component (R23): it calls `planMyDay` and shows the planning state in the card. When
  `settings.asked` is false, pressing it first shows the hours ask in the card (FS-02JBZ
  R108–R111 from there: a chip or Skip saves and then plans) with a quiet **Build it myself** still
  offered (S4). With `refreshesRemaining` at 0 it is disabled and no ask shows
  (FS-02JBZ R112); Build it myself stays.
- **R28.** **Build it myself** switches the card to My day with the picker open. Nothing is written
  until the first add; with no entry yet, My day's view offers a quiet **Back** to the unplanned
  card (S16).
- **R29.** **FireIntelligence's view** is FS-02JBZ's section as it is today (groups, Plan again,
  basic plan, Add, dismiss, ticks, Don't revise, Also mark done, the hours cog), except that when
  its plan is `not_planned` and My day exists, its not-planned card offers only Cook up my day. The
  hours cog shows only in this view.
  *Note:* "only in this view" means never in My day's. The hours cog also shows on the unplanned
  card (R25), since it sizes Cook up my day's draw (keeping FS-02JBZ R116); it is hidden only in
  My day.
- **R30.** **My day's view** is one card of its entries in order. Each row is FS-02JBZ's entry row
  without reason, minutes, Add or dismiss: its milestone's name, its text, "Revision N" when
  stamped, the day tick (R75, R79), the "Also mark '<item>' done?" ask (R77), and "Don't revise" on
  learning plans (R80), each behaving exactly as in FireIntelligence's view. Each row also has a
  **Remove** control. An **Add to-dos** action opens the picker. Entries resolve against the loaded
  items as FS-02JBZ R67 says: an archived or deleted item's entry is hidden; a done item's entry
  shows completed and stays tickable. My day shows the same day-progress readout as
  FireIntelligence's view, without minutes.
- **R31.** **Remove** is optimistic: the row goes at once and comes back with a quiet error if the
  call fails, except a `404`, which counts as removed (S6). Removing never unticks (D7).
- **R32.** **Shared ticks on screen.** A tick or untick in one view updates the same item's row in
  the other view without a reload (D8).

### Client: the picker

- **R33.** The picker opens inside My day's card, with a search box focused and a scrollable list.
  Opening it calls `listDayPlanCandidates` once (no `q`); typing filters that list locally on the
  item's text or its parent's text, case-insensitively, with no further request (D6).
- **R34.** The list is grouped by milestone: one group per top-level item, headed by the top-level
  item's text, its own row first when it is pickable, then its pickable steps. A step whose
  milestone is not itself pickable (done) still shows under its milestone's heading
  (`parentText`).
- **R35.** A click on a row calls `addCustomDayPlanEntry`; the row shows a pending state, and the
  returned plan replaces My day's. A row whose item is already in My day shows **Added** and does
  nothing on click. The picker stays open after an add so several can be added in a row; it closes
  with **Done**, Escape, or a click outside (S11).
- **R36.** `400 · CUSTOM_DAY_PLAN_FULL`: the picker says My day is full (20) and stops offering
  adds; at 20 entries on screen it says so before any click. `400 · DAY_PLAN_ITEM_NOT_PICKABLE`:
  the row leaves the list with a quiet note that the to-do can't be added any more. Errors are
  matched on `code`, never `detail` (ADR-0004). Other failures show a quiet retry on the row.
- **R37.** Empty states: no pickable items at all, "Nothing open to pick. Add to-dos to the plan
  first."; nothing matches the search, "No to-dos match". The picker never creates an item.
- **R38.** Rows and controls are reachable and operable by keyboard (Tab, Enter, Escape) and the
  picker follows `client/docs/design-guideline.md` and FS-49CQ2's narrow widths.

## User Stories

1. As a power user, I want to build my own day from my plan's to-dos, so that my day is exactly
   what I chose.
2. As a planner, I want to pick, never type, so that My day only holds real to-dos of the plan.
3. As a planner, I want to search every to-do of the plan as I type, so that I find one in a
   second.
4. As a planner, I want the list grouped by milestone, so that I know where each to-do belongs.
5. As a planner, I want one click to add, so that building a day is fast.
6. As a planner, I want to add several to-dos without reopening the picker, so that I build the
   day in one go.
7. As a planner, I want to see which to-dos are already in My day, so that I don't add one twice.
8. As a planner, I want adding the same to-do twice to do nothing, so that a double click is
   harmless.
9. As a planner, I want to remove an entry, so that I can change my mind.
10. As a planner, I want removing an entry not to undo what I ticked, so that my record of the day
    stays true.
11. As a planner, I want My day to hold up to 20 entries, so that a heavy day fits.
12. As a planner, I want to be told when My day is full, so that the limit doesn't surprise me.
13. As a planner, I want to tick an entry in My day as done for today, so that it works like the
    AI's plan.
14. As a planner, I want "Also mark it done?" after a tick in My day too, so that finishing is one
    click.
15. As a learner, I want ticks in My day to move my revisions, so that my review schedule counts
    every day I work on a topic.
16. As a learner, I want "Don't revise" on My day's entries, so that I can stop a topic coming back
    from either plan.
17. As a learner, I want an entry due for revision to say "Revision N" in My day, so that I know
    why it matters today.
18. As a planner, I want a tick in one plan to show in the other, so that I never tick the same
    thing twice.
19. As a planner, I want to choose between FireIntelligence and building it myself on a fresh day,
    so that I start the way I like.
20. As a planner, I want to switch between my plan and FireIntelligence's, so that I can compare
    them.
21. As a planner, I want the card to remember which plan I last looked at, so that I land on it.
22. As a planner, I want My day never to use up a redraw, so that building by hand is free.
23. As a planner, I want FireIntelligence's plan to stay as it was, so that what I know keeps
    working.
24. As a planner, I want My day to stay put when I reload, so that my day doesn't vanish.
25. As a planner, I want a fresh My day each day, so that yesterday's list doesn't linger.
26. As a planner sharing a plan, I want my My day to be mine, so that a co-member's choices don't
    change it.
27. As a planner, I want an archived or deleted to-do's entry to disappear from My day, so that the
    list stays current.
28. As a planner, I want a done to-do's entry to stay and show completed, so that I see what I
    finished.
29. As a client developer, I want distinct codes for "full" and "not pickable", so that I can
    switch on them.
30. As a client developer, I want a candidates endpoint, so that the picker needs one request.
31. As the owner, I want no model call anywhere in My day, so that it costs nothing to run.

## Acceptance Criteria

### Server

- [ ] Migration 000015 adds `kind` (existing rows `generated`), keys `day_plans` on
      (plan, user, date, kind), lets `source` be `custom` only with `kind = custom`, widens entry
      `position` to 0–19 and lets `reason` be NULL; its down migration restores every old
      constraint after deleting custom rows.
- [ ] `getDayPlan` / `planMyDay` behave exactly as before with a custom plan stored on the same key:
      same plan, same hash, same gate, same counter, same fallback; their existing tests pass
      unchanged.
- [ ] `getCustomDayPlan` returns `not_planned` with no entries for a key with no adds, and makes no
      model call and no rules draw.
- [ ] `addCustomDayPlanEntry` creates the plan on the first add, appends in order, stores text and
      parent, no reason, no minutes, and stamps `revision = N` when revision N is due.
- [ ] Adding an item already in the plan returns `200` with the plan unchanged, even at 20.
- [ ] The 21st distinct add returns `400 · CUSTOM_DAY_PLAN_FULL`; 20 concurrent adds plus one never
      store more than 20, and concurrent adds of one item store it once.
- [ ] Adding a done, archived, note, non-existent or other-plan item returns
      `400 · DAY_PLAN_ITEM_NOT_PICKABLE`; a done item with a revision due is refused too.
- [ ] `removeCustomDayPlanEntry` deletes the entry, closes the gap, returns `204`, and leaves the
      item's day tick and ladder as they were; a second remove, another user's entry, or a
      generated plan's entry returns `404 · NOT_FOUND`.
- [ ] Ticking a custom entry stores the (user, plan, item, date) tick; the generated plan's entry
      for the same item then reads `ticked`, and the other way round; unticking from either
      removes it.
- [ ] A tick through a custom entry moves both rows' `tick_version`, so a FireIntelligence redraw
      in flight loses and serves the stored plan.
- [ ] `listDayPlanCandidates` returns every pickable item in tree order with parent id and text for
      children; `q` filters case-insensitively on item or parent text; blank `q` filters nothing;
      `q` over 200 characters is `422 · VALIDATION_FAILED`.
- [ ] A date outside server UTC ±1 day returns `400 · BRIEF_DATE_OUT_OF_RANGE` on read, add and
      remove; a plan the caller can't access returns `404 · NOT_FOUND` on every op.
- [ ] On a shared plan each member has their own custom plan.
- [ ] None of the four ops writes a ledger row or touches the refresh counter.
- [ ] `common/errcode` gains exactly `CUSTOM_DAY_PLAN_FULL` and `DAY_PLAN_ITEM_NOT_PICKABLE`.
- [ ] `openapi.yaml`, `client/src/api/generated/` and the proto Go are regenerated, never
      hand-edited; `make gates` is green with no breaking finding.

### Client

- [ ] An unplanned day shows one card with Cook up my day and Build it myself and no switch.
- [ ] Cook up my day plans as Plan my day did, asking hours first when never asked; it is
      disabled when no redraws are left.
- [ ] Build it myself opens My day with the picker; nothing is written until the first add; Back
      returns to the unplanned card.
- [ ] The switch shows once either plan exists, defaults to the existing one, else the last choice,
      else FireIntelligence, and remembers each choice.
- [ ] Wherever the AI's name is shown (the plan switch label and the Cook up my day action at
      least), it reads "FireIntelligence™", with the ™, rendered by one shared component; no
      view spells the name itself, and the UI never shows "Fire Intelligence" (two words).
- [ ] My day shows its entries in one card with day tick, Also mark done, Don't revise (learning),
      Revision N and Remove; no reason, no minutes.
- [ ] The picker loads candidates once per open, filters locally as you type, groups by milestone,
      marks added items, adds on click and stays open.
- [ ] Full and not-pickable refusals are handled by `code`; remove is optimistic and a 404 counts
      as removed.
- [ ] A tick in one view shows in the other without a reload.
- [ ] No request from My day or the picker calls `planMyDay`.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Edge States

| Situation | Behavior |
| --- | --- |
| Fresh day, nothing planned | One card: Cook up my day and Build it myself; no switch (R25). |
| Build it myself, then nothing added | Picker open, nothing stored; Back returns to the unplanned card; a reload shows the unplanned card again (R28). |
| First add | Custom plan created, switch appears, defaults to My day (R9, R26). |
| Both plans exist, first visit on this browser | FireIntelligence shown (S9). |
| Every entry removed | Plan stays, `planned` with no entries; switch stays; My day shows its empty state with Add to-dos (R12, S3). |
| Same item added twice (double click, two tabs) | Stored once; both get the plan (R5, R9, R11). |
| Twenty entries | Picker says full; a 21st add is `400 · CUSTOM_DAY_PLAN_FULL` (R36). |
| Item completed in the plan view after it was added | Entry shows completed and stays tickable; it is no longer in the picker (R16, R30). |
| Item archived or deleted after it was added | Entry hidden; a tick is refused `DAY_PLAN_ENTRY_NOT_TICKABLE` (FS-02JBZ R26); remove still works. |
| Item edited after it was added | Entry keeps the text it was added with; the row shows the milestone resolved from loaded items. |
| Candidate turns non-pickable while the picker is open | Add returns `400 · DAY_PLAN_ITEM_NOT_PICKABLE`; the row leaves the list (R36). |
| Item in both plans, ticked in My day | Ticked in FireIntelligence's plan too; pinned on its next redraw (D8, FS-02JBZ R12). |
| Item only in My day, ticked | FireIntelligence's plan is unaffected except that a redraw in flight loses and serves the stored plan (R7, S8). |
| Entry removed after it was ticked | Tick stays; the item still reads ticked in FireIntelligence's plan; the ladder is untouched (D7). |
| Learning plan, revision due on an open item | Pickable; stamped "Revision N" when added (R10). |
| Learning plan, revision due on a done item | Not pickable (D5); FireIntelligence may still place it. |
| Project plan | No revision stamp, no Don't revise (FS-02JBZ R41, R49). |
| FireIntelligence redraw | My day untouched (R6). |
| Redraws used up | Cook up my day disabled; Build it myself still works (R27). |
| Local midnight passes with the card open | Next read sends the new date: both plans `not_planned`, the unplanned card (R24). |
| Client clock off by more than a day | `400 · BRIEF_DATE_OUT_OF_RANGE`; quiet retry (D9). |
| Shared plan | Each member has their own My day; "Also mark done?" sets the shared item's `done` for everyone, as in FS-02JBZ. |
| Plan not accessible | `404`; no card (FS-02JBZ R70). |
| A plan with hundreds of to-dos | One candidates response; filtering is local. |
| Insights-service down | `503`; quiet retry (R24). |
| Home | Unchanged: the roll-up reads only the generated plan (Out of Scope). |

## API surface

All operations are JWT-protected, routed to insights-service over gRPC, with identity from the
token, never the body. Shape failures (malformed uuid or date, unknown member, `q` too long) are
`422 · VALIDATION_FAILED` at the boundary; domain refusals come from insights-service (ADR-0005).
Every operation also returns `401 · UNAUTHENTICATED`, `403 · FORBIDDEN`,
`503 · SERVICE_UNAVAILABLE` and `500 · INTERNAL_ERROR` (R22); the Errors column lists only what is
specific.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| getCustomDayPlan | `GET /api/insights/day-plan/custom` | `planId` uuid, required · `date` `YYYY-MM-DD`, required | — | `200` **CustomDayPlan** | `400 · BRIEF_DATE_OUT_OF_RANGE` · `404 · NOT_FOUND` (plan) |
| addCustomDayPlanEntry | `POST /api/insights/day-plan/custom/entries` | — | `planId` uuid, required · `date` `YYYY-MM-DD`, required · `itemId` uuid, required | `200` **CustomDayPlan** (unchanged if the item was already in it) | `400 · CUSTOM_DAY_PLAN_FULL` · `400 · DAY_PLAN_ITEM_NOT_PICKABLE` · `400 · BRIEF_DATE_OUT_OF_RANGE` · `404 · NOT_FOUND` (plan) |
| removeCustomDayPlanEntry | `DELETE /api/insights/day-plan/custom/entries/{id}` | `id` uuid (path) | — | `204` | `400 · BRIEF_DATE_OUT_OF_RANGE` · `404 · NOT_FOUND` (entry not in a custom plan of the caller, or plan) |
| listDayPlanCandidates | `GET /api/insights/day-plan/candidates` | `planId` uuid, required · `q` string 0–200, optional | — | `200` **DayPlanCandidates** | `404 · NOT_FOUND` (plan) |
| tickDayPlanEntry · untickDayPlanEntry | unchanged | unchanged | unchanged | unchanged; on a custom entry, `reason` is `""` | unchanged |
| getDayPlan · planMyDay | unchanged | unchanged | unchanged | unchanged: the generated plan only | unchanged |

**CustomDayPlan**

| Field | Type | Notes |
|---|---|---|
| `planId` | uuid | |
| `date` | `YYYY-MM-DD` | the key's date, as sent |
| `status` | enum `planned` \| `not_planned` | `planned` from the first add for the date on, even when emptied |
| `entries` | **DayPlanEntry**[] 0–20 | never null; in order; empty when `not_planned` |

**DayPlanEntry** (FS-02JBZ, unchanged shape) on a custom entry: `kind` is `existing_item`;
`itemId` set; `parentItemId` the item's parent when it has one; `text` the item's description at
add time; `reason` `""`; `minutes` absent; `revision` 1–3 when stamped at add; `ticked`;
`revisionsEnabled` on learning plans.

**DayPlanCandidates**: `candidates` **DayPlanCandidate**[] (never null), in tree order.

**DayPlanCandidate**

| Field | Type | Notes |
|---|---|---|
| `itemId` | uuid | a pickable item (R16) |
| `text` | string | the item's description |
| `parentItemId` | uuid, optional | present iff the item is a child |
| `parentText` | string, optional | the parent's description; present iff `parentItemId` is |

**New error codes** (`common/errcode`, R19): `CUSTOM_DAY_PLAN_FULL` (400),
`DAY_PLAN_ITEM_NOT_PICKABLE` (400).

**Plane 2 (gRPC).** `insights.InsightsService` gains:

- `GetCustomDayPlan(GetCustomDayPlanRequest{plan_id, user_id, date}) returns
  (GetCustomDayPlanResponse{CustomDayPlan plan})`
- `AddCustomDayPlanEntry(AddCustomDayPlanEntryRequest{plan_id, user_id, date, item_id}) returns
  (AddCustomDayPlanEntryResponse{CustomDayPlan plan})`
- `RemoveCustomDayPlanEntry(RemoveCustomDayPlanEntryRequest{entry_id, user_id}) returns
  (RemoveCustomDayPlanEntryResponse{})`
- `ListDayPlanCandidates(ListDayPlanCandidatesRequest{plan_id, user_id, optional string q})
  returns (ListDayPlanCandidatesResponse{repeated DayPlanCandidate candidates})`

with `CustomDayPlan{plan_id, date, status, repeated DayPlanEntry entries}` and
`DayPlanCandidate{item_id, text, optional parent_item_id, optional parent_text}`. Existing
messages are unchanged. No plan-service change.

## Out of Scope

- **Adding entries into FireIntelligence's plan**: My day is the tweak surface in v1 (charter Out).
- **A home roll-up of custom plans**: home reads only the generated plan (charter Out).
- **Writing new to-dos from the picker** (charter Out). New to-dos are made in the plan as today.
- **Reordering My day's entries**: order is add order (S14).
- **Copying FireIntelligence's plan into My day**, or My day into a prompt.
- **Carrying My day over to the next day.**
- **Ranking, suggesting or sorting candidates** beyond tree order.
- **Purging custom plans on item, plan or user deletion**: same gap as FS-02JBZ / FS-DF4ZB O3.

## Spec defaults

Where the charter was silent, this FS chose. Each is cheap to change before the slice that
implements it.

| # | Question | Default | Reason |
| --- | --- | --- | --- |
| S1 | Response shape of a custom plan | Its own **CustomDayPlan** with a flat entry list reusing **DayPlanEntry**; `reason` is `""` on custom entries | DayPlan's `source` enum, `groups`, `refreshesRemaining` and `settings` mean nothing for a hand-built plan; widening `source` or making `reason` optional would be response changes the breaking gate flags; one card needs no groups |
| S2 | Does the candidates op take a date? | No | Pickability doesn't depend on the date and the op reads no day plan, so D9's window has nothing to apply to; the client already holds My day to mark "added" |
| S3 | Does an emptied My day still exist? | Yes, `planned` with no entries, for the rest of the date | The user built it; the switch shouldn't vanish under them |
| S4 | Where does the hours ask go now? | After Cook up my day is pressed, in the card, with Build it myself still offered | D10 puts two actions on the card; the ask belongs to FireIntelligence's flow only |
| S5 | When is "Revision N" stamped on a custom entry? | At add, stored, like a generated entry at draw | Parity with FS-02JBZ R10; no extra read on every GET |
| S6 | Removing an entry that is gone | `404 · NOT_FOUND`; the client treats 404 as removed | No tombstones; matches how tick answers an unknown entry |
| S7 | Idempotent add on a full plan | Checked before the cap: `200` unchanged | Adding what is already there never fails |
| S8 | Does a My day tick move the generated row's `tick_version`? | Yes, both rows move | Ticks are shared (D8); FS-02JBZ R21's "a tick makes an in-flight redraw lose" must hold whichever plan ticked |
| S9 | Default view when both exist and nothing is stored | FireIntelligence; one `localStorage` key across plans | The existing view stays the default; one preference is simpler than one per plan |
| S10 | One plan's read fails | Quiet retry for the whole card | The views share ticks and items; half a card would mislead |
| S11 | Picker open/close | Stays open after adds; closes on Done, Escape or click outside | Power users add several at once |
| S12 | `q` limits | Trimmed, up to 200 characters, blank = no filter | Bounded input; local filtering is the main path |
| S13 | Custom group label in storage | A fixed internal constant, never on the wire | The CHECK needs a label; the UI name stays a client term |
| S14 | Entry order | Add order; no reorder in v1 | Smallest useful behaviour |
| S15 | Does remove touch the ladder? | No | The ladder follows ticks, and remove leaves the tick (D7) |
| S16 | Build it myself with nothing added | Client-only state with a Back; nothing stored | ADR-0019's spirit for reads: opening never writes |

## Open items for the owner

Not decided on the owner's behalf. None blocks the slices.

- **O1. FS-02JBZ is amended from outside** (§Amendments), as the charter asked for a new FS rather
  than a `## Change:` on it. FS-02JBZ is still a work-order, so a later reader of it alone will not
  see A1–A5.
- **O2. D9 and the candidates op** (S2): read as "every read or write of a custom plan", so the
  candidates read takes no date. Flip to a required `date` if D9 meant every new op.
- **O3. No ADR.** Nothing here sets a new constraint: ADR-0019 holds (no generation), and storage
  reuse is a local design choice recorded in D2.

## Change: My day keeps its own state
Status: shipped
Date: 2026-12-10

A My day row reads its to-do live: its text is the item's current description and it shows
completed when the item is `done` (R30, by way of FS-02JBZ R67). The owner reported the result:
a to-do re-checked in the todo list showed crossed out in My day, though it was neither ticked in
My day nor in the open list. The owner's fix: **a My day entry is an isolated snapshot of a plan
to-do.** It refers back to the to-do only for its existence; its state is its own. The row shows
the text stored when it was added (R10 already stores it) and is marked only by My day's own day
tick. Because an entry no longer cares whether its to-do is done, the picker widens to done to-dos
too.

Decisions C1–C4 are the owner's, settled in the thread that raised the bug (not challenged).
Where they were silent this section chose, marked **(spec default)** with its reason, each cheap
to change before the slice that builds it.

**What this supersedes.** D5's "open" and its reason, R16, R30's done and live-text clauses, R34's
"(done)" example, R37's first empty string, the Summary's "every open to-do", User Story 28, the
server acceptance line "Adding a done, archived, note, non-existent or other-plan item… a done item
with a revision due is refused too", and the Edge States rows "Item completed in the plan view
after it was added" and "Learning plan, revision due on a done item". R17 is unchanged in text; it
lists every pickable item, so through R39 it now lists done ones. Everything else stands: R1–R15
(storage, add, remove, tick, read; R10's text-at-add-time is now what the row shows), R18–R29,
R31–R33, R35, R36 and R38, D1–D4 and D6–D10, the Amendments to FS-02JBZ, and S1–S16. FireIntelligence's
rows are untouched: they still resolve live, done and text, as FS-02JBZ R67 says.

### Requirements

#### Pickable items (insights-service)

- **R39.** *(supersedes R16 and D5's "open")* A **pickable item** is an item of the plan, read from
  plan-service as the caller, that is a task, long-term and not archived, top-level or child,
  **done or not**. Notes, daily-scope items, archived items, deleted (unknown) items and items of
  another plan are not pickable, and adding one stays `400 · DAY_PLAN_ITEM_NOT_PICKABLE` (R9, R19).
  *(C3. Reason: an entry is a snapshot with its own tick, so the to-do's `done` has nothing to say
  about whether it can be planned for today.)*
- **R40.** Adding a done item gives an entry like any other: unticked, with the item's description
  at add time as its text (R10). On a learning plan, a done item with revision N due for the date
  is stamped `revision = N` at add, as R10 stamps an open one. Nothing about the item's `done` is
  stored on the entry. *(C3; the stamp is R10 applied to the wider set.)*
- **R41.** *(supersedes R34's "(done)" example)* The candidates list (R17) and the picker (R33, R34)
  keep tree order and grouping: each milestone's own row first when it is pickable, then its
  pickable steps. A done milestone is now pickable, so its row shows first like an open one's. A
  step whose milestone is not pickable still shows under the milestone's heading (`parentText`).
  Done candidates carry no extra field and the picker gives them no extra marking in this change.
  *(C3.)*

#### My day's rows (client)

- **R42.** *(supersedes R30's text, by way of FS-02JBZ R67)* A My day row shows the entry's stored
  `text`, the item's description when it was added, never the item's current description. The
  row's accessible names and the "Also mark '<item>' done?" ask name it by that text too.
  *(C1.)*
- **R43.** *(supersedes R30's "a done item's entry shows completed")* A My day row's only state is
  its day tick. The item's `done` never strikes through, greys, ticks or otherwise marks a My day
  row, whether it was done when added, completed later in the plan view, completed through "Also
  mark done", reopened, or completed by a co-member of a shared plan. Every My day row stays
  tickable while its item exists (FS-02JBZ R26). *(C1.)*
- **R44.** *(restates R30's existence clause, unchanged)* The entry still refers back to its item
  for existence: an entry whose item is archived or deleted is hidden. Its milestone name is read
  from the loaded items, as before. *(C2 for existence; spec default for the milestone name.
  Reason: the entry stores only `parentItemId`, not the parent's text, and the milestone name says
  where the to-do lives, not what state it is in.)*
- **R45.** *(unchanged behaviour, C4)* The "Also mark '<item>' done?" ask (FS-02JBZ R77) appears
  after a My day tick only when the item, read live, is not done. This is the one place a My day
  row consults the item's `done`, and only to decide whether to offer the ask; it never changes how
  the row looks. Yes sets the item's `done` as before, and the row stays as it is.
- **R46.** *(unchanged behaviour, C4)* Day ticks stay per (user, plan, item, date) and shared with
  FireIntelligence (D8, R13, R32). FireIntelligence's rows still read the item's `done` and text
  live (FS-02JBZ R67): only My day is a snapshot. The same item in both plans can therefore look
  different: struck in FireIntelligence's view when done, unstruck in My day's.
- **R47.** My day's day-progress readout counts ticked entries only, as it does today; an entry
  whose item is done but which is not ticked counts as not done today.
- **R48.** *(supersedes R37's first string; spec default)* With no pickable items at all the picker
  reads "Nothing to pick. Add to-dos to the plan first." "No to-dos match" is unchanged. *Reason:
  "open" no longer describes the list.*

### Acceptance Criteria

#### Server

- [ ] `addCustomDayPlanEntry` with a done, non-archived, long-term task of the plan, top-level or
      child, returns `200` with a new unticked entry whose `text` is the item's description.
- [ ] On a learning plan, adding a done item with revision N due stamps `revision = N`.
- [ ] Adding an archived item, a note, a daily-scope item, an unknown or deleted id, or another
      plan's item still returns `400 · DAY_PLAN_ITEM_NOT_PICKABLE`.
- [ ] `listDayPlanCandidates` returns done items alongside open ones, in the same tree order:
      a done milestone's own row first, then its steps, done or not; `q` filters them like any
      other candidate.
- [ ] No request or response shape changes; `insights.proto`'s comments, the Huma `doc` and
      descriptions on `addCustomDayPlanEntry` and `listDayPlanCandidates`, `openapi.yaml` and
      `client/src/api/generated/` say "done or not" and drop "done" from the not-pickable list,
      regenerated together, never hand-edited; `make gates` is green with no breaking finding.

#### Client

- [ ] A My day entry whose item's description was edited after the add shows the text it was added
      with.
- [ ] A My day entry whose item is done (done before the add, completed later, or re-checked in the
      todo list) is not struck through, not greyed, not ticked, and stays tickable.
- [ ] Regression for the reported bug: complete an item in the plan view, reopen it, complete it
      again; its My day row is unchanged throughout and shows unticked unless it was day-ticked.
- [ ] The same item done in the plan and present in both plans shows struck in FireIntelligence's
      view and unstruck in My day's.
- [ ] Ticking a My day row whose item is open shows "Also mark '<text>' done?" with the entry's
      stored text; ticking one whose item is done shows no ask.
- [ ] An entry whose item is archived or deleted is hidden, as before.
- [ ] The picker lists done to-dos in tree order with no extra marking; clicking one adds it
      unticked, and it then shows **Added**.
- [ ] A day tick in either view still shows in the other without a reload.
- [ ] The empty picker reads "Nothing to pick. Add to-dos to the plan first."
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`; `make test` in insights-service).

### Edge States

| Situation | Behavior |
| --- | --- |
| Item completed in the plan view after it was added | My day row unchanged: not struck, ticked only if day-ticked, still tickable (R43). FireIntelligence's row for the same item shows completed (R46). |
| Item completed, reopened, completed again (the reported bug) | My day row never changes (R43). |
| Item already done when picked | Listed in the picker; added as an unticked entry (R39, R40). |
| Done item ticked in My day | Tick stored and shared (R46); no "Also mark done" ask (R45). |
| Open item ticked, then Yes on "Also mark done" | Item's `done` set; My day row stays ticked and unstruck (R43, R45). |
| Item's description edited after the add | Row keeps the added text (R42); the picker shows the current text; the milestone name is the current one (R44). |
| Milestone renamed after the add | Row's milestone name follows the rename; the row's own text does not (R42, R44). |
| Item archived or deleted after the add | Entry hidden; a tick is refused `DAY_PLAN_ENTRY_NOT_TICKABLE`; remove still works (R44, FS-02JBZ R26). |
| Item unarchived | Entry shows again with its stored text and its own tick (R44). |
| Done milestone with open steps | Milestone row first, then its steps, all pickable (R41). |
| Learning plan, revision due on a done item | Pickable; stamped "Revision N" when added (R40). |
| Shared plan, co-member completes the item | Each member's My day row unchanged (R43). |
| Picker open while the item is completed elsewhere | Still addable: `done` no longer bars it (R39). |
| Picker open while the item is archived elsewhere | Add returns `400 · DAY_PLAN_ITEM_NOT_PICKABLE`; the row leaves the list (R36). |
| Day progress with a done, unticked entry | Counted as not done today (R47). |
| Plan with only done to-dos | Picker lists them; no empty state (R39, R48). |

### API surface

No operation, path, field or error code changes; the contract changes in descriptions only.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| addCustomDayPlanEntry | unchanged | unchanged | unchanged | unchanged; a done item is now accepted (R39) | `400 · DAY_PLAN_ITEM_NOT_PICKABLE` no longer covers done items |
| listDayPlanCandidates | unchanged | unchanged | unchanged | unchanged shape; **DayPlanCandidate**'s `itemId` description reads "done or not" | unchanged |
| getCustomDayPlan · removeCustomDayPlanEntry · tickDayPlanEntry · untickDayPlanEntry | unchanged | unchanged | unchanged | unchanged | unchanged |

### Out of Scope

- **Marking done to-dos in the picker** (a tick, a fade or a "done" label): owner decision, not in
  this change (C3).
- **Storing the milestone's name on the entry.** The milestone name stays live (R44).
- **Snapshotting FireIntelligence's rows.** They stay live (C4, FS-02JBZ R67).
- **Editing an entry's text in My day**, or refreshing it from the item.
- **Any storage or migration change.** The entry's text is already stored (R10).
- **A per-plan tick for My day.** Day ticks stay shared (D8).

## Change: My day ordered by FireIntelligence → FS-BQ6GA
Status: shipped
Date: 2026-12-10

Order my day rewrites a custom plan's positions into FireIntelligence's order and fills its unused
`reason` with a one-line why, so My day's order is no longer always the order the items were added.
Carried by FS-BQ6GA (§Amendments to FS-QVWTD there).

## Change: No ™ on FireIntelligence
Status: shipped
Date: 2026-12-13

The owner dropped the ™ mark: the UI shows the AI's name as plain **FireIntelligence**, still one
word and still rendered by the one shared component. **What this supersedes.** The ™ clauses of
D1, A5, R23, R26, R27 and the matching acceptance line; FS-BQ6GA's and FS-XCTMG's quoted copy
("Ordered by FireIntelligence™", the MY DAY mock's raised ™) reads without the mark too.

## Change: Nothing to plan from
Status: shipped
Date: 2026-12-14

On a plan with no items, the card still offered Cook up my day and Build it myself. Neither could
do anything: Plan my day finds no candidate, makes no model call, spends no refresh and stores an
empty planned plan (FS-02JBZ's `hasCandidates`), so the press led to "Start a milestone in your
plan…" under a plan switch and a Plan again bar; Build it myself opened an empty picker. The card
now says what it needs instead. Client only.

**What this supersedes.** R25 and the Edge States row "Fresh day, nothing planned" hold only while
the plan has a task. FS-02JBZ's "Start a milestone in your plan…" line no longer shows on a plan
with no task (it still reads "Nothing to plan for today." when there are tasks and nothing was
drawn). Everything else stands.

### Requirements

- **R49.** **Nothing to plan from:** the plan has no task item, open or done (archived items,
  notes and drawings don't count), and My day has no entry on screen. The card's body is one quiet
  line, "FireIntelligence plans your day from your milestones and their steps. Add one and it can
  start.", with the name through the shared component (R23). There is no Cook up my day, no Build
  it myself, no hours ask and no picker. This holds whatever the stored plans say, so a stored
  empty FireIntelligence plan shows the same line, with no plan switch and no Plan again. The cog
  and Hide stay.
- **R50.** A plan whose tasks are all done is not R49: Cook up my day stays, because a learning
  plan's finished topics can have revisions due, which only the server sees. **(spec default)**
- **R51.** The line gives way as soon as a task exists: adding the first milestone from the Items
  card shows R25's card without a reload. The Items card announces a new task through the page's
  "plan items changed" signal, and the Day plan card reads the items again on it.

### Acceptance Criteria

- [x] A plan with no task shows R49's line, and no Cook up my day, Build it myself or hours ask.
- [x] A plan with only notes or archived tasks shows the same line.
- [x] A stored empty planned plan on such a plan shows the line, with no Plan again and no plan
  switch.
- [x] A plan whose tasks are all done still offers Cook up my day.
- [x] Adding the first milestone from the Items card brings back Cook up my day at once.

### Out of Scope

- Any insights-service change: Plan my day still stores an empty plan if called on such a plan.
- Reading a deleted task's leftover My day entries; they are hidden as before (§Change: My day
  keeps its own state).

## Change: Day entries follow their to-do → FS-9UZD3
Status: work-order
Date: 2026-12-20

A My day row shows its to-do's current title again (R42's text clause is superseded; its own tick
and R43 stand), and an archived or deleted to-do's entries are removed after a confirmation
instead of only hidden, so an unarchive no longer brings them back. Carried by FS-9UZD3.
