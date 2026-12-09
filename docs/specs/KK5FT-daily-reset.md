# FS-KK5FT: Daily reset

> Status: shipped · SPECIFICATION.md: insights-service `## Day Plan` "Daily reset setting, with day plans carried forward when off"; api-gateway `## Insights` "Daily reset setting endpoint"; client `## Suggestions` "Daily reset settings for both day plans" → this FS · Builds on: FS-02JBZ (day plan key, read, date rule, day ticks, revision ladder, the hours setting and its cog; amended from outside, §Amendments to FS-02JBZ), FS-QVWTD (custom day plan, shared ticks, the card's views; amended from outside, §Amendments to FS-QVWTD) · Related ADRs: docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md, docs/adr/0002-contract-planes-code-first-openapi.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md

## Summary

The Day plan card gets a **Daily reset** setting, one per plan, shared by FireIntelligence's plan and
My day. On (the default), the user's day starts fresh at a **reset hour** they pick, 12am unless
they choose a later hour; until that hour, yesterday's plans and ticks still show. Off, nothing
starts fresh: on a new day each plan the user last had comes back, entries and ticks included, as
an ordinary plan for the new day. Both cogs carry the setting: My day gets a cog holding only Daily
reset, and FireIntelligence's cog keeps Hours a day and adds the same block. The owner's words,
condensed: customize when the daily reset is (on or off, default on at 12am as soon as the next day
starts, local time), for both the AI plan and the custom day plan; the custom one is the only one
with no cog today, and the AI one's cog for the length of the day stays.

Terms (`daily reset`, `reset hour`, `carry forward`, `carried plan`, `carried tick`, plus FS-02JBZ's
`day plan`, `plan date`, `entry`, `day tick`, `revision ladder` and FS-QVWTD's `generated day plan`,
`custom day plan`) are defined in `services/insights-service/CONTEXT.md`. Client terms (`Daily
reset`, `carry over`, `My day`, `FireIntelligence`) are in `client/CONTEXT.md`.

## Background: what exists when this FS starts

As the code stands on this branch (base `aaae6c6`):

- **insights-service** (`internal/dayplan`): `day_plans` holds at most one generated and one custom
  row per (plan, user, plan date, kind) (`day_plans_key`, migration 000015), each with `draw_id`,
  `source` (`ai` | `rules` | `custom`), `generated_at`, `plan_state_hash`, `free_draw_used` and
  `tick_version`. `day_plan_entries` rows hang off a draw (PK (draw_id, id), `position` 0–19).
  `day_ticks` is UNIQUE (user, plan, plan date, item) with the `entry_id` it was ticked through
  (000009). `day_plan_settings` (000014) is the hours setting; a row's existence means "asked".
  The latest migration is 000015.
- `Service.GetDayPlan` and `Service.GetCustomDayPlan` return what `Find` / `FindCustom` hold for the
  key, or `not_planned`; neither copies anything (FS-02JBZ R14, FS-QVWTD R15). `present` fills
  `settings` from `day_plan_settings`.
- `Repository.FindByEntry` finds a tick's plan by joining `day_plan_entries` to `day_plans` on
  `draw_id` for the entry id: an entry id must belong to one current draw among the user's plans.
- `TickEntry` stores the tick (`ON CONFLICT DO NOTHING`) and then climbs the ladder **even on a
  repeated tick**, so a retry repairs a ladder write that failed. `UntickEntry` deletes the tick and
  runs `onUntick`, which keys on the date: it reopens a rung completed on that date and removes the
  rung scheduled on it (and later ones). `Ladder` treats a tick as an item's first when it has no
  tick on another date. `bumpTickVersion` moves both of a key's rows.
- The plan date is in the plan-state hash (FS-02JBZ R17, S3), so a stored plan of another date never
  satisfies the gate.
- **gateway** (`internal/insights/typed_day_plan.go`): `DayPlanSettingsResponse` is `{dailyMinutes?,
  asked}`; `setDayPlanSettings` returns it; plan-addressed ops go through `authorize(planId)`
  (ADR-0015). The adapter is `internal/gateway/insights/client.go`.
- **client**: `useDayPlans.ts` computes its date with `localDay()` (the plain browser-local date) for
  the read, the re-read on `focus` / `visibilitychange`, and the check before a draw. **There is no
  rollover timer**: a new day is noticed on the next focus, tab switch or draw. `DayPlanSection.tsx`
  shows `SettingsCog` in every state but My day's view (FS-QVWTD R29) and opens `HoursSettings`
  (`DayPlanHours.tsx`). Home (`useHomeData.ts`) reads `getDayPlan` for the plain local date.
- No unserialized endpoint is touched, so there is no slice ⓪.

## Decisions and why

Every decision below was pre-answered by the owner's charter for this run (`day-reset`) and is
marked **(charter default)** with its reason. Where the charter was silent this FS chose, marked
**(spec default)** and listed in §Spec defaults, each cheap to change before the slice that builds
it. Nothing was run through challenge-me (not challenged). The expensive parts: a read path that
writes (the carry forward), a new insights migration (a table and a column on `day_ticks`), and the
contract change (one new operation, two new fields on `DayPlanSettings`).

**D1. One setting per (user, plan), for both plans.** (charter default) Shared by FireIntelligence
and My day and editable from either cog. *Reason:* both plans stay on the same day, so the shared day
ticks (FS-QVWTD D8) keep mirroring.

**D2. Default: on, the new day starts at 12am local.** (charter default) *Reason:* today's behaviour,
so nobody who never opens the setting sees a change.

**D3. Whole hours, 12am–12pm local (hour 0–12).** (coordinator decision, overrides charter default,
which was 12am–11pm, 0–23) *Reason:* minute-level times are Out. West of UTC, a reset hour later than
(24 + the user's UTC offset) puts the plan date two days behind the server's UTC date, which FS-02JBZ
R22's ±1-day window refuses (US Pacific at 5pm or later, for one); 0–12 is safe for every real offset
(UTC−12 included) and keeps R22 unchanged (D11). A late-evening reset is not the need: people who
want the day to end later pick an early-morning hour. 13 choices fit one select. Resolves O1.

**D4. Reset on at hour H: the plan date is the local date of (now − H).** (charter default) Before H,
yesterday's plans and ticks still show; at H both plans start fresh. *Reason:* the night owl's day
doesn't end at midnight.

**D5. Reset off: carry forward at read.** (charter default) On a new day, a plan kind with nothing
stored for today is carried forward from its most recent stored day: entries and their day ticks are
copied to today, server-side, at read, in one transaction, idempotent under concurrent reads. No
model call, no refresh spent, today's free draw unused. This supersedes FS-02JBZ R14's "never copies
a plan forward" for reset-off only (§Amendments). *Reason:* "off" means the list the user had is
still the list they have, and storing the copy under today's key (D11) keeps every existing
operation working on it.

**D6. Carried ticks never touch the revision ladder.** (charter default) Unticking a carried tick
only removes it. *Reason:* a carried tick records yesterday's work; letting it complete or undo a
rung would move the ladder for a day nobody worked.

**D7. Turning the reset back on takes effect at the next read.** (charter default) Today's stored
plans, carried or not, stay; tomorrow starts fresh. *Reason:* a setting change must never delete what
the user is looking at.

**D8. Storage and operation.** (charter default) Its own table, not `day_plan_settings`, whose row
existence means "hours asked". A new operation `SetDayPlanReset(planId, enabled, hour)`, separate
from `SetDayPlanSettings`. The day plan read's `settings` gain `resetEnabled` and `resetHour`
(defaults when unsaved). No change to the custom plan read: the client takes the setting from
`getDayPlan`. *Reason:* saving the reset must not mark the hours asked (FS-02JBZ R94), and the client
already reads `getDayPlan` with every custom read.

**D9. The cogs.** (charter default) My day gets a cog holding only Daily reset: a switch "Start fresh
each day" and a "New day starts at" hour select. FireIntelligence's cog keeps Hours a day and adds the
same Daily reset block. *Reason:* the owner's ask; hours size FireIntelligence's draw only, the reset
is both plans'.

**D10. The client computes the date.** (charter default) From the reset setting cached in
`localStorage` per plan (default: on, midnight), and it re-reads at once if a read's setting changes
the date. The rollover moves from local midnight to the reset hour. *Reason:* the server does not know
the user's time zone, and the card must pick its date before its first read.

**D11. Date rule unchanged; a carried plan is stored under today.** (charter default) FS-02JBZ R22
(plan date within one day of the server's UTC date) stands. A carried plan is stored under today's
date, so ticks, adds, removes and redraws work on it unchanged. *Reason:* one date rule, and no
second code path for "yesterday's plan shown today". (O1, resolved by D3: with the reset hour at
most 12pm, the plan date stays inside this window for every real offset.)

**Bounds.** (charter) No plan-service change. No model call on any read (ADR-0019).
FireIntelligence's draw, refresh cap, rule gate, rules fallback and the hours setting are unchanged.
Proto and contract changes are additive. One new insights migration. Typed Huma only; `openapi.yaml`
and the generated client are regenerated together, never hand-edited.

**Out.** (charter) Home's roll-up following the reset hour (it keeps the plain local date in v1);
separate settings per plan kind; minute-level reset times.

## Amendments to FS-02JBZ

FS-02JBZ is a work order in its own right and is **not edited** (the charter asked for a new FS).
This FS changes it from the outside; where they disagree, this FS wins for the slices that implement
it.

- **A1. A read may carry forward.** R14's "never copies a plan forward from another date" holds only
  while the caller's daily reset is on. With it off, `getDayPlan` on a key with no generated plan
  carries one forward (R8–R19). A read still never calls the model and never runs a rules draw.
- **A2. The plan date follows the daily reset.** R1, D13 and R64's "browser-local date" become the
  plan date the client computes from the daily reset (R33): the local date, one day earlier before
  the reset hour while the reset is on. R22's window is unchanged (D11). Home's roll-up (R85) keeps
  the plain local date (Out).
- **A3. Carried ticks.** R24's tick key is unchanged; a carried tick is a tick on its date with a
  mark (R20). R27's repeated tick and R29 / R46's untick undo do not apply to a carried tick (R21,
  R22).
- **A4. `DayPlanSettings` grows.** R101's `settings` gains `resetEnabled` and `resetHour` (R28), on
  every response that carries `DayPlanSettings`, `setDayPlanSettings` included.
- **A5. The cog.** R116's settings view gains the Daily reset block under Hours a day (R39).

## Amendments to FS-QVWTD

FS-QVWTD is shipped and is **not edited**. Where they disagree, this FS wins.

- **B1. My day carries forward too.** R15's "Nothing is carried over from another date" and the Out
  of Scope line "Carrying My day over to the next day" hold only while the daily reset is on. With
  it off, `getCustomDayPlan` on a key with no custom plan carries one forward (R8–R19). Its response
  shape is unchanged (D8).
- **B2. The card's date.** R24's "on mount and when the local date changes" becomes the plan date of
  R33 and the rollover of R36. User Story 25 ("a fresh My day each day") holds while the reset is on.
- **B3. My day has a cog.** R29's "the hours cog shows only in this view" stands for Hours a day; My
  day's view now shows a cog holding only Daily reset (R38, R39).

## Requirements

### The setting (insights-service)

- **R1.** A **daily reset** setting belongs to one (user, plan) and serves both kinds of day plan
  (D1). It carries `enabled` (boolean) and `hour`, the **reset hour**, a whole local hour 0–12, 12am–12pm (D3).
  A user who never saved one has the default: enabled, hour 0 (D2). On a shared plan (FS-12ZMF)
  each member has their own.
- **R2.** Storage is a new table `day_plan_resets`, keyed (plan_id, user_id), with `enabled`
  BOOLEAN NOT NULL and `reset_hour` SMALLINT NOT NULL CHECK 0–12, `created_at`, `updated_at` and the
  `update_updated_at_column()` trigger, in migration 000016. No row means the default. No foreign
  key: plan-service owns plans. It is not `day_plan_settings` and never writes it (D8). *(spec
  default S2 for the name and columns.)*
- **R3.** **`SetDayPlanReset`** (plan, user, enabled, hour) saves the caller's setting for the plan,
  replacing any earlier one (upsert), and returns the caller's whole **DayPlanSettings**: the hours
  fields as `day_plan_settings` holds them and the reset fields as just saved. Both `enabled` and
  `hour` are required; turning the reset off keeps the hour that is sent (S4). Idempotent. *(spec
  default S3 for the response.)*
- **R4.** An hour outside 0–12 is refused with `InvalidArgument` (a new `ErrResetHourInvalid`
  wrapping `ErrInvalidInput`) for any gRPC caller; the gateway never forwards one (R27). A plan the
  caller cannot access is NotFound from plan-service, asked as the caller (`GetPlanProfile`,
  ADR-0015), as `SetDayPlanSettings` does.
- **R5.** **Saving never draws and never carries.** `SetDayPlanReset` makes no model call, no rules
  draw and no carry; it writes nothing to `day_plans`, `day_plan_entries`, `day_ticks`, the refresh
  counter, the ledger or `day_plan_settings` (so `asked` is unchanged). The setting applies from the
  next read (D7). Likewise `SetDayPlanSettings` never writes `day_plan_resets`.
- **R6.** Every response that carries **DayPlanSettings** carries the reset too: `getDayPlan` and
  `planMyDay` (in every status, as FS-02JBZ R101), `setDayPlanSettings` and `setDayPlanReset`. With
  no row, the defaults (`resetEnabled = true`, `resetHour = 0`). `getCustomDayPlan`'s response is
  unchanged (D8). *(spec default S17 for `setDayPlanSettings`: the client replaces its settings with
  that response, so a response without the reset would overwrite the cached one with defaults.)*

### The plan date (insights-service)

- **R7.** The service takes the plan date as sent and checks it against FS-02JBZ R22's window,
  unchanged (D11). It never computes a plan date from the reset hour: it does not know the user's
  time zone. The client computes it (R33).

### Carry forward (insights-service)

- **R8.** **When.** A read of a key carries forward when the caller's stored daily reset for the
  plan is **off** and no plan of the read's kind is stored for the key: `getDayPlan` for the
  generated kind, `getCustomDayPlan` for the custom kind (D5). The decision uses the stored setting
  only, never anything the client sends. With the reset on, or with a plan of that kind stored for
  the key (an emptied custom plan included, FS-QVWTD S3), the read is as before.
- **R9.** **Source.** The caller's stored plan of the same kind on the same plan with the latest plan
  date strictly before the key's date, however old (S19). None: the read answers `not_planned` as
  before and writes nothing.
- **R10.** **The row.** A new `day_plans` row for the key: the source's kind and `source` (`ai`,
  `rules` or `custom`), the source's `generated_at` and `plan_state_hash`, a newly minted `draw_id`,
  `free_draw_used = false` and `tick_version = 0` (D5; spec default S7).
- **R11.** **The entries.** Every entry of the source's current draw, copied under the new draw in the
  same order and position, with the same group position, group label, kind, `item_id`,
  `parent_item_id`, text, reason, minutes and revision stamp, verbatim (S5). Each copy gets a **fresh
  entry id**, so an entry id still names one current draw among the user's plans and `FindByEntry`
  stays unambiguous (S6).
- **R12.** **The ticks.** For each copied entry with an item, if the source's plan date has a day
  tick on that item for the user and plan, a day tick on the key's date for the item, through the
  copy's entry id, marked **carried** (R20). A tick already stored for (user, plan, key date, item) is
  kept as it is (`ON CONFLICT DO NOTHING` on `day_ticks_key`). Ticks on the source date for items not
  in the copied plan are not copied.
- **R13.** **One transaction, decided by the key.** The row insert uses `ON CONFLICT ON CONSTRAINT
  day_plans_key DO NOTHING`. Only the transaction that inserted the row copies the entries and ticks,
  in the same transaction; one that finds the key taken (a concurrent read, a Plan my day or a first
  add got there first) writes nothing and serves what is stored. A key carried once is stored, so
  every later read serves it: the carry is idempotent and happens at most once per key and kind.
- **R14.** When a carry inserts at least one tick, it moves the `tick_version` of the key's other
  stored row, if any, in the same transaction, as a tick does (FS-QVWTD R7). *(spec default S9.
  Reason: a carried tick changes what the other plan shows, so a FireIntelligence redraw in flight
  must lose to it, as FS-02JBZ R21 requires of any tick.)*
- **R15.** **Nothing else.** A carry makes no model call and no rules draw, records nothing in the
  ledger, reads and spends nothing on the refresh counter (the read still reports
  `refreshesRemaining`), and reads nothing from plan-service beyond what the read already reads.
  Entries whose items are now archived or deleted are copied and hidden by the client as for any
  stored entry (FS-02JBZ R67, FS-QVWTD R44); a tick on one is refused as today (FS-02JBZ R26). *(spec
  default S5.)*
- **R16.** **Only reads carry.** `planMyDay`, `addCustomDayPlanEntry`, `removeCustomDayPlanEntry`,
  `tickDayPlanEntry`, `untickDayPlanEntry`, `setItemRevisions` and both setting saves never carry.
  *(spec default S10. Reason: D5 says at read, and the client always reads a day before it writes to
  it.)*
- **R17.** **A carried plan is an ordinary stored plan of its key** (D11). Ticks, unticks, adds,
  removes and redraws act on it as on any stored plan. For the generated kind: the rule gate never
  holds on it, because its hash was drawn for another date (FS-02JBZ R17, S3), so Plan again draws;
  that draw is the key's free draw (`free_draw_used` is false, FS-02JBZ R15); its ticked entries,
  carried ticks included, are pinned (FS-02JBZ R12). For the custom kind: adds go up to 20 as usual
  (FS-QVWTD R9) and removes close the gap.
- **R18.** Nothing on the wire says a plan was carried; a carried plan is served exactly like a stored
  one (`planned`, its `source`, its entries). *(spec default S11.)*
- **R19.** Home's roll-up reads `getDayPlan` too, so with the reset off its read carries the
  generated kind for the plain local date it sends (Out). It never reads the custom kind.

### Carried ticks and the revision ladder (insights-service)

- **R20.** A **carried tick** is a `day_ticks` row with `carried = true`, a new BOOLEAN NOT NULL
  DEFAULT false column in migration 000016; every other tick is false. It reads as `ticked`, is
  pinned through a redraw and is shared by both plans like any tick. *(spec default S8.)*
- **R21.** **Ticking over a carried tick changes nothing.** A tick on an entry whose item already
  holds a carried tick for the date leaves the tick carried and neither reads nor writes the revision
  ladder (D6): the repair climb `TickEntry` makes on a repeated tick is skipped for a carried tick.
  The response is the entry, ticked, as for any repeated tick (FS-02JBZ R27).
- **R22.** **Unticking a carried tick only removes it.** Untick deletes the tick and, when the deleted
  tick was carried, neither reads nor writes the ladder (D6). (`onUntick` keys on the date, and a
  carried tick moved nothing on its date, so the undo would find nothing; the explicit skip makes D6
  hold whatever the ladder holds for that date.)
- **R23.** After a carried tick is removed, a new tick on the item for that date is an ordinary tick
  and moves the ladder as FS-02JBZ R42–R43 say. The first-tick rule is unchanged: a carried tick
  always copies an earlier tick, so it is never an item's first.
- **R24.** **Migration 000016** creates `day_plan_resets` and adds `day_ticks.carried`. Down: drop the
  column and the table. Carried plans and ticks stay as ordinary rows.

### Gateway and contract

- **R25.** **`setDayPlanReset`** (`PUT /api/insights/day-plan/reset`) is a typed Huma handler behind
  the same `authorize(planId)` as `setDayPlanSettings` (owner or member, ADR-0015). The body is
  writable fields only: `planId`, `enabled`, `hour`, all required; identity comes from the JWT and
  travels as gRPC metadata and `user_id` (ADR-0001). It responds `200` with **DayPlanSettings**.
- **R26.** The handler's description says the setting is per user and shared by both plans, that
  saving never plans or carries, and that it applies from the next read.
- **R27.** Shape failures are `422 · VALIDATION_FAILED` at the boundary (ADR-0005): a malformed
  `planId`, an unknown member, a missing `enabled` or `hour`, an `hour` that is not an integer or is
  outside 0–12. The contract declares `minimum: 0`, `maximum: 12`.
- **R28.** **DayPlanSettings** gains `resetEnabled` (boolean) and `resetHour` (integer 0–12), both
  always present (R6). Additive.
- **R29.** `insights.InsightsService` gains `SetDayPlanReset`; `DayPlanSettings` gains `bool
  reset_enabled = 3` and `int32 reset_hour = 4`, always filled by the service (§API surface,
  Plane 2). Additions only.
- **R30.** No new error code. No plan-service change. No server name for this setting says
  `daily_reset` or `dailyReset`: plan-service's vestigial `plans.daily_reset` / `dailyReset` (FS-02JBZ
  R55) is unrelated and must not be confused with it. *(spec default.)*
- **R31.** `openapi.yaml`, `client/src/api/generated/` and the Go under `common/api/proto` are
  regenerated together, never hand-edited; `make gates` is green with no breaking finding.
- **R32.** `setDayPlanReset` also returns `401`, `403`, `503 · SERVICE_UNAVAILABLE` and `500`, as the
  other day plan operations do.

### Client: the plan date and the rollover

- **R33.** **The plan date.** With the reset on at hour H, the card's plan date is the local calendar
  date, one day earlier while the local hour is before H (D4). With the reset off, it is the plain
  local calendar date. Both are computed on the local wall clock, so a daylight-saving change never
  moves the boundary off H:00. *(spec default S1 for reset off: with nothing starting fresh, the
  boundary only decides which key the carried plan lands under, and the plain local date keeps the
  plan page and home's roll-up, which uses it, on the same key; S12 for the wall clock.)*
- **R34.** **The cache.** The card keeps each plan's reset in `localStorage` (`dayPlanReset:<planId>`,
  `{enabled, hour}`) and computes its first read's date from it. Absent or unreadable, it is the
  default, on at 12am (D10; S16).
- **R35.** **Reconciling.** Every read's `settings` are written to the cache. When the read's setting
  gives a different plan date from the one just read, the card reads both plans and the items again,
  at once, for the new date (D10). That second read is not repeated for the same setting.
- **R36.** **The rollover.** The checks that notice a new day (the re-read on `focus` and
  `visibilitychange`, the check before a draw, and the guard that drops a late add for a day the card
  has left) compare with R33's plan date instead of the plain local date. While the card is mounted, a
  timer is armed for the next boundary (the next local H:00 with the reset on, the next local midnight
  with it off) and re-armed after it fires and whenever the setting changes; firing while the page is
  visible starts the new day (a fresh read for the new date, as on focus), and firing while it is
  hidden leaves it to the visibility check. *(spec default S13 for the timer; see O2.)*
- **R37.** Home's roll-up is unchanged: it reads the plain local date and never reads the reset
  (Out).

### Client: the cogs and the Daily reset block

- **R38.** **The cog shows in every view** of the card once both plans have loaded: the unplanned card,
  FireIntelligence's view and My day's view (D9). It still waits for a read and gives way to the
  settings view (FS-02JBZ R116).
- **R39.** **What it opens.** From My day's view, the settings view holds "Back to day plan" and the
  **Daily reset** block only. From FireIntelligence's view and from the unplanned card, it holds "Back
  to day plan", the **Hours a day** row exactly as today (FS-02JBZ R116–R118), and the Daily reset
  block under it (D9).
- **R40.** **The Daily reset block.** A switch labelled **Start fresh each day** (on = reset enabled)
  and a select labelled **New day starts at** with 13 options, `12am`, `1am`, … `11am`, `12pm` (D3).
  Under them one quiet line: on, "Your day plans start fresh at <hour>."; off, "Your day
  plans carry over to the next day." While the switch is off the select is disabled and keeps its
  value. *(spec default S4, S15 for the copy and the disabled select.)*
- **R41.** **Saving.** Every change saves (`setDayPlanReset` with both `enabled` and `hour`),
  optimistically; saves go one after another, and the last change made is what is stored. A failed
  save reverts the block to the last saved setting and says quietly "Couldn't save. Try again." A
  `404` follows FS-02JBZ R70. The client switches on `code`, never on `detail` (ADR-0004).
- **R42.** **After a save.** The returned settings replace the card's (both cogs read the same
  settings), the cache is written and the rollover timer re-armed. When the new setting gives a
  different plan date, the card reads both plans again, at once, for it (D10). When it does not, the
  plans on screen stay (D7), with one exception: a save that turns the reset **off** while either plan
  on screen is `not_planned` reads both plans again for the same date, so the carry shows at once.
  *(spec default S14. Reason: the carry happens only at a read, and a user switching the reset off on
  an empty day expects their last plan back now.)*
