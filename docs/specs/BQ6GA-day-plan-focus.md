# FS-BQ6GA: Focus mode for the day plan

> Status: shipped · SPECIFICATION.md: insights-service `## Day Plan` "Ordering a day plan with FireIntelligence", "Skip for now on day plan entries", "Account-level focus style"; api-gateway `## Insights` "Day plan ordering, skip and focus style endpoints"; client `## Suggestions` "Focus mode on the day plan", "Order my day with FireIntelligence", "Focus style chosen in the day plan settings" → this FS · Builds on: FS-02JBZ (the draw, its prompt and validation, entries, day ticks, the global spend cap and the usage ledger, the date rule; amended from outside, §Amendments to FS-02JBZ, stub `## Change: Draw in flow order` there), FS-QVWTD (My day, its positions and its unused `reason`; amended from outside, §Amendments to FS-QVWTD, stub `## Change: My day ordered by FireIntelligence` there), FS-KK5FT (carry and keep copies, the cogs, the save queue, `HourDropdown`; §Amendments to FS-KK5FT) · Related ADRs: docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0009-consolidate-to-gateway-plan-insights.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md, docs/adr/0002-contract-planes-code-first-openapi.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0007-user-edits-win.md, docs/adr/0020-account-preferences-live-in-the-owning-service.md

## Summary

The Day plan card gets a **Focus mode**: instead of the whole list, it shows one to-do at a time,
in an order FireIntelligence™ worked out, with a one-line why. Three actions move the day along:
**Done for today** (the day tick), **Done for good** (the day tick and the item's own done), and
**Skip for now**, which sends the to-do to the end of the queue so nobody is forced. On
FireIntelligence's plan the order comes from the draw itself, whose prompt now asks for flow order
(groceries before cooking, theory before practice) and a reason that says why each entry sits where
it does. On My day the user presses **Order my day**: one cheap structured model call over today's
entries, stored, so a reload or another device shows the same queue. The user chooses how Focus is
presented, a **Focus style** stored on their account: Spotlight, Up next, Path (the default) or
Deck. Which mode the card shows, List or Focus, is remembered on the device, Focus first.

The owner's words, condensed: both plans' order must be boosted by FireIntelligence, someone
thinking about what flows better, step by step, cheap to the LLM; if nothing stands out a random
order is fine; add a skip for now that goes to the end, otherwise you're forced; let the user
choose the presentation in the config settings, stored on the account; the tab switch can be local,
default cards (Focus) because that is the recommended way of showing.

Terms (`focus mode`, `focus queue`, `focus style`, `order my day`, `skip for now`, plus FS-02JBZ's
`day plan`, `plan date`, `entry`, `day tick`, `revision ladder`, `token budget`, `rules plan`,
FS-QVWTD's `generated day plan`, `custom day plan`, FS-KK5FT's `carry forward`, `keep`) are defined in
`services/insights-service/CONTEXT.md`. Client terms (`Focus mode`, `Focus style`, `Order my day`,
`Skip for now`, `My day`, `FireIntelligence`) are in `client/CONTEXT.md`.

## Background: what exists when this FS starts

As the code stands on this branch (base `630699e`):

- **insights-service** (`internal/dayplan`): `day_plans` holds at most one generated and one custom
  row per (plan, user, plan date, kind). `day_plan_entries` rows hang off a draw (`draw_id`), with
  `position` 0–19 across the whole plan, `group_position`, `group_label`, `text`, a nullable
  `reason` (non-blank when set; a custom entry's is always NULL, FS-QVWTD R2) and `minutes`. A
  custom plan's positions are dense and in add order (`AddCustomEntry` appends at `count`,
  `removeAndClose` shifts later ones up under the custom row's `FOR UPDATE` lock; the position
  unique constraint is `DEFERRABLE INITIALLY IMMEDIATE`). The latest migration is 000017.
- `Service.PlanMyDay` builds the prompt (`prompt.go`, `systemRules` + `buildPrompt`), makes one
  strict structured call through the `Generator` (`ai.StructuredGenerator`, config
  `ai.DayPlanConfig()`: `gpt-5-mini`, 1600 output tokens, minimal reasoning), parses
  (`parseGenerated`, `schema.go`) and validates (`validate.go`) it, and falls back to a rules plan
  (`drawByRules`) on any failed generation, `ai.ErrBudgetExhausted` included. Every call is checked
  against the global token budget and recorded in the `generations` ledger under an `ai.Kind`
  (`internal/ai/meter.go`); the ledger's kinds are a CHECK on `generations.kind` (last widened by
  000013). The system rules today say "Put overdue items and nearer due dates first, both in the
  order of groups and within a group" and "reason is one short line, under 20 words, saying why
  this entry matters today"; the schema's reason description is "one short line: why today".
- The redraw cap is `refresh_counters` (`guided.RefreshCounter`: `Spend` / `Return` /
  `Remaining`, one conditional upsert), keyed (plan, user, date), shared with the brief.
- `Repository.FindByEntry` finds an entry's plan, generated or custom, through the user's current
  draws; `Tick` / `Untick` work on either kind. Ticks are per item and date, shared by both plans
  (FS-QVWTD D8).
- `CarryForward` (`carry_repository.go`) copies entries with fresh ids and their `position`,
  `group_*`, `text`, `reason`, `minutes` and `revision` columns, nothing else.
- Settings: `day_plan_settings` (hours) and `day_plan_resets` (reset, keep) are both keyed
  (plan, user). `Service.present` fills `DayPlan.Settings` from both on every generated read and
  draw. **No account-level (per user, every plan) setting exists anywhere in the platform.**
- The gRPC handler (`internal/insights/handler.go`) maps domain errors to `common/errcode` codes
  with `commongrpc.WithCode`; the gateway needs no mapping of its own.
- **gateway** (`internal/insights/typed_day_plan.go`, `typed_custom_day_plan.go`): typed Huma
  operations under `/api/insights/day-plan…`; plan-addressed ops go through `authorize(planId)`
  (ADR-0015), entry-scoped ops (tick, untick, remove) rely on insights-service's 404.
  `DayPlanEntryResponse.reason`'s doc says it is always empty on a custom plan's entries;
  `CustomDayPlanResponse.entries`' doc says "in the order they were added".