- **R43.** Saving never calls `planMyDay` and never adds to My day (R5, ADR-0019).
- **R44.** `client/src/api/insights.ts` gains `setDayPlanReset(planId, enabled, hour)` over the
  generated client, throwing `ApiError` like `setDayPlanSettings`.
- **R45.** The block follows `client/docs/design-guideline.md` and the Hours row's card styling
  (`QUIET_CARD`), wraps at narrow widths (FS-49CQ2) and is keyboard operable: the switch is a
  `role="switch"` control with `aria-checked`, the select a native `<select>` styled on tokens, each
  with a visible label. No new dependency.

## User Stories

1. As a night owl, I want my day to start at 4am, so that what I do after midnight still counts for
   "today".
2. As a planner, I want the reset on at midnight by default, so that nothing changes unless I ask.
3. As a planner, I want to switch the daily reset off, so that the plan I built stays until I change
   it.
4. As a planner with the reset off, I want yesterday's ticks to come with the plan, so that what I
   already did doesn't look undone.
5. As a planner with the reset off, I want My day to carry over too, so that my hand-built list isn't
   lost overnight.
6. As a planner, I want one reset setting for both plans, so that FireIntelligence and My day are
   always on the same day.
7. As a planner, I want to change the reset from My day's cog, so that I don't have to switch views to
   find it.
8. As a planner, I want FireIntelligence's cog to keep hours and add the reset, so that every setting
   for the card is in one place.
9. As a planner, I want the setting to apply the next time the card reads, so that turning it on
   never wipes the plan I'm looking at.
10. As a planner, I want a carried plan to work like any plan, so that I can tick, add, remove and plan
    again as usual.
11. As a planner, I want Plan again on a carried plan to be free, so that carrying over never costs me
    a redraw.
12. As a planner, I want no AI call when a plan carries over, so that it is instant and costs nothing.
13. As a learner, I want carried ticks not to move my revisions, so that yesterday's work isn't counted
    twice.
14. As a learner, I want to untick a carried tick without side effects, so that I can redo it today.
15. As a planner, I want the card to roll over at my reset hour while it's open, so that I see the new
    day without reloading.
16. As a planner on a second device, I want the setting to follow me, so that both devices show the
    same day.
17. As a planner on a shared plan, I want my reset to be mine, so that a co-member's setting doesn't
    change my day.
18. As a planner, I want a failed save to say so and put the setting back, so that I know what is
    stored.
19. As a client developer, I want the setting on the day plan read, so that the card needs no extra
    request.
20. As the owner, I want carrying to be a plain copy with no model call, so that ADR-0019's budget
    sees nothing new.

## Acceptance Criteria

### Server

- [ ] Migration 000016 creates `day_plan_resets` (PK (plan_id, user_id), `reset_hour` CHECK 0–12,
      `enabled` NOT NULL) and adds `day_ticks.carried` NOT NULL DEFAULT false; its down migration
      drops both.
- [ ] `getDayPlan` / `planMyDay` for a user who never saved a reset carry `settings.resetEnabled =
      true` and `settings.resetHour = 0`, in `not_planned` and `planned` states.
- [ ] `setDayPlanReset {enabled: false, hour: 4}` returns `200` with the caller's whole
      `DayPlanSettings` (hours fields unchanged, `resetEnabled: false`, `resetHour: 4`); the next
      read carries the same; `asked` is unchanged; no row is written to `day_plans`, `day_ticks`, the
      counter or the ledger.