- **client**: `DayPlanSection.tsx` shows the header (title, `DayPlanInfo`, `PlanSwitch`
  FireIntelligence™ | My day, `SettingsCog`, Hide/Show), then FireIntelligence's grouped cards
  (`EntryRow`s, `DayProgress`, `PlanBar`) or `MyDay`. `useDayPlans.ts` owns the reads, the draw,
  `tick` / `untick` (optimistic, shared per item), `addStep` (creates a new step's item),
  `markDone` (the item's own done via `updateChecklistItem`), `dismiss` (FireIntelligence rows,
  client-only), `remove` (My day), and the cog saves (`useSaveQueue`, `saveSetting`).
  `usePlanSwitch.ts` keeps the plan switch in `localStorage` (`dayPlanView`). The cogs open
  `SettingsView` holding `HoursSettings` (FireIntelligence only) and `DailyResetSettings`, whose
  hour picker is `HourDropdown` (a listbox tied to `RESET_HOURS`).
- No unserialized endpoint is touched, so there is no slice ⓪.

## Decisions and why

The owner's decisions (U1–U6) and the charter's defaults (C1–C10) were settled in the scoping
thread and are folded into the requirements below; nothing was run through challenge-me (not
challenged). Where the thread was silent this FS chose, marked **(spec default)** and listed in
§Spec defaults, each cheap to change before the slice that builds it. The expensive parts: a new
model call (ADR-0019), a prompt change on FS-02JBZ's draw, a new insights migration, and the
contract change (three new operations, one new error code, four new fields).

**User decisions**

- **U1.** FireIntelligence orders both day plans. A near-random order when nothing stands out is
  fine.
- **U2.** Skip for now sends the to-do to the end of the queue.
- **U3.** Done for today is the existing day tick; Done for good is the existing mark-done.
- **U4.** The user picks the presentation in the cog: Spotlight, Up next, Path, Deck. One shared
  queue and order logic, four views.
- **U5.** The style is stored on the account (server), one per user for every plan. Default Path.
- **U6.** The List / Focus switch is on-device (`localStorage`); default Focus.

**Charter defaults** (each with its reason)

- **C1. Order my day is one cheap structured call.** An explicit button, the day plan's model
  ceiling and strict single-call pattern, over today's My day entries (text and parent milestone),
  returning every entry exactly once, in order, each with a one-line why; anything else is invalid
  and falls back (C4). *Reason:* the cheapest call that does the job.
- **C2. FireIntelligence's plan needs no extra call.** The draw prompt asks for flow order
  (prerequisites first) and a reason that says why each entry sits where it does. *Reason:* the
  draw already orders and reasons.
- **C3. The order is stored server-side.** My day's dense positions are rewritten and its unused
  `reason` filled, in one transaction. An entry added after ordering appends at the end with no
  why; ordering again re-orders all. *Reason:* reload and another device show the same queue.
- **C4. Bounds.** A usage-ledger row and the global spend cap; at most 5 orders per (user, plan,
  date), the 6th a 429 with `DAY_PLAN_ORDER_LIMIT`; budget exhausted or invalid output falls back
  to keeping the current order with no whys, and the card says so. *Reason:* ADR-0019.
- **C5. Skip is stored on the entry, both kinds.** The queue is the unticked entries, not-skipped
  first by position, then skipped by skip time; a tick takes an entry out, an untick puts it back
  in its place with its skip kept; carry and keep copies start unskipped. *Reason:* the same queue
  on every device.
- **C6. The focus style is an account-level preference in insights-service.** Values
  `spotlight | up_next | path | deck`, default `path`, returned with the day plan settings, saved
  through a new PUT, picked in both cogs with the shipped dropdown pattern and the same save queue.
  *Reason:* U5, and insights-service owns the day plan.
- **C7. The List / Focus switch** is `localStorage` per device, default Focus, independent of the
  plan switch, which stays as it is.
- **C8. States.** My day before ordering: Focus shows the picked order (no whys) with an Order my
  day nudge. FireIntelligence's Focus shows its order at once. An empty day keeps today's empty
  states. All ticked: "That's the day".
- **C9. The four styles follow the mockups**, with the same three actions in each; revision
  entries are ordinary queue entries.
- **C10.** Focus mode, Focus style, Order my day, Skip for now go into both CONTEXT.md files.

**Bounds (charter).** A model call only on Order my day or a draw, never on a read (ADR-0019);
new endpoints allowed, the contract additive only; plan-service untouched; no new npm dependency.

## Amendments to FS-02JBZ

FS-02JBZ is a work order and is **not edited** beyond its stub (`## Change: Draw in flow order →
FS-BQ6GA`). Where they disagree, this FS wins for the slices that implement it.

- **A1. The draw asks for flow order.** R7's prompt: the system rule "Put overdue items and nearer
  due dates first…" becomes R27's flow-order rule; the reason rule becomes R28's; the schema's
  reason description becomes R29's. The output shape, FS-02JBZ R9's validation, the rules draw
  (R36–R40), the rule gate (R17) and the plan-state hash are unchanged (this FS's R30).
- **A2. Entries carry a skip.** R3's entry gains `skippedAt` (R17), on every response that carries
  a `DayPlanEntry`.
- **A3. `DayPlanSettings` grows.** R101's `settings` gains `focusStyle` (R25), on every response
  that carries `DayPlanSettings`.
- **A4. The section gains a mode.** R63's planned view is the List mode; Focus mode (R40–R70) is
  the default beside it.

## Amendments to FS-QVWTD

FS-QVWTD is shipped and is **not edited** beyond its stub (`## Change: My day ordered by
FireIntelligence → FS-BQ6GA`). Where they disagree, this FS wins.

- **B1. Positions stop being add order once ordered.** R4's "in the order they were added" holds
  until the first Order my day of the key; after it, positions are FireIntelligence's order (R8),
  and later adds still append (R11).
- **B2. `reason` is filled by an order.** R2 / D4's "no reason" holds for an entry no order has
  reached; an ordered entry's `reason` is its why (R8).
- **B3. The custom plan response grows.** `CustomDayPlan` gains `ordersRemaining` (R14).

## Amendments to FS-KK5FT

FS-KK5FT is shipped and is not edited; no acceptance criterion of it changes.

- **K1. Copies start unskipped and unordered-counted.** A carry or keep copy copies positions and
  reasons as today (so an ordered My day carries its order and whys), never `skipped_at` (R22),
  and the copy's custom row starts with no orders used (R12).

## Requirements

### Order my day: the call (insights-service)

- **R1.** A new operation `OrderCustomDayPlan(planId, date)` orders the caller's custom day plan
  for the key. It applies the date rule (FS-02JBZ R22, `guided.NewDayKey`) and checks plan access
  through plan-service as the caller (`customKey`), as every custom op does. It never touches the
  generated plan of the key.
- **R2.** The **called set** is the key's entries not ticked for the plan date when the operation
  reads the plan. With fewer than 2 in it (no plan, an empty plan, or 0 or 1 unticked entries) no
  call is made, nothing is written, no order is spent, and the outcome is `kept`.
- **R3.** Otherwise one order is spent first (R12): at the cap the operation fails with
  `ErrOrderLimitReached` and nothing else happens.
- **R4.** Then exactly one structured call through the day plan's `Generator` (the same
  `ai.DayPlanConfig()` model and token ceiling, strict JSON schema, no retries beyond the
  transport's), recorded in the ledger under a new kind `day_plan_order` (`ai.KindDayPlanOrder`)
  and checked against the global token budget like every generation (ADR-0019 clause 3).
- **R5.** The prompt is small and fixed-prefix: a byte-identical system message (so it can hit the
  prompt cache) asking for the order a person would do these to-dos in today, prerequisites first
  (shopping before cooking, theory before practice), a near-random order being fine when nothing
  stands out, and one short why per to-do, under 15 words, saying why it sits there. The user
  message carries the plan's type and focus, then one line per called entry: a short ref (`e1`,
  `e2`, … in position order, **(spec default)**), the entry's text, and its parent item's text
  (the milestone) when it has a parent in the plan tree, else none. Nothing else: no item tree, no
  snippets, no ticked entries.
- **R6.** The schema is `{ "order": [ { "ref": string, "why": string } ] }`, strict, `maxItems`
  20. The output is **valid** iff it parses, every ref is one the prompt gave, every called ref
  appears exactly once, and every why is non-blank after trimming. Anything else is invalid: the
  generation fails (it is the request's `Accept`), nothing is repaired, and R9 applies.
- **R7.** Valid output is applied in one transaction holding the custom row's lock (`FOR UPDATE`,
  as `AddCustomEntry` and `RemoveCustomEntry` hold it), against the entries as they stand then:
  - first, the entries that were ticked when the operation read the plan (not in the called set),
    in their current relative order, their reasons untouched;
  - then the called set's entries still in the plan, in the model's order, each with `reason` set
    to its trimmed why;
  - then any entry added since the read, in its current relative order, its reason untouched (NULL);
  - an entry removed since the read is simply absent;
  - positions are rewritten dense from 0 in that order (the deferrable unique position makes one
    statement or a sequence safe);
  - `skipped_at` is cleared on every entry of the called set (R21).
- **R8.** After R7 the plan's order is FireIntelligence's: the read (`GetCustomDayPlan`) returns
  entries by position, each ordered entry with its why in `reason`.
- **R9.** A failed generation (`ai.ErrBudgetExhausted`, the provider down or timing out, invalid
  output) is the **rule fallback**: the current order is kept, nothing is written, no why is
  added, the spent order is given back (detached from the request's cancellation, with a short
  timeout, as `returnRefresh` does), and the outcome is `kept`. The operation never answers
  `LLM_BUDGET_EXHAUSTED`. The ledger keeps the attempt's row (ADR-0019: the ledger is load-bearing).
- **R10.** The operation returns the outcome (`ordered` or `kept`) and the custom plan as the key
  then serves it, presented as `GetCustomDayPlan` presents it (revisions switches, `ordersRemaining`).
- **R11.** An entry added after an order appends at the end with no why (FS-QVWTD's add, unchanged).
  Ordering again is a whole new order over the then-unticked entries (R2–R7).

### Order my day: the cap (insights-service)

- **R12.** At most **5** orders per (user, plan, plan date). The count lives on the key's custom
  `day_plans` row, a new column `orders_used SMALLINT NOT NULL DEFAULT 0 CHECK (orders_used BETWEEN
  0 AND 5)` **(spec default)**. Spending is one conditional `UPDATE … SET orders_used = orders_used
  + 1 WHERE … AND orders_used < 5`, so concurrent orders cannot overspend; no row updated is the
  cap (`ErrOrderLimitReached`). Giving back decrements, never below 0.
- **R13.** `ErrOrderLimitReached` maps to gRPC `ResourceExhausted` with the new code
  `DAY_PLAN_ORDER_LIMIT` (`common/errcode`), HTTP 429. The plan is untouched; the next plan date
  starts at 0.
- **R14.** `CustomDayPlan` gains `ordersRemaining` (0–5): 5 − `orders_used`, and 5 when the key
  has no custom row. It is derived when served, on every custom response (read, add, order).

### Skip for now (insights-service)

- **R15.** `day_plan_entries` gains `skipped_at TIMESTAMPTZ NULL`: NULL is not skipped.
- **R16.** A new operation `SkipDayPlanEntry(entryId)` finds the entry through the caller's current
  draws, generated or custom (`FindByEntry`'s lookup), applies the date rule to its plan date,
  checks plan access through plan-service as the caller, and sets `skipped_at` to now. It returns
  the entry as served (its tick, its revisions switch, its `skippedAt`). Skipping a skipped entry
  sets the time again, so it goes to the end again (C5). Skipping a ticked entry is allowed and
  only stamps it.
- **R17.** `Entry` and the proto / HTTP `DayPlanEntry` gain `skippedAt`, set iff `skipped_at` is.
- **R18.** An entry that is not in a current draw of the caller (unknown, another user's, removed
  from My day, only in a replaced draw) is `ErrEntryNotFound` → 404, as tick and remove answer.
- **R19.** A skip writes nothing but `skipped_at`: no tick, no tick version, no ladder, no counter,
  no ledger, no model call. It does not move the key's `DrawRef`, so a redraw in flight is not made
  to lose by it.
- **R20.** **The focus queue** (the order Focus mode serves, computed by the client from a read,
  never stored): the plan's entries that are not ticked for the plan date (and, on
  FireIntelligence's plan, not dismissed), the not-skipped ones first by position, then the
  skipped ones by `skippedAt`, oldest first. A tick takes an entry out; an untick puts it back where
  its position or its skip time puts it, its skip kept.
- **R21.** An order clears the skips of the entries it orders (R7): an order is a fresh queue.
  **(spec default)**
- **R22.** Copies start unskipped: a carry or keep copy (FS-KK5FT) never copies `skipped_at`, and
  a redraw's pinned ticked entries are stored without it (they are out of the queue while ticked).

### Focus style (insights-service)

- **R23.** A new table `day_plan_focus_styles (user_id UUID PRIMARY KEY, focus_style TEXT NOT NULL
  CHECK (focus_style IN ('spotlight','up_next','path','deck')), created_at, updated_at)`, one row
  per user, no plan **(spec default)**. No row is the default, `path`.
- **R24.** A new operation `SetFocusStyle(style)` upserts the caller's row and returns the stored
  style. A value outside the four is `ErrFocusStyleInvalid`, an InvalidInput (InvalidArgument). It
  needs no plan and makes no plan-service call; identity is the caller's verified user id
  (ADR-0001). It writes nothing else.
- **R25.** `Settings` and the proto / HTTP `DayPlanSettings` gain `focusStyle`, always filled (the
  default when unsaved), on every response that carries `DayPlanSettings`: `getDayPlan`,
  `planMyDay`, `setDayPlanSettings`, `setDayPlanReset`. It is the same value for every plan of the
  user.
- **R26.** A shared plan's members (FS-12ZMF) each have their own style, as they each have their own
  day plans; nothing about one member's style, order or skips reaches another.

### The draw asks for flow order (insights-service, FS-02JBZ A1)

- **R27.** (Change on FS-02JBZ) `systemRules` replaces "Put overdue items and nearer due dates first,
  both in the order of groups and within a group. Items under the plan's focus come next." with a
  rule that the groups, and the entries within each group, read top to bottom in the order to do
  them today: an entry another one depends on comes before it (shopping before cooking, theory
  before practice); where nothing depends on anything, overdue items and nearer due dates first,
  then items under the plan's focus. The due-revisions rule stays as it is (they come first).
- **R28.** The reason rule becomes: one short line, under 20 words, saying why this entry matters
  today and why it sits at this point in the day.
- **R29.** The schema's reason description becomes "one short line: why today, and why at this
  point". Nothing else in the schema changes.
- **R30.** Unchanged, and asserted by tests: `parseGenerated`, `validate` (R9), the rules draw and
  its reasons, the rule gate, the plan-state hash, the ticked-entries pinning (R12). The prompt
  stays byte-identical across calls (DF4ZB R2).
- **R31.** FireIntelligence's focus queue is the stored order: entries by position (group order,
  then order within the group). A rules plan's queue is its stored order and its rules reasons.

### Storage (insights-service)

- **R32.** One migration, 000018 **(spec default: one file)**, in one transaction: `skipped_at` on
  `day_plan_entries`; `orders_used` on `day_plans`; the `day_plan_focus_styles` table with the
  `update_updated_at_column()` trigger; `generations.kind`'s CHECK widened with `day_plan_order`.
  Every column is added nullable or with a constant default, so no table rewrite; down drops them
  and restores the CHECK.

### Gateway and contract

- **R33.** `POST /api/insights/day-plan/custom/order` (`orderCustomDayPlan`): body `{planId, date}`,
  both required, writable fields only; `authorize(planId)` first (ADR-0015); answers 200 with
  `{outcome, plan}`.
- **R34.** `PUT /api/insights/day-plan/entries/{id}/skip` (`skipDayPlanEntry`): no body;
  entry-scoped like the tick (insights-service's 404); answers 200 with the `DayPlanEntry`.
- **R35.** `PUT /api/insights/day-plan/focus-style` (`setFocusStyle`): body `{focusStyle}`,
  required, an enum of the four values (a value outside it is a 422 decided here, ADR-0005); no plan,
  so no authorize; answers 200 with `{focusStyle}`.
- **R36.** Additive fields: `DayPlanEntryResponse.skippedAt` (date-time, omitted when unset);
  `DayPlanSettingsResponse.focusStyle` (enum, no omitempty, always present);
  `CustomDayPlanResponse.ordersRemaining` (0–5, always present). Docs that this FS makes false are
  rewritten: `reason`'s "always empty on a custom day plan's entries" and `entries`' "in the order
  they were added".
- **R37.** `DAY_PLAN_ORDER_LIMIT` is added to `common/errcode` and to the client's `ErrorCode` list.
- **R38.** `openapi.yaml` and `client/src/api/generated/schema.d.ts` are regenerated together
  (`make openapi client`), never hand-edited, and `make gates` passes (additive only).
- **R39.** The proto (`common/api/proto/insights/insights.proto`) gains `OrderCustomDayPlan`,
  `SkipDayPlanEntry`, `SetFocusStyle`, `DayPlanEntry.skipped_at` (Timestamp), `DayPlanSettings.focus_style`,
  `CustomDayPlan.orders_remaining`; the Go is regenerated (`make proto-gen`), never hand-edited.
  The gateway's adapter (`internal/gateway/insights/client.go`) injects identity like every call
  (ADR-0001).

### Client: modes and the queue

- **R40.** A **List | Focus** switch sits in the card's header beside the plan switch, in the same
  pill style (pressed-state buttons), shown whenever the view on screen has entries (a planned
  FireIntelligence plan with entries, or My day with entries). It is one `localStorage` key across
  plans and both plan views (`dayPlanMode`, **(spec default)**), default Focus, independent of the
  plan switch (C7). Blocked storage: Focus, not remembered.
- **R41.** List mode is today's card, unchanged but for R53 and R56 (FireIntelligence's grouped cards,
  My day's card).
- **R42.** Focus mode renders the focus queue (R20) of the plan on screen through the user's focus
  style (R59–R62), from the data the card already holds; it makes no request of its own on render.
  Its first entry is the **current** to-do.
- **R43.** The counter reads "k of N": N is the plan's entries on screen (dismissed ones excluded),
  k is the ticked ones plus one. The eyebrow reads "Start here" while nothing is ticked, then
  "Next up" (Spotlight) or "Now" (the other styles).
- **R44.** An entry's why is its `reason`, shown italic under its text; an empty reason shows no
  why line. A revision entry shows its "revision N" tag as it does in List (C9).
- **R45.** FireIntelligence's Focus shows its order at once; the Basic plan line and `PlanBar`
  (Plan again) stay below the focus view as in List.

### Client: the actions

- **R46.** Every style shows the same three actions on the current to-do: **Done for today**
  (primary pill), **Done for good** (pill), **Skip for now →** (ghost pill, pushed right).
- **R47.** Done for today is `useDayPlans`' tick of the entry (optimistic, shared per item with the
  other plan). In Focus it never raises the "Also mark done?" ask **(spec default)**: Done for good
  sits beside it.
- **R48.** Done for good is the tick and the item's own done (`markDone`) in one press: tick first,
  then the item update; either failing rolls back its own part, as each does today. On an item
  already done it is the tick only.
- **R49.** On an unbound `new_step` entry (not yet added as an item), Done for today first adds the
  step (`addStep`) and then ticks it bound to the new item; Done for good also marks it done
  **(spec default)**. While the add is in flight the actions are disabled.
- **R50.** Skip for now calls `skipDayPlanEntry`, optimistic: the entry moves to the end of the
  queue at once with `skippedAt` now; on failure it goes back and the failure is logged; on 404 the
  card quietly re-reads (as a tick's NOT_FOUND does).
- **R51.** The actions are disabled while a redraw is in flight (as ticks are, FS-02JBZ R75) and while the
  current entry's own tick or skip is in flight.
- **R52.** A skipped entry, when it comes round again, says so: Spotlight "You skipped this
  earlier.", Deck "Back from the bottom of the stack.", Up next and Path a "skipped" tag on it in
  their lists.

### Client: Order my day

- **R53.** On My day, with 2 or more unticked entries and no order yet (no entry has a reason), the
  card shows, under the list (List) or the focus view (Focus), "Not sure where to start?" and a
  primary pill "✦ Order my day" (C8's nudge). Focus before ordering serves the picked order with no
  whys.
- **R54.** Pressing it calls `orderCustomDayPlan` for the card's date. While it runs the view shows
  three pulsing dots and "FireIntelligence™ is working out where to start…"; ticks, skips and
  removes on My day wait (disabled), adds stay possible (their entries append, R7).
- **R55.** `ordered`: the card adopts the returned plan, which re-forms the queue; Focus shows the
  new current to-do. `kept`: the card adopts the plan and shows, once, "FireIntelligence couldn't
  order your day, so it kept your order." until the next order or the next day **(spec default:
  wording)**.
- **R56.** Once any entry has a why, List shows a footer "✦ Ordered by FireIntelligence™ · order
  again", and Focus a small "order again" link under the view; both call R54. With
  `ordersRemaining` 0 the link is replaced by "No more orders today" (not a button).
- **R57.** A 429 `DAY_PLAN_ORDER_LIMIT` (a race with another tab) sets `ordersRemaining` to 0 and
  shows R56's line. Any other failure leaves the plan as it is and shows "Couldn't order your day.
  Try again." with the button still there; a 404 follows the section's gone state (FS-02JBZ R70).
- **R58.** FireIntelligence's plan has no Order my day: its order comes from the draw (C2).

### Client: the four styles

All four take the same props (the queue, the plan's entries, the counter, the actions, the row
state) and differ only in layout (U4); none adds a dependency, and every motion respects
`prefers-reduced-motion`.

- **R59. Spotlight** (`spotlight`): one to-do fills the quiet card: eyebrow and counter on one row,
  the text large, the why italic, R52's skipped line, the actions, then a slim segmented progress
  bar, one segment per entry, done segments filled, the current one tinted.
- **R60. Up next** (`up_next`): the current to-do as in Spotlight (no bar), then an "Up next" label
  with the next two in the queue, numbered and faded, a "skipped" tag where it applies, and "+ N
  more" when more wait, with " · incl. skipped" when any of those is skipped.
- **R61. Path** (`path`, the default): every entry of the plan on a vertical rail, ticked ones first
  (struck, filled dots, a "done for good" tag on an item now done), then the queue; the current step
  opens in place as a white card (eyebrow, counter, text, why, actions) with a ringed dot; later
  steps are faded, tagged "skipped" where it applies. Between consecutive queued steps, each later
  step shows its why as a small italic "↳ <why>" link line above its text (the link from the step
  before) **(spec default: links come from the whys; there is no separate link field)**; a step
  with no why shows none.
- **R62. Deck** (`deck`): up to three stacked cards, offset and scaled behind the top one, which
  holds the actions; Done (either) flies the top card off to the right, Skip tucks it under the
  stack; "N more in the stack" below. The state change waits for the short animation (about
  300 ms), or not at all with reduced motion.
- **R63.** "That's the day": when the queue is empty and the plan has entries, every style shows
  the eyebrow "That's the day", "All N done." and "Untick anything in the list to bring it back."
- **R64.** An empty plan keeps today's empty states (FireIntelligence's "Nothing to plan for
  today." / the milestone invitation; My day's empty card), in both modes.
- **R65.** Focus is accessible: the view is a region labelled "Focus"; the current to-do's text is
  announced politely when it changes; the actions are buttons reachable by Tab in the order shown;
  after an action, focus moves to the new current to-do's primary action (or the "That's the day"
  heading).
- **R66.** Every style fits a 375px-wide card (FS-49CQ2); the style never changes by width (Out).

### Client: the focus style in the cogs

- **R67.** Both cogs hold a **Focus style** block below their existing blocks: FireIntelligence's
  (Hours a day, Daily reset, Focus style) and My day's (Daily reset, Focus style). A label "Focus
  style", a dropdown of Spotlight, Up next, Path, Deck, and a quiet line saying what the chosen one
  does (one short line each, from §Spec defaults S11).
- **R68.** The dropdown is the shipped `HourDropdown` pattern generalised to options: a shared
  options dropdown (`OptionDropdown`, **(spec default: name)**) that `HourDropdown` becomes a use of,
  behaviour unchanged (listbox below the trigger, `aria-activedescendant`, Escape and outside
  `mousedown` close, only a different value reaches `onChoose`).
- **R69.** A change is shown at once and saved through `useSaveQueue` (one after another, the last
  change decides, `SaveFailed` on a failed last save); the saved style is adopted into the card's
  settings, so Focus re-renders in it at once.
- **R70.** The style is read from `dayPlan.settings.focusStyle` (the generated read carries the
  settings for both views, FS-KK5FT D8); a value the client does not know renders Path.

## User Stories

1. As a planner, I want my day plan shown one to-do at a time, so that I am not overwhelmed by the
   whole list.
2. As a planner, I want FireIntelligence to put my to-dos in an order that flows, so that I do the
   groceries before I cook.
3. As a learner, I want theory before practice questions in the order, so that the practice makes
   sense when I reach it.
4. As a planner, I want a one-line why on each to-do, so that I trust the order and know what it is
   building toward.
5. As a planner using FireIntelligence's plan, I want Focus to work straight after Plan my day,
   with no extra step, so that I can start at once.
6. As a planner using My day, I want to press Order my day, so that the list I picked is put in a
   sensible order.
7. As a planner, I want Order my day to be one quick, cheap action I press, never something that
   runs on its own, so that it costs nothing on days I don't ask.
8. As a planner, I want Done for today to tick the to-do for today, so that it leaves the queue and
   my progress moves.
9. As a planner, I want Done for good to finish the item itself as well, so that I don't have to
   find it in the plan to mark it done.
10. As a planner, I want Skip for now to send a to-do to the end of the queue, so that I am never
    forced to do something I can't do right now.
11. As a planner, I want a skipped to-do to come back after the rest, so that it isn't lost.
12. As a planner, I want to skip a to-do again when it comes back, so that it goes to the end again.
13. As a planner, I want to see when a to-do is one I skipped, so that I notice I've been putting it
    off.
14. As a planner, I want my order and skips to be the same after a reload or on my phone, so that I
    pick up where I was.
15. As a planner, I want to switch between List and Focus, so that I can see the whole day when I
    need to.
16. As a planner, I want the card to remember List or Focus on this device, so that it opens the way
    I left it.
17. As a planner, I want to choose how Focus looks (Spotlight, Up next, Path or Deck), so that it
    suits how I work.
18. As a planner, I want my chosen style to follow me to every plan and every device, so that I
    choose it once.
19. As a planner, I want to change the style from either cog, so that I find it from the plan I'm on.
20. As a planner, I want to see the path of my day with the links between steps, so that I see why
    one leads to the next.
21. As a planner, I want a clear "That's the day" when everything is ticked, so that I know I'm done.
22. As a planner, I want to bring a to-do back by unticking it in the list, so that a mis-tap is easy
    to undo.
23. As a planner, I want to add a to-do after ordering and find it at the end, so that adding never
    scrambles my order.
24. As a planner, I want to order again after adding several to-dos, so that the new ones are put in
    their place too.
25. As a planner, I want to be told plainly when FireIntelligence couldn't order my day, so that I
    know my own order was kept.
26. As a planner, I want a clear note when I've used today's orders, so that I'm not left pressing a
    button that does nothing.
27. As a learner, I want a due revision to sit in the queue like any other to-do, so that revising is
    part of my day.
28. As a member of a shared plan, I want my own order, skips and style, so that another member's day
    never changes mine.
29. As a keyboard or screen reader user, I want Focus's actions reachable and the new to-do
    announced, so that I can work through the day without a mouse.
30. As a phone user, I want every style to fit my screen, so that Focus works on the go.
31. As the platform owner, I want every order counted in the ledger and the global budget, with a
    cap per plan and day, so that cost stays bounded (ADR-0019).
32. As the platform owner, I want a failed or over-budget order to keep the user's order rather than
    error, so that the feature degrades instead of breaking.
33. As a client developer, I want a stable `DAY_PLAN_ORDER_LIMIT` code, so that I switch on the code,
    never on the detail (ADR-0004).

## Acceptance Criteria

### Server

- [ ] `OrderCustomDayPlan` on a key with ≥ 2 unticked entries and valid model output rewrites
      positions dense (ticked-at-read first, then the model's order, then entries added since),
      fills each ordered entry's `reason` with its trimmed why, clears their skips, spends one
      order, and returns `ordered` with the plan by position.
- [ ] It makes exactly one `Generator.Generate` call, ledger kind `day_plan_order`, through the day
      plan generator; the prompt carries only plan type and focus and one line per called entry
      (ref, text, parent text); the system message is byte-identical across calls.
- [ ] Output with a missing, duplicated or unknown ref, a blank why, or not matching the schema is a
      failed generation: nothing written, the order given back, outcome `kept`.
- [ ] `ai.ErrBudgetExhausted` and a provider failure give `kept` with nothing written and the order
      given back; the operation never returns `LLM_BUDGET_EXHAUSTED`.
- [ ] With 0 or 1 unticked entries, or no custom plan, no call is made, nothing is spent, outcome
      `kept`.
- [ ] The 6th order of a (user, plan, date) is `ResourceExhausted` / 429 `DAY_PLAN_ORDER_LIMIT`
      with no call made; the next date allows 5 again; concurrent orders never exceed 5 spent.
- [ ] An entry added between the read and the apply lands after the ordered ones with no reason; an
      entry removed in between is absent and positions stay dense.
- [ ] `ordersRemaining` is 5 on a key with no custom row and 5 − `orders_used` otherwise, on read,
      add and order responses.
- [ ] `SkipDayPlanEntry` sets `skipped_at` on an entry of either kind and returns it with
      `skippedAt`; a second skip moves the time forward; a skip of another user's, a removed or a
      replaced-draw entry is 404; a plan date outside the window is `BRIEF_DATE_OUT_OF_RANGE`.
- [ ] A skip changes no tick, tick version, ladder row, counter or ledger row.
- [ ] Carry and keep copies, and a redraw's pinned entries, have `skipped_at` NULL; an ordered
      My day's carry and keep copies keep its positions and reasons; a copy's row has `orders_used` 0.
- [ ] `SetFocusStyle` stores one style per user and returns it; an unknown value is
      InvalidArgument; `focusStyle` is on every `DayPlanSettings` response, `path` when unsaved,
      the same for every plan of the user.
- [ ] The draw's system rules carry the flow-order and positional-reason rules; the schema's reason
      description is updated; existing prompt, parse, validate, rules and hash tests still pass
      unchanged in what they assert about shape.
- [ ] Migration 000018 applies and rolls back on a database holding day plans, with no rewrite.

### Gateway and contract

- [ ] `orderCustomDayPlan`, `skipDayPlanEntry` and `setFocusStyle` are typed Huma operations with
      the paths, bodies and errors of §API surface; `orderCustomDayPlan` authorizes the plan first.
- [ ] `focusStyle` outside the enum, an unknown body member, a malformed uuid or date are 422 at the
      gateway, never forwarded.
- [ ] `openapi.yaml` and `schema.d.ts` are regenerated together and `make gates` passes with the
      change additive only.

### Client

- [ ] The List | Focus switch shows beside the plan switch when the view has entries, defaults to
      Focus, and is remembered in `localStorage` across plans and both views.
- [ ] Focus serves R20's queue: unticked (and not dismissed) by position, then skipped by
      `skippedAt`; ticking removes the current entry and the next takes its place; unticking in List
      puts an entry back in its place.
- [ ] Done for today ticks without the ask; Done for good ticks and marks the item done; on an
      unbound new step both add the item first.
- [ ] Skip for now moves the entry to the end at once and persists; on failure it moves back.
- [ ] Each of the four styles renders per R59–R62 from the same queue, with R43's counter and
      eyebrow and R52's skipped cues, and fits 375px.
- [ ] "That's the day" shows when every entry is ticked; empty plans show today's empty states.
- [ ] My day with ≥ 2 unticked entries and no whys shows the Order my day nudge; pressing it shows
      the working state, then the ordered queue with whys, or the kept notice.
- [ ] "order again" shows once ordered; at `ordersRemaining` 0, or after a 429, "No more orders
      today" shows instead.
- [ ] Both cogs show the Focus style dropdown; a change re-renders Focus at once and is saved through
      the save queue; a failed last save shows `SaveFailed` and the saved style returns.
- [ ] `HourDropdown` behaves exactly as before on top of the shared options dropdown.
- [ ] No new npm dependency; `npm test`, `npm run lint` and `npm run build` pass.

## Edge States

- **Ordering with 0 entries / 1 unticked entry.** No nudge on the client; a call that gets through
  anyway is `kept` with nothing spent (R2).
- **All entries ticked, then Order my day** (another tab): `kept`, nothing spent.
- **Entries added after ordering.** Appended with no why (R11); Focus serves them after the ordered
  ones; the List footer still says "Ordered by FireIntelligence"; order again re-orders all.
- **Entries removed after ordering.** Positions close up as today (FS-QVWTD R12); the order of the
  rest stands.
- **Added or removed while an order runs.** R7 applies the order to the plan as it stands at apply
  time: added ones go last, removed ones are absent.
- **Ticked while an order runs.** The entry was in the called set, so it takes its place in the
  model's order; it is out of the queue anyway while ticked.
- **Ticking and unticking a skipped entry.** The tick takes it out of the queue; the untick puts it
  back among the skipped by its old skip time (skip kept, C5).
- **Skipping the only entry left.** It stays current (the queue is itself); the skipped cue shows.
- **Skipping every entry.** The queue is all skipped, in skip order: the first skipped comes first.
- **Order again after skips.** The ordered entries' skips are cleared (R21).
- **Redraw of FireIntelligence's plan.** A new draw is a new queue: unticked entries are new entries,
  unskipped; ticked ones stay pinned, unskipped (R22). A skip landing mid-redraw does not make the
  redraw lose (R19) and is lost with the old draw.
- **Dismissed FireIntelligence entries** are not in the queue and not in N.
- **Carry and keep copies.** Positions and whys carried; skips not; the new day's orders start at 0
  (K1). With the reset off, ticks carry too (FS-KK5FT), so carried-ticked entries are out of the
  queue.
- **The 6th order.** 429 `DAY_PLAN_ORDER_LIMIT`; the button becomes "No more orders today".
- **Budget exhausted / provider down / invalid model output.** `kept`, order given back, ledger row
  written (budget refusal: none, as no request is sent), the card's kept notice.
- **A model output with a duplicated or missing ref, or an extra unknown ref.** Invalid as a whole;
  never partially applied.
- **A shared plan's members.** Each member orders, skips and styles only their own day plans; a
  member who loses access gets 404 on order and skip (plan-service answers NotFound).
- **The date window.** Order and skip on a plan date more than one day from the server's UTC date
  are `BRIEF_DATE_OUT_OF_RANGE` (400); the client only sends its own plan date.
- **A day turns while Focus is open.** The existing rollover (FS-KK5FT) re-reads; the queue follows
  the new day's plans.
- **Focus style saved on another device.** The next read of any plan carries it; the open card keeps
  its value until then.
- **Storage blocked.** List / Focus defaults to Focus every visit.
- **An unknown `focusStyle`** from a newer server renders Path.
- **Revision entries** are ordinary queue entries; Done for today on one climbs the ladder as a tick
  does today.
- **A new step entry in Focus** whose add fails: the add's existing error shows, nothing is ticked.
- **Unauthenticated** calls are 401 at the gateway.

## API surface

All operations are JWT-protected and routed to insights-service over gRPC, with identity from the
token, never the body (ADR-0001). Shape failures are `422 · VALIDATION_FAILED` at the boundary; domain
refusals come from insights-service (ADR-0005). Every operation also returns `403 · FORBIDDEN` and
`500 · INTERNAL_ERROR` as every typed operation does.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `orderCustomDayPlan` | `POST /api/insights/day-plan/custom/order` | none | `planId` uuid, required; `date` date (YYYY-MM-DD), required | `200` `{ outcome: "ordered" \| "kept", plan: CustomDayPlan }` | `400 · BRIEF_DATE_OUT_OF_RANGE` · `401 · UNAUTHENTICATED` · `404 · NOT_FOUND` (plan not reachable) · `422 · VALIDATION_FAILED` · `429 · DAY_PLAN_ORDER_LIMIT` · `503 · SERVICE_UNAVAILABLE` |
| `skipDayPlanEntry` | `PUT /api/insights/day-plan/entries/{id}/skip` | `id` uuid (entry) | none | `200` `DayPlanEntry` (with `skippedAt`) | `400 · BRIEF_DATE_OUT_OF_RANGE` · `401 · UNAUTHENTICATED` · `404 · NOT_FOUND` (not the caller's current entry, or plan not reachable) · `422 · VALIDATION_FAILED` · `503 · SERVICE_UNAVAILABLE` |
| `setFocusStyle` | `PUT /api/insights/day-plan/focus-style` | none | `focusStyle` enum `spotlight \| up_next \| path \| deck`, required | `200` `{ focusStyle }` | `401 · UNAUTHENTICATED` · `422 · VALIDATION_FAILED` (value outside the enum, unknown member) · `503 · SERVICE_UNAVAILABLE` |

Field changes on existing resources (additive):

| Resource | Field | Shape |
|---|---|---|
| `DayPlanEntry` | `skippedAt` | date-time, optional; present iff the entry was skipped; on generated and custom entries |
| `DayPlanSettings` | `focusStyle` | enum `spotlight \| up_next \| path \| deck`, always present, `path` when unsaved; the caller's account-level style, the same for every plan |
| `CustomDayPlan` | `ordersRemaining` | integer 0–5, always present |
| `DayPlanEntry.reason` (doc) | — | "One line: why today, or why it sits here. Empty on a custom entry no order has reached" |
| `CustomDayPlan.entries` (doc) | — | "in position order: the order they were added, or FireIntelligence's order once ordered" |

gRPC (`insights.InsightsService`): `OrderCustomDayPlan(plan_id, user_id, date) → (outcome, plan)`,
`SkipDayPlanEntry(entry_id, user_id) → (entry)`, `SetFocusStyle(user_id, focus_style) →
(focus_style)`; `ErrOrderLimitReached` → `ResourceExhausted` + `DAY_PLAN_ORDER_LIMIT`;
`ErrFocusStyleInvalid` → `InvalidArgument`.

## Out of Scope

- **Add milestone / item with AI** (FS-DF4ZB I-16/17/19/20, the old Get Suggestion button).
- **The home roll-up** in Focus or in flow order (it keeps FS-02JBZ R85–R90).
- **Auto-switching the style by screen width**; per-plan or per-device styles.
- **Order my day on FireIntelligence's plan**, or any extra call for it (C2).
- **Ordering on a read, a page load, an add, a carry or a job** (ADR-0019).
- **Reordering My day by hand** (drag, move up / down) or editing a why.
- **Un-skipping** other than by ordering again; skip expiry within a day.
- **Dismiss or Remove from Focus** (they stay in List).
- **Storing the List / Focus mode on the account**, or any other account-level preference.
- **Purging focus styles on user deletion**: same gap as FS-02JBZ O3.
- **Any plan-service change**, and any new npm dependency.

## Spec defaults

Where the thread was silent, this FS chose. Each is cheap to change before the slice that builds it.

| # | Question | Default | Reason |
|---|---|---|---|
| S1 | Which entries does Order my day send? | The unticked ones; ticked-at-read go first, unchanged | Done to-dos need no order; fewer tokens; C1's "every entry" read as every entry the call is given |
| S2 | How are entries named to the model? | Short refs `e1…eN` mapped back server-side | Cheaper than UUIDs and impossible to mistype into another entry's id |
| S3 | Does a failed order count? | No: given back, as a failed draw's refresh is (FS-02JBZ R21) | The global budget still sees the attempt; the user isn't charged for our failure |
| S4 | Where does the order count live? | `day_plans.orders_used` on the custom row | The row exists whenever there is something to order; a conditional UPDATE is the whole cap |
| S5 | Outcome values | `ordered \| kept` | The card needs only "it worked" or "it kept your order"; R2's no-call case is truthfully `kept` |
| S6 | Does ordering clear skips? | Yes, on the entries it orders | An order is a fresh queue; otherwise old skips would override it |
| S7 | Done for today raises the "Also mark done?" ask in Focus? | No | Done for good is the next button |
| S8 | Done on an unbound new step | Add the item, then tick (and mark done for good) | One press does what the action says; a new step can't be ticked before it is an item |
| S9 | Path's links | Each later step's why, as "↳ <why>" | C1 returns only one why per entry; no extra field, no extra tokens |
| S10 | Names | `dayPlanMode` key; `OptionDropdown`; table `day_plan_focus_styles`; migration 000018 | Mirror existing names (`dayPlanView`, `HourDropdown`, `day_plan_resets`) |
| S11 | Style lines in the cog | Spotlight "One to-do fills the card." · Up next "The current to-do, and the next two." · Path "Your day as steps, and why each leads on." · Deck "A stack: done flies off, skip tucks under." | Short, one per style, from the mockups' ideas |
| S12 | The kept notice | "FireIntelligence couldn't order your day, so it kept your order." | Says what happened and that nothing was lost |

## Open items for the owner

- **O1. Where account-level preferences live (escalated, ADR-worthy). Closed: resolved by ADR-0020.** This is the platform's first
  per-user, every-plan preference. C6 puts it in insights-service because the day plan reads it;
  the alternative is one account store at the gateway (`users` or a profile table) that services
  read. Every later "put it in account" ask hits the same question. Not recorded as an ADR here;
  the owner decides whether to record one before the storage slice. The owner decided it before
  the storage slice: see docs/adr/0020-account-preferences-live-in-the-owning-service.md (the
  preference lives in the service that reads it, keyed by user id; C6 stands as written).
- **O2. Wording** of R55's kept notice, R57's failure line, the cog lines (S11) and "No more orders
  today" was chosen here; the mockups fixed the rest.
- **O3. Order count on failure** (S3): flip to "a call that reached the model counts" if real usage
  shows retries burning the global budget.

## Change: Up next is the default focus style
Status: shipped
Date: 2026-12-10

The owner asked for Up next as the default instead of Path. This supersedes U5's default and the
defaults in R23 and R25: a user who never saved a style is served `up_next` (insights-service
`DefaultFocusStyle`, and the gateway's guard for a missing style). R70's fallback for a style the
client doesn't know also renders Up next. Nothing is migrated: no row was ever written for the
default, so everyone who never picked a style moves to Up next, and saved choices are kept.

## Change: Day entries follow their to-do → FS-9UZD3
Status: work-order
Date: 2026-12-20

Done for good, once it lands, asks inline whether to take the entry off today's plan too (R48
gains the ask; the press itself is unchanged). Carried by FS-9UZD3.