- [ ] `setDayPlanSettings` returns the stored reset fields alongside the hours, and never writes
      `day_plan_resets`.
- [ ] `hour` −1, 13, 24, `4.5`, a string, or a missing `enabled` / `hour` returns `422 ·
      VALIDATION_FAILED`; insights-service refuses an hour outside 0–12 with `InvalidArgument`.
- [ ] A plan the caller can't access returns `404 · NOT_FOUND`; on a shared plan one member's reset
      doesn't change another's.
- [ ] Reset on: `getDayPlan` and `getCustomDayPlan` on a key with nothing stored return `not_planned`
      and write nothing, exactly as before.
- [ ] Reset off: `getDayPlan` on a key with no generated plan, with one stored three days earlier,
      stores a copy for the key (same `source`, groups, labels, order, texts, reasons, minutes,
      revision stamps, fresh entry ids, `free_draw_used` false) and serves it `planned`; its ticked
      entries read `ticked` and are stored as carried ticks on the key's date.
- [ ] Reset off: `getCustomDayPlan` does the same for the custom kind; its response shape is
      unchanged.
- [ ] Reset off, nothing stored before the key's date: `not_planned`, nothing written.
- [ ] Reset off, a plan of that kind already stored for the key (an emptied custom plan included): no
      carry.
- [ ] Two concurrent reads of an uncarried key store one copy; both serve it; entry and tick counts
      equal the source's.
- [ ] A carry writes no ledger row and leaves the refresh counter untouched; `refreshesRemaining` is
      3; Plan again on a carried generated plan draws (the gate does not hold) and is free.
- [ ] `planMyDay`, add, remove, tick, untick and both saves never carry.
- [ ] Ticking a carried-ticked entry returns it ticked and leaves the ladder and the tick's `carried`
      mark as they were; unticking it deletes the tick and leaves the ladder as it was; ticking it
      again after that moves the ladder like any tick.
- [ ] Tick and untick through a carried entry id find the carried plan (fresh ids keep
      `FindByEntry` to one plan).
- [ ] A carry that inserts a tick moves the other kind's row's `tick_version` for the key.
- [ ] `common/errcode` is unchanged; `openapi.yaml`, `client/src/api/generated/` and the proto Go are
      regenerated, never hand-edited; `make gates` is green with no breaking finding.
- [ ] Tests pass (`make test` in insights-service and api-gateway).

### Client

- [ ] With no cache, the card reads the plain local date (on at 12am).
- [ ] With the reset on at 4am, at 2am local the card reads yesterday's date; at 4am it reads
      today's.
- [ ] With the reset off, the card reads the plain local date.
- [ ] A read whose settings change the plan date makes the card read both plans again at once for the
      new date and writes the cache; a read whose settings don't change it writes the cache only.
- [ ] The rollover timer fires at the next boundary and the card reads the new day; focus, tab switch
      and the check before a draw use the reset-aware date.
- [ ] My day's view shows the cog; it opens a settings view with only the Daily reset block.
      FireIntelligence's view and the unplanned card open Hours a day and then the Daily reset block.
- [ ] The switch and the select save on change, one save after another; a failed save reverts and
      shows "Couldn't save. Try again."; errors are matched by `code`.
- [ ] The select is disabled while the switch is off and keeps its value.
- [ ] A save that changes the plan date re-reads both plans; a save turning the reset off while a plan
      is `not_planned` re-reads; otherwise the plans on screen stay.
- [ ] No save calls `planMyDay` or adds to My day.
- [ ] Home's roll-up still reads the plain local date.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

## Edge States

| Situation | Behavior |
| --- | --- |
| Never saved a reset | On at 12am; the card reads the plain local date, as before (D2, R1). |
| Reset on at 4am, 1am local | Yesterday's plans and ticks show; a tick lands on yesterday's date (D4, R33). |
| Reset on at 4am, card open across 4am | The timer starts the new day: both plans `not_planned` (R36). |
| Reset off, new day, plans the day before | Both kinds carried: entries and ticks as left (R8–R12). |
| Reset off, nothing used for a week | Carried from the last day stored, however old (R9, S19). |
| Reset off, one kind stored yesterday, the other three days ago | Each kind carries from its own most recent day; ticks are copied per kind for its own entries' items (R9, R12). |
| Reset off, a kind never stored | `not_planned` for that kind; nothing written (R9). |
| Reset off, carried entry's item since archived or deleted | Copied, hidden by the client; a tick on it is refused (R15). |
| Reset off, carried plan with every entry hidden | `planned` with nothing visible, as for any stored plan whose items went away (FS-02JBZ R67). |
| Two tabs read the new day at once | One copy stored; both serve it (R13). |
| Plan my day races the carry | Whichever stores the key's row first wins; the other serves it (R13, FS-02JBZ R21). |
| Plan again on a carried plan | Draws (hash has another date), free, carried ticks pinned (R17). |
| Carried tick on an item whose revision is due today | The rung stays due: the carried tick completes nothing (D6, R21). The user unticks and ticks to complete it (R23; O3). |
| Untick a carried tick | Removed; ladder untouched (R22). |
| Untick, then tick again | An ordinary tick; the ladder moves (R23). |
| Reset turned off on a day with nothing stored yet | The card re-reads; each kind carries from its most recent day (R42). |
| Reset turned off at 2am with the reset at 4am | The plan date moves from yesterday to today; today carries from yesterday (R33, R42). |
| Reset turned on mid-day | Today's stored plans stay; tomorrow starts fresh (D7). |
| Reset hour moved from 12am to 11am at 10am | The plan date moves back to yesterday until 11am; yesterday's plans show (D4, R42). |
| Cache says on at 4am, server says off, at 2am | The first read is for yesterday (it may carry into yesterday if nothing was stored there), then the re-read for today carries again; harmless duplicate copy (R35). |
| Cache says off, server says on at 4am, at 2am | The first read for today is `not_planned`; the re-read for yesterday shows it (R35). |
| Second device | The read's settings update its cache; the card re-reads if the date differs (R35). |
| Shared plan | Each member has their own reset and their own carries (R1). |
| Reset hour west of UTC (e.g. US Pacific, 12pm) | The plan date is never two days behind the server's UTC date: the hour stops at 12pm, so FS-02JBZ R22's window holds for every real offset and the reset never causes `400 · BRIEF_DATE_OUT_OF_RANGE` (D3, D11; O1 resolved). |
| Save fails | Block reverts; quiet "Couldn't save. Try again." (R41). |
| Rapid changes | Saves go one after another; the last change is stored (R41). |
| Plan not accessible | `404`; the card follows FS-02JBZ R70 (R4). |
| Daylight-saving change | The boundary stays at H:00 local wall clock (R33). |
| Home roll-up, reset on at 4am, 1am local | Home reads today's date and shows no plan (rule picks), while the plan page shows yesterday's (Out). |
| Home roll-up, reset off | Its read carries the generated kind for the plain local date, the same key the plan page reads (R19, R33). |
| Plan or user deleted | The reset row and carried rows stay, the same gap as FS-02JBZ / FS-DF4ZB O3. |

## API surface

All operations are JWT-protected and routed to insights-service over gRPC, with identity from the
token, never the body. Shape failures are `422 · VALIDATION_FAILED` at the boundary; domain refusals
come from insights-service (ADR-0005). Every operation also returns `401 · UNAUTHENTICATED`,
`403 · FORBIDDEN`, `503 · SERVICE_UNAVAILABLE` and `500 · INTERNAL_ERROR` (R32); the Errors column
lists only what is specific.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| setDayPlanReset | `PUT /api/insights/day-plan/reset` | — | `planId` uuid, required · `enabled` boolean, required · `hour` int 0–12, required | `200` **DayPlanSettings** | `404 · NOT_FOUND` (plan) · `422 · VALIDATION_FAILED` (hour above 12, below 0 or not an integer, missing member, unknown member, malformed `planId`) |
| getDayPlan | unchanged | unchanged | — | **DayPlan**.`settings` gains `resetEnabled`, `resetHour`; with the reset off, may serve a carried plan | unchanged |
| planMyDay | unchanged | unchanged | unchanged | **DayPlan**.`settings` gains `resetEnabled`, `resetHour` | unchanged |
| setDayPlanSettings | unchanged | unchanged | unchanged | **DayPlanSettings** gains `resetEnabled`, `resetHour` (the stored reset) | unchanged |
| getCustomDayPlan | unchanged | unchanged | — | unchanged shape; with the reset off, may serve a carried custom plan | unchanged |
| tickDayPlanEntry · untickDayPlanEntry · addCustomDayPlanEntry · removeCustomDayPlanEntry · listDayPlanCandidates · setItemRevisions | unchanged | unchanged | unchanged | unchanged | unchanged |

**DayPlanSettings** (FS-02JBZ §Change: Hours a day) gains:

| Field | Type | Notes |
|---|---|---|
| `resetEnabled` | boolean | always present; `true` when the caller never saved a reset |
| `resetHour` | int 0–12 | always present; `0` (12am) when the caller never saved a reset; kept, unused, while `resetEnabled` is false |

`dailyMinutes` and `asked` are unchanged.

**Plane 2 (gRPC).** `insights.InsightsService` gains
`SetDayPlanReset(SetDayPlanResetRequest{plan_id, user_id, bool enabled, int32 hour}) returns
(SetDayPlanResetResponse{DayPlanSettings settings})`. `DayPlanSettings` gains `bool reset_enabled =
3` and `int32 reset_hour = 4`, always filled by the service (so proto3's zero values never stand for
"unsaved"). Existing messages are otherwise unchanged. No plan-service change.

## Out of Scope

- **Home's roll-up following the reset hour**: it keeps the plain local date in v1 (charter Out).
- **Separate settings per plan kind** (charter Out, D1).
- **Minute-level reset times** (charter Out, D3).
- **A per-user default across plans**, or a reset tied to a time zone the server stores.
- **Marking a carried plan on screen** ("carried from Tuesday") or on the wire (S11).
- **Carrying on writes** (Plan my day, add, remove, tick): only reads carry (S10).
- **Re-stamping revisions or re-checking items on carry**: the copy is verbatim (S5).
- **Completing a due revision by a carried tick** (D6).
- **Widening FS-02JBZ R22's date window** (D11; see O1).
- **Purging reset rows or carried plans on plan or user deletion**: same gap as FS-02JBZ O3.

## Spec defaults

Where the charter was silent, this FS chose. Each is cheap to change before the slice that builds it.

| # | Question | Default | Reason |
| --- | --- | --- | --- |
| S1 | What is the plan date with the reset off? | The plain local date | Nothing starts fresh, so the boundary only picks the key the carry lands under; the plain date keeps the plan page and home (which uses it) on one key |
| S2 | Table name and columns | `day_plan_resets` (plan_id, user_id, enabled, reset_hour SMALLINT CHECK 0–12); no row = default | D8's own table; the CHECK makes an out-of-range hour unrepresentable |
| S3 | `setDayPlanReset`'s path and response | `PUT /api/insights/day-plan/reset`; `200` with the whole **DayPlanSettings** | Mirrors `setDayPlanSettings`; one settings type lets the client replace its settings from either save |
| S4 | What does "off" do to the hour? | Both fields required; off keeps the hour sent; the select shows it disabled | Turning the reset back on returns to the hour the user chose |
| S5 | Is the carry a verbatim copy? | Yes: texts, reasons, minutes and revision stamps as stored; no plan-service read; gone items copied and hidden client-side | A carry is a copy, not a draw; re-checking would add a plan-service call on a read and a second rule for stamps |
| S6 | Entry ids of a copy | Fresh ids | `FindByEntry` finds a tick's plan by entry id across the user's current draws; a shared id would match yesterday's plan too |
| S7 | The copied row's `generated_at`, hash and free draw | The source's `generated_at` and hash; `free_draw_used` false | When it was drawn stays true; the hash can never match today's (date in it); D5 says the free draw stays unused |
| S8 | How is a carried tick told apart? | `day_ticks.carried` boolean | D6 needs it for the repeated-tick climb, which today runs on every tick |
| S9 | Does a carry move the other row's `tick_version`? | Yes, when it inserts a tick | A carried tick changes what the other plan shows; an in-flight redraw must lose, as for any tick |
| S10 | Do writes carry? | No, only reads | D5 says at read; the client reads before it writes |
| S11 | Is a carried plan marked on the wire? | No | Nothing in the client needs it in v1; additive later if it does |
| S12 | How is "now − H" computed? | On the local wall clock: the local date, a day earlier before H:00 | States D4's "the new day starts at H" exactly, including on daylight-saving days |
| S13 | Is there a rollover timer? | Yes, armed for the next boundary, on top of the focus / visibility / pre-draw checks | The owner's "as soon as the next day starts"; today's code has no timer (O2) |
| S14 | Which saves re-read? | A save that changes the plan date; and a save turning the reset off while a plan is `not_planned` | D10 for the first; the carry only happens at a read, for the second |
| S15 | Block copy and controls | "Start fresh each day", "New day starts at", 12am–12pm labels (D3), one quiet line per state; native switch and select | D9 named the labels; no UI library has a switch or select today |
| S16 | Cache key and fallback | `dayPlanReset:<planId>`, `{enabled, hour}`; unreadable = default | Per plan, as D10 says; default matches D2 |
| S17 | Does `setDayPlanSettings` return the reset too? | Yes | It returns the same type the client replaces its settings with |
| S18 | One migration or two? | One, 000016, for the table and the column | One charter-allowed migration; both ship together |
| S19 | How far back does a carry look? | The latest earlier stored day, however old | D5 says most recent stored day; no cutoff was asked for |

## Open items for the owner

Not decided on the owner's behalf.

- **O1. D3 × D11 conflict (a default that cannot hold everywhere). Closed: resolved by D3.** West of UTC, the server's UTC
  date runs a day ahead of the local date from (24 + offset):00 local, and with a reset hour H later
  than that the plan date runs a day behind: for local hours from (24 + offset) to H − 1 the plan
  date is two days behind the server's UTC date, and FS-02JBZ R22 refuses it
  (`400 · BRIEF_DATE_OUT_OF_RANGE`; the card shows its quiet retry). Concretely: US Pacific (UTC−8)
  with H ≥ 5pm, US Eastern (UTC−5) with H ≥ 8pm, Hawaii (UTC−10) with H ≥ 3pm. East of UTC is never
  affected, and early-morning hours (the night-owl case) are never affected. That held for the
  charter default (12am–11pm). **Resolution (coordinator decision):** the reset hour is limited to
  12am–12pm, 0–12 (D3). The conflict needs H > 24 + offset, and with H ≤ 12 and every real offset at
  UTC−12 or east of it, 24 + offset ≥ 12 ≥ H, so it never arises. R22 and D11 stay unchanged.
- **O2. There is no local-midnight timer today.** D10 says the local-midnight rollover timer becomes
  the reset-hour rollover; the client notices a new day only on focus, a tab switch or a draw. R36
  makes those checks reset-aware and adds a timer (S13). Drop the timer if the checks alone were
  meant.
- **O3. Carried ticks and due revisions.** With the reset off, an item ticked yesterday stays ticked,
  and by D6 the carried tick completes no rung, so a revision due today on that item waits until the
  user unticks and ticks it again (R23). That follows D6 as written; confirm it is the intended
  trade.
- **O4. FS-02JBZ and FS-QVWTD are amended from outside** (§Amendments), as FS-QVWTD amended FS-02JBZ.
  A reader of either alone will not see A1–A5 or B1–B3. `docs/specs/README.md`'s write-once rule
  asks for the superseding number in both; a one-line stub on each (`## Change: Daily reset →
  FS-KK5FT`) would do it if wanted.
- **O5. No ADR.** The carry is a deterministic copy of stored output with no model call, no ledger
  row and no refresh spent, so ADR-0019's clauses (which govern generation) hold; "never copies
  forward" is FS-02JBZ R14's rule, superseded here (A1). If the owner wants clause 2's "cached output
  for the key, or an empty state" to name the carry explicitly, that is a one-clause amendment, not a
  new decision.

## Change: Keep the same to-dos, and an hour dropdown that drops down
Status: work-order
Date: 2026-12-10

Two asks from the owner after FS-KK5FT shipped (PR #81). First, a toggle for whether the daily reset
removes the to-dos or keeps them and only resets their progress, "so people can stay on the same
daily loops till satisfied". Second, the **New day starts at** control: "the drop down should drop
down, shouldn't break like this". On macOS the native `<select>` (R45) pops its menu over itself
instead of below, and its chevron crowds the pill's right border.

This change adds **Keep to-dos** to the daily reset: with the reset on and keep on, a new day starts
with the same entries as the last stored day, every one unticked. It reuses the carry forward
(R8–R19) minus the day ticks. It also replaces the native select with an in-app dropdown that opens
below its trigger.

Terms: **Keep to-dos** is added to `services/insights-service/CONTEXT.md` and `client/CONTEXT.md`
under the Daily reset terms (C9). The server stores it as `keep_entries`; the wire calls it
`keepTodos` / `resetKeepTodos`.

### Decisions and why

Each decision below was pre-answered by the owner's charter for this run (`reset-keep`) and is
marked **(charter default)** with its reason. Where the charter was silent this section chose, marked
**(spec default)** and listed in §Spec defaults (this change), each cheap to change before the slice
that builds it. Nothing was run through challenge-me (not challenged).

- **C1. Keep to-dos is part of the Daily reset.** (charter default) One more field per (user, plan),
  shared by both day plans, as the reset already is (D1). *Reason:* one setting, both cogs.
- **C2. Default off.** (charter default) The reset starts fresh, as today. *Reason:* nobody sees a
  change in behaviour.
- **C3. Reset on, keep on: carry entries, not ticks.** (charter default) A read of a key with no plan
  of its kind copies the kind's latest earlier stored plan's entries under the carry rules (fresh ids,
  free draw unused, no model call), but not its day ticks. Progress resets; to-dos stay. *Reason:*
  reuse the carry, minus ticks.
- **C4. Reset off ignores keep.** (charter default) Off already carries to-dos and progress. The value
  is stored and kept while off, and the UI shows it disabled, like the hour. *Reason:* mirrors S4.
- **C5. Saving keep never carries and never changes today.** (charter default) It takes effect at
  the next day's first read. *Reason:* R16 holds. (See O6 for a read of an empty kind today.)
- **C6. Storage and contract.** (charter default) `keep_entries BOOLEAN NOT NULL DEFAULT false` on
  `day_plan_resets` in migration 000017, a constant default with no table rewrite. Proto: a new
  field on `SetDayPlanResetRequest` and on `DayPlanSettings`. Gateway: an optional `keepTodos` in the
  PUT body, defaulting to false, and `resetKeepTodos` on the settings response. *Reason:* an additive
  contract.
- **C7. The switch and its line.** (charter default) A second switch, **Keep the same to-dos**, in the
  reset block under the hour. Its quiet line, with the reset on and keep on: "Your to-dos stay; their
  progress resets at <hour>." The other two lines are as now.
- **C8. The dropdown.** (charter default) The native `<select>` becomes an in-app dropdown: a trigger
  button with room for its chevron, nothing touching the border, and a listbox that opens **below**
  the trigger and scrolls past about 6 rows. It takes the keyboard (arrows, Home/End, Enter/Space,
  Escape), closes on an outside click and is disabled while the reset is off. No new dependency. It
  follows `ItemActions`' menu pattern for outside-click and Escape. *Reason:* the native macOS select
  pops over itself and its chevron crowds the border.
- **C9. Glossary.** (charter default) "Keep to-dos" goes into the client and insights `CONTEXT.md`
  under Daily reset.

**Bounds.** (charter) No new endpoint: `PUT /api/insights/day-plan/reset` and `SetDayPlanReset` are
extended additively. No model call anywhere (ADR-0019). The carry stays read-triggered only. The
reset-off behaviour does not change. No new npm dependency.

**Out.** (charter) Home's roll-up following the reset hour, the hours stepper, and FireIntelligence's
drawing.

**What this supersedes.** Six requirements change and are restated below:

- R8's "with the reset on … the read is as before" now holds only while keep is off (R50).
- R3's operation and R25's body gain keep (R48, R58).
- R6's and R28's `DayPlanSettings` gain `resetKeepTodos` (R49, R59).
- R40's block gains a switch and a third line (R62, R63).
- R41's and R44's save carries all three fields (R64).
- R45's "a native `<select>` styled on tokens" is replaced by R67–R72.

R12 and R14 still hold for the reset-off carry and do not apply to the keep carry (R51). Everything
else stands: R1–R2, R4–R5, R7, R9–R11, R13, R15–R24, R26–R27, R29–R39, R42–R43, D1–D11, the
Amendments and S1–S19.

### Requirements

#### The setting (insights-service)

- **R46.** **Keep to-dos** is a third field of the daily reset, `keep` (boolean), per (user, plan) and
  shared by both kinds of day plan (C1). A user who never saved one has keep **off** (C2), so
  `DefaultReset` is on, hour 0, keep false. The value is stored and returned whether the reset is on or
  off (C4). On a shared plan each member has their own (R1).
- **R47.** **Migration 000017** adds `keep_entries BOOLEAN NOT NULL DEFAULT false` to
  `day_plan_resets` (C6). It uses a constant default, so the table is not rewritten and every existing
  row reads false. The down migration drops the column; plans carried under keep stay as ordinary
  rows. In `dayplan`, `Reset` gains `Keep`, and `resetRow`, `DayPlanReset` and `SaveDayPlanReset`
  (`settings_repository.go`) read and upsert `keep_entries` with the other two columns.
- **R48.** *(supersedes R3's arguments)* **`SetDayPlanReset`** (plan, user, enabled, hour, keep)
  saves all three fields, replacing the whole earlier setting. It returns the caller's whole
  **DayPlanSettings**, keep included. keep is optional on both planes, and absent means false (C6;
  proto3's zero value, and the gateway's default, R58). R4's hour check and plan access are
  unchanged. R5 holds for keep: saving it makes no model call, no draw and no carry, and writes
  nothing but the `day_plan_resets` row (C5).
- **R49.** *(extends R6)* Every response that carries **DayPlanSettings** carries keep too:
  `getDayPlan`, `planMyDay`, `setDayPlanSettings` and `setDayPlanReset`. With no row it is false.
  `getCustomDayPlan`'s response is unchanged (D8).

#### Keep carry (insights-service)

- **R50.** *(supersedes R8's "with the reset on … the read is as before" while keep is on)* **When.**
  A read of a key with no plan of the read's kind stored carries forward (`getDayPlan` for the
  generated kind, `getCustomDayPlan` for the custom kind) when either:
  - the caller's stored reset is **off**: the **full carry**, entries and ticks, as R8–R14; or
  - the reset is **on** and keep is **on**: the **keep carry**, entries only (C3).

  With the reset on and keep off, the read is as before: `not_planned`, nothing written. With the
  reset off, keep is ignored (C4). Only the stored setting decides, as R8 says. Seam:
  `Service.carries` (`carry.go`) answers which carry the read makes, if any, instead of a boolean, and
  `findCarried` / `findCarriedCustom` pass the answer on.
- **R51.** **The keep carry is the full carry without ticks.** R9's source, R10's row (the source's
  kind, `source`, `generated_at` and hash, a new `draw_id`, `free_draw_used = false`, `tick_version =
  0`), R11's verbatim entries with fresh ids, R13's once-per-key insert and R15's nothing-else all
  hold unchanged. It copies **no day ticks**, so R12 does not apply and no carried tick is written. It
  never moves the other row's `tick_version`, because R14 moves it only when a tick lands. Seam:
  `Repository.CarryForward` (`carry_repository.go`) takes whether to copy ticks; without them it
  skips both the lock on the other row and the tick copy. *(C3.)*
- **R52.** **Progress resets.** A keep-carried entry reads `ticked` only if the key's date already
  holds a day tick on its item, for example one ticked earlier that day through the other kind's
  plan (day ticks are per item and date and shared, FS-QVWTD D8). Otherwise it reads unticked. A tick
  on a keep-carried entry is an **ordinary tick**: it moves the revision ladder as FS-02JBZ R42–R43
  say, a repeat climbs as FS-02JBZ R27 says, and an untick undoes it as FS-02JBZ R29 / R46 say. R21–R22
  never apply, because there is no carried tick. *(spec default S23.)*
- **R53.** **Only reads carry** (R16, C5). `planMyDay`, `addCustomDayPlanEntry`,
  `removeCustomDayPlanEntry`, `tickDayPlanEntry`, `untickDayPlanEntry`, `setItemRevisions` and both
  setting saves never carry, whichever carry the setting would allow. A keep save never touches a
  stored plan, today's included.
- **R54.** **A keep-carried plan is an ordinary stored plan of its key** (R17, R18). For the generated
  kind: the rule gate never holds on it, so Plan again draws, and that draw is the key's free draw.
  Only entries ticked today are pinned (FS-02JBZ R12), so a redraw before any tick replaces every
  entry. For the custom kind: adds go up to 20 and removes close the gap. Nothing on the wire marks
  it.
- **R55.** **Gone and done items, as the existing carry** (R15, S5). The keep carry neither re-checks
  items nor reads plan-service. An entry whose item is now archived or deleted is copied, hidden by the
  client (FS-02JBZ R67, FS-QVWTD R44), and a tick on it is refused with `400 ·
  DAY_PLAN_ENTRY_NOT_TICKABLE` (FS-02JBZ R26). An entry whose item is done is copied as well:
  FireIntelligence's row shows it completed and tickable (FS-02JBZ R67), and My day's row ignores
  `done` (FS-QVWTD R43). Revision stamps are copied verbatim (S5; see O9).
- **R56.** **Home's roll-up.** Home reads `getDayPlan` for the plain local date (R19, R37). With the
  reset on and keep on, its read makes the keep carry for that date like any read. It never reads the
  custom kind. *(spec default S20; see O7.)*
- **R57.** Down migration and rollback: dropping `keep_entries` turns every keep back to off. Plans
  carried under keep stay as ordinary rows (R47).

#### Gateway and contract

- **R58.** *(supersedes R25's body)* **`setDayPlanReset`**'s body gains **`keepTodos`**, a boolean
  that is **optional** and defaults to false (C6). `planId`, `enabled` and `hour` stay required. A
  body without `keepTodos` saves keep off. A `keepTodos` that is not a boolean is `422 ·
  VALIDATION_FAILED` (ADR-0005). The operation's description (R26) adds what keep does with the reset
  on, that the reset off ignores it, and that saving it never carries. Seam: `SetDayPlanResetRequest`
  in `services/api-gateway/internal/insights/typed_day_plan.go`, and `DayPlanService.SetDayPlanReset`
  gains the field.
- **R59.** *(extends R28)* **DayPlanSettings** gains **`resetKeepTodos`** (boolean). It is always
  present, with no `omitempty`, and false when the caller never saved one. This is additive.
- **R60.** *(extends R29)* In `insights.proto`, `SetDayPlanResetRequest` gains `bool keep_todos = 5`
  and `DayPlanSettings` gains `bool reset_keep_todos = 5`, which the service always fills. These are
  additions only. The gateway adapter (`internal/gateway/insights/client.go`) sends `keep_todos` and
  reads `reset_keep_todos`; its nil-settings default (`ResetEnabled: true`) leaves keep false. The
  insights handler passes `req.GetKeepTodos()` to `SetDayPlanReset` and `toPBSettings` fills the new
  field. *(spec default S21 for the names.)*
- **R61.** There is no new endpoint, no new error code and no plan-service change (Bounds).
  `openapi.yaml`, `client/src/api/generated/` and the Go under `common/api/proto` are regenerated
  together, never hand-edited. `make gates` is green and oasdiff reports no breaking change: an
  optional request member and a response member are both additive.

#### Client: Keep the same to-dos

- **R62.** The Daily reset block gains a switch labelled **Keep the same to-dos**, under **New day
  starts at** (C7). On means keep. It is a `role="switch"` control with `aria-checked` and a visible
  label, styled like **Start fresh each day**. While **Start fresh each day** is off, it is disabled,
  dimmed like the hour's label, and keeps its value (C4). It is in the block in both cogs (R39).
- **R63.** *(supersedes R40's line)* The block's quiet line:
  - reset on, keep on: "Your to-dos stay; their progress resets at <hour>."
  - reset on, keep off: "Your day plans start fresh at <hour>."
  - reset off, keep either way: "Your day plans carry over to the next day."

  (C7.)
- **R64.** *(supersedes R41's and R44's fields)* Every change to any of the three controls saves all
  three, `setDayPlanReset(planId, enabled, hour, keep)`, through the same queue (R41): optimistic, one
  save after another, the last change stored. A failed save reverts with "Couldn't save. Try again."
  The block never sends a save without `keepTodos`, because an absent one would store keep off (R58).
  `client/src/api/insights.ts`'s `setDayPlanReset` gains `keep`. `DailyReset` (`lib/dayPlan.ts`) gains
  `keep`, and `resetOf` reads `resetKeepTodos`.
- **R65.** **After a keep save** (C5). The returned settings replace the card's, as R42 says. keep
  never changes the plan date or the rollover boundary (R33, R36), so a save that changes only keep
  never re-reads and never re-arms the timer. The plans on screen stay, even when one is
  `not_planned`. R42's re-read when the reset is turned off while a plan is `not_planned` is
  unchanged and keys on `enabled` alone. *(spec default S24.)*
- **R66.** **The cache** (R34). A cached `dayPlanReset:<planId>` value with or without `keep` parses,
  so one written before this change stays valid. The plan date, the timer and the re-read decision
  (R33, R35, R36) never read `keep`. The block shows keep from the read's settings. *(spec default
  S27.)*

#### Client: the hour dropdown

- **R67.** *(supersedes R45's native `<select>`)* **The trigger.** **New day starts at** is an in-app
  dropdown (C8). The trigger is a `<button>` showing the current hour's label (`resetHourLabel`) and a
  chevron. It is padded so neither the text nor the chevron touches its border on any side, and it is
  sized to its longest label so it doesn't change width between hours. It is labelled by the visible
  "New day starts at" text (`aria-labelledby`) and carries `aria-haspopup="listbox"` and
  `aria-expanded`.
- **R68.** **The list.** A `role="listbox"` of 13 `role="option"` rows, `12am` to `12pm` (D3),
  opens **below** the trigger. It is aligned to the trigger's left edge and at least as wide as the
  trigger. It never covers the trigger and is drawn over what follows it in the card, not clipped by
  it. It shows about six rows and scrolls past that. The selected hour is marked (`aria-selected` plus
  a visible mark per `client/docs/design-guideline.md`) and scrolled into view when the list opens.
- **R69.** **Keyboard and pointer.**
  - On the trigger, Enter, Space, ArrowDown and ArrowUp open the list with the selected hour active.
  - In the list, ArrowUp and ArrowDown move the active row and stop at the ends; Home and End go to the
    first and last row; Enter and Space choose the active row and close.
  - Escape closes without changing anything; Tab closes and moves focus on.
  - The active row is announced through `aria-activedescendant`, and focus returns to the trigger
    after a choice or Escape.
  - A click on a row chooses it. A `mousedown` outside both the trigger and the list closes it, as in
    `ItemActions`: `document` `mousedown` and `keydown` listeners that exist only while the list is
    open, with `contains()` checks against both refs.

  *(spec default S26 for no wrap and no type-ahead.)*
- **R70.** Choosing a different hour saves (R64) and closes. Choosing the hour already selected only
  closes.
- **R71.** **Disabled.** While **Start fresh each day** is off, the trigger is a disabled button showing
  the kept hour, dimmed like its label, and it cannot open. Turning the reset off while the list is
  open closes it (C4, C8).
- **R72.** The block keeps `QUIET_CARD`, tokens and `client/docs/design-guideline.md`. It wraps at
  narrow widths (FS-49CQ2), where the list still opens below its trigger, and it respects
  `motion-reduce`. No new dependency and no portal library: the list is positioned in the block's own
  layout (Bounds, C8).

### User Stories

21. As someone on a daily loop, I want my to-dos to come back each day with their ticks cleared, so
    that I can work the same list until I'm satisfied with it.
22. As a planner, I want keep off by default, so that nothing changes unless I ask.
23. As a planner, I want one keep setting for both plans, so that FireIntelligence and My day behave
    the same overnight.
24. As a planner, I want to set keep from either cog, so that I don't have to switch views to find it.
25. As a planner with the reset off, I want keep to stay as I left it but disabled, so that turning
    the reset back on brings back my choice.
26. As a planner, I want saving keep to leave today alone, so that the plan I'm looking at never
    changes under me.
27. As a planner, I want a kept plan to work like any plan, so that I can tick, add, remove and plan
    again as usual.
28. As a planner, I want Plan again on a kept FireIntelligence plan to be free, so that keeping never
    costs me a redraw.
29. As a learner, I want ticks on kept to-dos to count as ordinary ticks, so that each day's work
    moves my revisions.
30. As a planner, I want a kept to-do whose item I deleted or archived to stay hidden, so that dead
    to-dos don't come back.
31. As a planner, I want the quiet line to say what keep does, so that I know my to-dos stay and only
    their progress resets.
32. As a planner, I want a failed save to put the switches and the hour back, so that I know what is
    stored.
33. As a planner on macOS, I want the hour list to open below the control, so that it doesn't jump
    over what I clicked.
34. As a planner, I want the hour control's chevron clear of its border, so that it looks finished.
35. As a keyboard user, I want arrows, Home/End, Enter, Space and Escape to work in the hour list, so
    that I can set the hour without a mouse.
36. As a screen-reader user, I want the hour control announced as a labelled list with the chosen
    hour, so that I know what it does and what is set.
37. As the owner, I want keep to be a plain copy with no model call, so that ADR-0019's budget sees
    nothing new.
38. As a client developer, I want keep on the same settings the card already reads, so that the card
    needs no extra request.

### Acceptance Criteria

#### Server

- [ ] Migration 000017 adds `day_plan_resets.keep_entries` (NOT NULL DEFAULT false). Existing rows read
      false, and the down migration drops the column.
- [ ] `getDayPlan` / `planMyDay` for a user who never saved a reset carry `settings.resetKeepTodos =
      false` alongside `resetEnabled = true` and `resetHour = 0`.
- [ ] `setDayPlanReset {enabled: true, hour: 4, keepTodos: true}` returns `200` with `resetKeepTodos:
      true` and the next read carries the same. `setDayPlanReset` without `keepTodos` stores and returns
      false. `asked` is unchanged, and nothing is written to `day_plans`, `day_plan_entries`,
      `day_ticks`, the counter or the ledger.
- [ ] `setDayPlanSettings` returns the stored `resetKeepTodos` and never writes `day_plan_resets`.
- [ ] `keepTodos: "yes"` returns `422 · VALIDATION_FAILED`.
- [ ] Reset on, keep on: `getDayPlan` on a key with no generated plan, with one stored three days
      earlier, stores a copy with the same `source`, groups, labels, order, texts, reasons, minutes
      and revision stamps, fresh entry ids and `free_draw_used` false. It serves the copy `planned`,
      every entry unticked. No `day_ticks` row is written, and the other row's `tick_version` is
      unchanged.
- [ ] Reset on, keep on: `getCustomDayPlan` does the same for the custom kind, every entry unticked,
      with its response shape unchanged.
- [ ] Reset on, keep on, an item already ticked on the key's date through the other kind's plan: the
      keep-carried entry for it reads `ticked`.
- [ ] Reset on, keep off: `not_planned`, nothing written, exactly as before.
- [ ] Reset off, keep on: the full carry, entries and carried ticks, exactly as with keep off.
- [ ] Reset on, keep on, nothing stored before the key's date: `not_planned`, nothing written.
- [ ] Reset on, keep on, a plan of the kind already stored for the key (an emptied custom plan
      included): no carry.
- [ ] Two concurrent reads of an uncarried key under keep store one copy and serve it; its entry
      count equals the source's.
- [ ] Ticking a keep-carried entry is an ordinary tick that moves the ladder. Unticking it undoes
      that.
- [ ] `planMyDay`, add, remove, tick, untick, `setItemRevisions` and both saves never carry.
- [ ] `common/errcode` is unchanged. `openapi.yaml`, `client/src/api/generated/` and the proto Go
      are regenerated together, never hand-edited, and `make gates` is green with no breaking
      finding.
- [ ] Tests pass (`make test` in insights-service and api-gateway).

#### Client

- [ ] The Daily reset block shows **Start fresh each day**, **New day starts at** and **Keep the same
      to-dos**, in that order, in both cogs.
- [ ] Keep is disabled and keeps its value while **Start fresh each day** is off. So is the hour
      trigger, which cannot open.
- [ ] The quiet line reads "Your to-dos stay; their progress resets at 4am." with the reset on at 4am
      and keep on. The other two lines are unchanged.
- [ ] Toggling keep saves `setDayPlanReset(planId, enabled, hour, true)`. Every save sends all three
      fields. A failed save reverts all three and shows "Couldn't save. Try again."
- [ ] A save that changes only keep makes no read, re-arms no timer and leaves the plans on screen,
      `not_planned` ones included.
- [ ] A cached reset without `keep` still parses, and the plan date ignores `keep`.
- [ ] The hour trigger shows the hour's label and a chevron with padding on every side. A click opens
      a listbox below the trigger with 13 options, the selected one marked and in view, about six rows
      tall and scrolling.
- [ ] Keyboard: Enter, Space and the arrows open it. Arrows move and stop at the ends, Home and End
      jump, Enter and Space choose and close, and Escape closes with no save. Focus returns to the
      trigger.
- [ ] A click outside the trigger and the list closes it with no save. Choosing the current hour
      closes it with no save, and choosing another saves once.
- [ ] `aria-haspopup`, `aria-expanded`, `aria-labelledby`, `role="listbox"` / `role="option"`,
      `aria-selected` and `aria-activedescendant` are present and correct.
- [ ] No new dependency in `client/package.json`.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`).

### Edge States

| Situation | Behavior |
| --- | --- |
| Never saved a reset | On at 12am, keep off: a new day starts fresh, as before (C2, R46). |
| Reset on, keep on, new day, plans the day before | Each kind carries its entries with fresh ids, every one unticked (R50–R52). |
| Reset on, keep on, nothing earlier to carry | `not_planned` for that kind; nothing written (R51, R9). |
| Reset on, keep on, one kind stored yesterday, the other a week ago | Each kind carries from its own most recent day (R51, R9, S19). |
| Reset on, keep on, the last stored custom plan was emptied | The copy is a stored custom plan with no entries: My day shows its empty state, and the user adds to it (R51, FS-QVWTD S3). |
| Keep toggled on while the reset is off | Stored and shown disabled; the reset-off full carry still copies entries and ticks (C4, R50). |
| Reset turned on with keep already on | Today's plans stay (D7); the next day keep-carries, ticks cleared (R50). |
| Reset turned off with keep on | The full carry from the next read, as before (R42, R50); keep is kept. |
| Keep turned on mid-day, both kinds already stored today | Nothing changes today; the next day's first read keep-carries (C5, R53, R65). |
| Keep turned on mid-day, a kind not stored today | The save doesn't re-read (R65). A later read of today's still-empty key (focus, tab switch, reload) keep-carries it, because the read decides from the stored setting (R50; O6). |
| Keep turned off mid-day | Today's plans stay; the next day starts fresh (D7, R65). |
| Reset on at 4am with keep on, card open across 4am | The timer starts the new day; each kind keep-carries, unticked (R36, R50). |
| Kept entry's item since archived or deleted | Copied and hidden by the client; a tick on it is refused `400 · DAY_PLAN_ENTRY_NOT_TICKABLE` (R55). |
| Kept entry's item since marked done | Copied. FireIntelligence's row shows it completed and tickable (FS-02JBZ R67); My day's row is unmarked (FS-QVWTD R43); its tick is cleared like any other (R55; O8). |
| Item ticked today through the other plan before the keep carry | The kept entry reads ticked: ticks are per item and date (R52). |
| Tick a kept entry | Ordinary tick; the ladder moves (R52). |
| Untick it | Ordinary untick; the ladder's move is undone (R52). |
| Learning plan, kept entry stamped "Revision 2" | The stamp is copied verbatim and may name a rung no longer due; a tick moves the ladder as any tick (R55; O9). |
| Plan again on a kept generated plan | Draws, free; nothing is pinned unless ticked today (R54). |
| Two tabs read the new day at once | One copy stored; both serve it (R13, R51). |
| Plan my day races the keep carry | Whichever stores the key's row first wins (R13). |
| Home's roll-up, reset on at 4am and keep on, 1am local | Home reads the plain local date, the card's tomorrow, and keep-carries the generated kind there from the card's today. At 4am the card serves that copy; a redraw of the card's today between 1am and 4am doesn't follow (R56; O7). |
| Old client (or any caller) PUTs without `keepTodos` | Keep is saved off (R58). The regenerated client always sends it (R64). |
| Shared plan | Each member's keep is their own (R46). |
| Save fails | All three controls revert; "Couldn't save. Try again." (R64). |
| Rapid toggles of keep and the hour | Saves go one after another; the last change is stored (R64). |
| Hour list open, the reset switched off | List closes; trigger disabled with the kept hour (R71). |
| Hour list open, click outside | Closes, no save (R69). |
| Hour list open, Escape | Closes, no save, focus back on the trigger (R69). |
| Narrow width | The block wraps; the list still opens below its trigger (R72). |
| Cached reset from before this change | Parses; the plan date is unchanged (R66). |
| Plan not accessible | `404`; the card follows FS-02JBZ R70 (R48). |

### API surface

All operations are JWT-protected and routed to insights-service over gRPC, with identity from the
token, never the body. Every operation also returns `401`, `403`, `503 · SERVICE_UNAVAILABLE` and
`500`, as R32 says. Only the delta from §API surface above is listed.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| setDayPlanReset | `PUT /api/insights/day-plan/reset` (unchanged) | — | gains `keepTodos` boolean, **optional**, default `false`; `planId`, `enabled`, `hour` unchanged and required | `200` **DayPlanSettings** (gains `resetKeepTodos`) | unchanged; `422 · VALIDATION_FAILED` also for a non-boolean `keepTodos` |
| getDayPlan | unchanged | unchanged | — | **DayPlan**.`settings` gains `resetKeepTodos`. With the reset on and keep on, may serve a keep-carried plan (entries, no ticks) | unchanged |
| getCustomDayPlan | unchanged | unchanged | — | unchanged shape. With the reset on and keep on, may serve a keep-carried custom plan | unchanged |
| planMyDay · setDayPlanSettings | unchanged | unchanged | unchanged | **DayPlanSettings** gains `resetKeepTodos` | unchanged |
| every other day plan op | unchanged | unchanged | unchanged | unchanged | unchanged |

**DayPlanSettings** gains:

| Field | Type | Notes |
|---|---|---|
| `resetKeepTodos` | boolean | Always present, `false` when the caller never saved one. Kept, and ignored, while `resetEnabled` is false. |

**Plane 2 (gRPC).** `SetDayPlanResetRequest` gains `bool keep_todos = 5`, and `DayPlanSettings`
gains `bool reset_keep_todos = 5`, which the service always fills. There is no new RPC and no
plan-service change.

### Out of Scope

- **Keep per plan kind**: one keep serves both (C1).
- **Keeping ticks with the reset on**: that is the reset off (C4).
- **A keep that also re-checks or re-stamps items**: the copy is verbatim (S5).
- **Marking a kept plan** on screen or on the wire (R18, S11).
- **Carrying on a keep save** or on any write (C5, R53).
- **Home's roll-up following the reset hour**, the hours stepper, and FireIntelligence's drawing
  (charter Out).
- **Type-ahead, wrap-around and an upward flip** in the hour list (S26).
- **A shared dropdown component** for other screens: this one serves the reset block only.

### Spec defaults (this change)

| # | Question | Default | Reason |
| --- | --- | --- | --- |
| S20 | Does home's read make the keep carry? | Yes, like any read of the generated kind | The server can't tell readers apart, and a reader flag would be a new parameter (Bounds); home already carries with the reset off (R19) |
| S21 | Names | Storage `keep_entries` (C6); domain `Reset.Keep`; proto `keep_todos = 5` / `reset_keep_todos = 5`; wire `keepTodos` / `resetKeepTodos` (C6) | C6 named the column and the wire; proto follows the wire, with the `reset_` prefix the other settings fields use |
| S22 | `keepTodos` absent on the PUT | Saves keep off | C6's default; the client always sends it (R64) |
| S23 | Does a tick already on the key's date show on a kept entry? | Yes | Ticks are per (user, plan, item, date) and shared; hiding one would be a second rule |
| S24 | Does a keep save ever re-read? | No, not even with a plan `not_planned` | C5: saving keep never changes today; S14's re-read is for turning the reset off |
| S25 | Keep switch while the reset is off | Disabled, keeps its value | C4, like the hour (S4) |
| S26 | List behaviours C8 left open | Arrows stop at the ends; no type-ahead; Tab closes; choosing the current hour doesn't save | Thirteen rows don't need type-ahead; no save without a change |
| S27 | Does `keep` enter the cache's decisions? | No; the cache tolerates it present or absent | keep never moves the plan date; old caches stay valid |

### Open items for the owner

- **O6. Keep turned on mid-day with a kind empty today.** The save never carries (C5, R53), but a
  later read of today's key that still holds nothing of a kind (a focus re-read, a tab switch, a
  reload) does make the keep carry. The read decides from the stored setting (R8, R50), and the
  server has no "since" date for keep. So C5's "takes effect at the next day's first read" holds
  exactly only for a kind already stored today. Honouring it exactly would need a date stored with
  keep; confirm the looser reading is fine.
- **O7. Home's early keep carry** (S20). Before the reset hour, home reads the plain local date,
  which is the card's tomorrow, and its read keep-carries the generated kind there. If the user redraws
  the card's today between that read and the reset hour, the redraw does not reach tomorrow. Ticks
  are not copied, so progress is unaffected. This is the reset-hour roll-up gap the charter keeps Out.
- **O8. Done items on a loop.** A to-do the user marked done ("Also mark done", FS-02JBZ R77) shows
  completed in FireIntelligence's kept row the next day (FS-02JBZ R67) though its tick was cleared;
  My day's row is unmarked (FS-QVWTD R43). Users on a daily loop should answer No to "Also mark
  done". Changing R67 for kept rows would be a change of its own.
- **O9. Revision stamps on kept entries.** Copied verbatim (S5), so a kept entry on a learning plan
  keeps its "Revision N" stamp day after day while each day's tick moves the ladder. The stamp can
  name a rung already completed.
- **O10. Glossary breadth.** C9 adds the **Keep to-dos** term only. The insights glossary's **Carry
  Forward** and the client's **carry over** still describe the carry as reset-off only, which is now
  narrower than the code. A domain-model pass can widen them.
