# FS-9UZD3: Day entries follow their to-do

> Status: shipped · SPECIFICATION.md: none (a change across shipped capabilities; stubs `## Change: Day entries follow their to-do → FS-9UZD3` in FS-02JBZ, FS-QVWTD and FS-BQ6GA) · Amends: FS-02JBZ (R74's dismiss stays; R77's nudge widened), FS-QVWTD (§Change: My day keeps its own state, R42 and R44's unarchive row), FS-BQ6GA (R48) · Related ADRs: docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md, docs/adr/0002-contract-planes-code-first-openapi.md

## Summary

A day entry is its own thing: it has its own day tick, it starts fresh each day, and the to-do's
`done` never strikes it. But it is about a to-do, so it should follow that to-do where that
matters. A rename shows on the entry. **Done for good** offers to take the entry off today's
plan. Archiving or deleting the to-do asks first and then takes its entries off today's plan,
rather than leaving them hidden in storage. The plan's list also tells the Day plan card when an
item changes, so the card stops showing an old copy until the tab is refocused.

## Background: what was wrong (2026-12-20)

Reproduced with failing tests before this FS was written:

- The plan's middle card (`Todo`) announced only a created task (FS-02JBZ R77's nudge). A rename,
  a done, an archive or a delete saved without a word, so the Day plan card kept its own copy of
  the items until the tab lost and regained focus.
- My day rows showed the text the to-do had when it was added (§Change: My day keeps its own
  state, R42, decision C1). C1 fixed a real leak, the to-do's `done` striking a My day row, but
  it made the text a snapshot as well, and only the `done` needed to be.
- Done for good ticked the entry and marked the item done, and the entry stayed on the plan
  (FS-BQ6GA R48). FireIntelligence's entries had no remove at all, only a dismiss that a reload
  undoes (FS-02JBZ R74, S18).
- An archived or deleted to-do's entries were hidden, never removed. Unarchiving brought them
  back, and a deleted to-do's entries stayed in insights-service for good.
- A rename typed in a checklist row saved only on the Save button; Enter did nothing.

## Decisions and why

The owner raised this in the thread of 2026-12-20 and left the approach to this FS. D1–D3 restate
what the owner asked for. D4–D9 are this FS's choices, each marked **(spec default)** with its
reason.

- **D1. A day entry shows its to-do's current title.** Its state (the day tick, the fresh start
  each day, the to-do's `done` never marking it) stays its own. *Owner.*
- **D2. Done for good asks before removing.** The press already says the to-do is finished, so
  it says that first and then asks whether to take the entry off today's plan. *Owner.*
- **D3. Archiving or deleting a to-do on today's plan asks first, then removes its entries.**
  *Owner.*
- **D4. The Done for good ask is inline and quiet, like "Also mark done?"** (FS-02JBZ D4: never a
  modal). Remove and Keep, and it goes away on its own. **(spec default)** *Reason: the user is
  moving through a queue, and a modal would stop them at every press.*
- **D5. The archive and delete ask is a confirmation dialog, shown only when today's plan holds
  the to-do or one of its steps.** **(spec default)** *Reason: the action starts in the list, far
  from the card, and it cannot be undone from the card. Asking every time would put a dialog on
  every archive.*
- **D6. FireIntelligence gets a real remove.** It deletes the entry from the current draw and
  closes the gap, as My day's remove does. **(spec default)** *Reason: a dismiss that a reload
  undoes is not "off today's plan"; one meaning of remove for both plans.*
- **D7. Steps count.** Deleting a milestone deletes its steps (plan-service cascades), and
  archiving one puts its steps out of view, so the entries looked up are those whose item, or
  whose new step's parent, is the to-do or one of its descendants. **(spec default)**
- **D8. Only the caller's own day plans.** On a shared plan, other members' entries stay hidden
  by existence as before (FS-QVWTD R44). **(spec default)** *Reason: each member's day plan is
  their own, and the client can only act as the caller.*
- **D9. A failed look-up never blocks the archive or delete.** It goes ahead as before, and the
  entries stay hidden by existence. **(spec default)** *Reason: an insights outage must not lock
  the plan's list.*

## Requirements

### Client: the plan's list tells the card

- **R1.** Every write from the plan's middle card that changes what a day entry shows announces
  the plan's items changed once it lands (FS-02JBZ R77's nudge): a rename, a done or an undone,
  an archive, an unarchive and a delete. A failed write announces nothing.
- **R2.** On that announce the Day plan card re-reads both of today's day plans and the items,
  quietly, under the same guards as its other quiet reads (a newer read or a new day drops it).
  Its own announcements still skip it.
- **R3.** In a checklist row's rename field, Enter saves and Escape cancels, as Save and Cancel
  do. Tab keeps nesting the row (FS-0007).

### Client: My day shows the live title

- **R4.** *(supersedes FS-QVWTD R42)* A My day row shows its to-do's current description. The
  row's accessible names and the "Also mark '<item>' done?" ask use it too. FS-QVWTD R43 stands:
  the to-do's `done` never strikes, greys or ticks a My day row.

### Client: Done for good asks

- **R5.** Once Done for good has landed (the tick held, and the item's done set or already set),
  the Focus region shows one inline line under the current to-do: "'<text>' is done for good.
  Remove it from today's plan too?", with **Remove** and **Keep**. One ask at most: a later Done
  for good replaces it. It goes on Keep, on any other action on the card, or by itself after 8
  seconds, as the "Also mark done?" ask does (FS-02JBZ R77). No ask when the tick or the done
  failed.
- **R6.** Remove takes the entry out of the plan it was pressed in, optimistically. On My day it
  is FS-QVWTD's remove. On FireIntelligence it is `removeDayPlanEntry`: the entry leaves the
  groups at once, and a group left empty goes with it. On a failure the entry goes back and the
  card says so; a 404 means it is already gone, and the card quietly re-reads. The day tick stays
  stored on the item (FS-QVWTD D7), but the entry no longer counts in the day's progress.

### Client: archive and delete ask first

- **R7.** Before an archive or a delete in the plan's list or on a milestone's page, the client
  looks up the caller's entries about the to-do on today's two plans, as D7 defines them. It
  reads `getDayPlan` and `getCustomDayPlan` for the plan's current plan date, the one the Day
  plan card would show (FS-KK5FT's cached daily reset). These are reads only, with no model
  call (ADR-0019). If neither plan holds one, the archive or delete runs as it did before.
- **R8.** When one or more are found, a confirmation shows instead. Archive: "Archive
  '<name>'?" / "It's on today's plan, so archiving it also takes it off there." / Cancel ·
  Archive. Delete: "Delete '<name>'?" / "This can't be undone, and it also comes off today's
  plan." / Cancel · Delete. Cancel changes nothing.
- **R9.** On confirm the archive or delete runs as before. Once it succeeds, each entry found is
  removed (R6's calls, a 404 counting as done), and the client announces the plan's items
  changed (R1). When the archive or delete fails, nothing is removed. A failed remove is logged,
  and its entry stays hidden by existence (FS-QVWTD R44).
- **R10.** *(supersedes FS-QVWTD's Edge States row "Item unarchived")* Unarchiving a to-do
  brings back none of its removed entries.
- **R11.** If the look-up fails, the archive or delete runs as before, with no ask (D9).

### Server: removing a FireIntelligence entry (insights-service, gateway)

- **R12.** `RemoveDayPlanEntry` deletes entry `id` from the caller's current generated day plan
  for its key, then moves every later entry up one, in one transaction holding that plan's row
  lock, as FS-QVWTD R12 does for a custom plan. It writes no tick, no ladder, no counter, no
  ledger, and makes no model call. Day ticks are not touched (FS-QVWTD D7). The plan's row
  stays, emptied or not. A group with no entries left is not served.
- **R13.** The entry is found as a tick finds it, through the caller's current draws, and the
  date rule applies to its plan date. Plan access is checked through plan-service as the caller
  (ADR-0015). An entry that is not in the caller's current generated plan (unknown, another
  user's, a custom entry, or one a redraw replaced) is `404 · NOT_FOUND`. A date outside the
  window is `400 · BRIEF_DATE_OUT_OF_RANGE`.
- **R14.** The gateway serves it as `removeDayPlanEntry`, in the entitlements catalog's "day
  plan" group beside `skipDayPlanEntry`, with identity from the token (ADR-0001). A malformed id
  is `422 · VALIDATION_FAILED`. `openapi.yaml` and `client/src/api/generated/` are regenerated
  together, never hand-edited, and `make gates` is green.

## User Stories

1. As a planner, I want a renamed to-do to show its new name in My day, so that today's list
   isn't talking about something that no longer exists.
2. As a planner, I want a rename to show on FireIntelligence's entry without refocusing the tab,
   so that the page agrees with itself.
3. As a planner, I want ticking a to-do done in the list to show on FireIntelligence's entry at
   once, so that I can see what's finished.
4. As a planner, I want Done for good to offer to take the to-do off today's plan, so that a
   finished thing doesn't sit in my day.
5. As a planner, I want to keep a finished to-do on today's plan when I want to, so that I can
   still see what I got done today.
6. As a planner, I want the offer to go away on its own if I ignore it, so that it never gets in
   the way of the next to-do.
7. As a planner, I want Remove to work on FireIntelligence's plan as well as on My day, so that
   both plans mean the same thing by it.
8. As a planner, I want to be told before archiving a to-do that's on today's plan that it will
   come off there too, so that nothing vanishes from my day without warning.
9. As a planner, I want the same warning before a delete, so that I know what I'm losing.
10. As a planner, I want no extra dialog when the to-do isn't on today's plan, so that
    archiving stays one click.
11. As a planner, I want archiving a milestone to take its steps' entries off today's plan too,
    so that nothing points at a hidden step.
12. As a planner, I want an archived to-do's entries to stay gone when I unarchive it, so that
    an unarchive doesn't rebuild a day I already changed.
13. As a planner, I want Enter to save a rename, so that renaming works like every other text
    field.
14. As a planner, I want Escape to cancel a rename, so that I can back out without reaching for
    the mouse.
15. As a planner, I want a removal that fails to come back and say so, so that I don't think it
    worked when it didn't.
16. As a planner, I want archiving to work even when the day plan can't be read, so that one
    service being down never locks my list.
17. As a member of a shared plan, I want my own day plan updated when I archive a to-do, so that
    my day stays right.
18. As a planner, I want a removed entry to leave the day's progress readout, so that the count
    matches what's on screen.

## Acceptance Criteria

### Server

- [ ] `removeDayPlanEntry` on an entry of the caller's current generated plan returns `204`. A
      later `getDayPlan` leaves it out, the remaining entries keep their order without gaps, and
      the item's day tick is still stored.
- [ ] Removing the last entry of a group leaves that group out of `getDayPlan`.
- [ ] A custom entry's id, another user's entry, an unknown id and a replaced draw's entry each
      return `404 · NOT_FOUND`. An entry dated outside the window returns
      `400 · BRIEF_DATE_OUT_OF_RANGE`.
- [ ] A malformed id returns `422 · VALIDATION_FAILED` at the gateway, with no call to
      insights-service.
- [ ] `openapi.yaml` and `client/src/api/generated/` carry `removeDayPlanEntry`, regenerated, and
      `make gates` is green with no breaking finding.

### Client

- [ ] Renaming, ticking done, archiving and deleting an item in the plan's list each announce the
      plan's items changed; a failed write announces nothing.
- [ ] After that announce, the Day plan card shows a renamed to-do's new text on its
      FireIntelligence and My day rows without a refocus.
- [ ] A My day row shows the to-do's current description, and its done still never strikes it.
- [ ] Done for good shows "'<text>' is done for good. Remove it from today's plan too?". Remove
      takes the entry off that plan (`removeCustomDayPlanEntry` on My day, `removeDayPlanEntry`
      on FireIntelligence), and Keep leaves it.
- [ ] The ask goes away after 8 seconds untouched. A failed Done for good shows no ask.
- [ ] A Remove that fails puts the entry back and says so; a 404 re-reads quietly.
- [ ] Archiving a to-do with an entry on today's plan shows the archive confirmation, and Cancel
      archives nothing. Confirming archives it and removes its entries from both plans.
- [ ] Deleting a milestone whose step is on today's plan shows the delete confirmation. Confirming
      removes that step's entry.
- [ ] Archiving a to-do on neither plan shows no confirmation.
- [ ] A failed look-up archives with no confirmation. A failed archive removes nothing.
- [ ] Enter in a rename field saves it, and Escape cancels it.
- [ ] Tests pass (`npm test`, `npm run lint`, `npm run build`; `make test` in insights-service and
      api-gateway).

## Edge States

| Situation | Behavior |
| --- | --- |
| Done for good on an item already done | Tick only (FS-BQ6GA R48), then the ask (R5). |
| Done for good on a new step not yet added | Added, ticked and done (FS-BQ6GA R49), then the ask about the new item. |
| Done for good, then Plan again before answering | The ask goes (any other action, R5); the entry went with the old draw. |
| Remove after a redraw replaced the entry | `404`; the card re-reads quietly (R6). |
| The same item on both plans, Done for good in one | Only that plan's entry is offered for removal; the other stays. |
| Archive, to-do on both plans | One confirmation; both entries are removed (R9). |
| Archive a milestone whose open step has a new-step entry under it | Counted by D7: the new step's parent is the milestone. Removed on confirm. |
| Archive while the Day plan card is on a different day than today (reset hour) | The look-up uses the card's plan date (R7), so it finds what the card shows. |
| Look-up slow | The archive waits for it. On a failure it goes ahead with no ask (R11). |
| Shared plan, another member has the to-do on their day | Their entry stays hidden by existence (D8). |
| Unarchive after a confirmed archive | No entry comes back (R10). |
| Item deleted on another device | The entry is hidden by existence until the next card read, as before. Nothing removes it. |
| Rename to an empty name | Refused as today; no announce (R1). |

No new text field; the rename's limits are unchanged.

## API surface

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| removeDayPlanEntry | `DELETE /api/insights/day-plan/entries/{id}` | `id` uuid (path) | — | `204` | `400 · BRIEF_DATE_OUT_OF_RANGE` · `404 · NOT_FOUND` (entry not in the caller's current generated plan, or plan) · `422 · VALIDATION_FAILED` (malformed id) |
| removeCustomDayPlanEntry · getDayPlan · getCustomDayPlan · tick · untick · skip | unchanged | unchanged | unchanged | unchanged | unchanged |

gRPC: `InsightsService.RemoveDayPlanEntry(RemoveDayPlanEntryRequest{entry_id, user_id})` returns
`RemoveDayPlanEntryResponse{}`, mirroring `RemoveCustomDayPlanEntry`.

## Out of Scope

- **Removing other members' entries** on a shared plan (D8).
- **A server-side cascade** from plan-service to insights-service on archive or delete. The two
  stay separate processes with no link of that kind (ADR-0009). A to-do archived from another
  device leaves its entries hidden, as before.
- **Purging entries of items deleted before this change.** They stay hidden.
- **Persisting FireIntelligence's dismiss** (FS-02JBZ S18; FS-DF4ZB's feedback). Dismiss still
  hides for the session. Remove is the new, persisted action.
- **Asking on a past day's plan.** Only today's plans are looked up.
- **Changing the stored `text` on an entry.** It stays what it was at add time (FS-QVWTD R10).
  The row just no longer shows it.

## Change: Done for good's ask waits for an answer
Status: shipped
Date: 2026-12-23

The owner pressed Done for good on a My day entry in production and it stayed, even after a
refresh. The press had worked (the tick was stored), but no remove was ever sent. The ask was one
faint line that left after 8 seconds, on the next press or on a reload; two presses came 3 seconds
apart, then a reload 4 seconds later. Once it had gone, nothing asked again, and with **Keep the
same to-dos** on (FS-KK5FT) the entry came back every morning. Client only.

**What this supersedes.** D4 (inline and quiet), all of R5, the acceptance line "The ask goes away
after 8 seconds untouched", and the Edge States row "Done for good, then Plan again before
answering". R6 stands: what Remove does, and how it fails, is unchanged. FS-02JBZ's "Also mark
done?" stays inline with its 8 seconds.

### Requirements

- **R15.** *(supersedes D4 and R5)* Once Done for good has landed (the tick held, and the item's
  done set or already set), a dialog asks: "'<text>' is done for good" / "It's checked off in your
  plan. Remove it from your day plan too?" / Keep · Remove. It stays until it is answered; Escape
  is Keep. It is the plan's shared confirmation, readable in both themes. It holds the keyboard while it is open, so Enter can't act on the to-do beneath it. No
  ask when the tick or the done failed.
- **R16.** Every Done for good that lands gets its own ask. Two that overlap are asked about one
  after the other, oldest first. An ask is dropped without an answer only when its entry has left
  the plan (a redraw, a removal elsewhere) or a new day starts. While a redraw is in flight, or on
  My day an order, the ask waits for it.

### Acceptance Criteria

- [x] Done for good opens the dialog on either plan. Remove takes the entry off the plan it was
      pressed in only, and Keep or Escape leaves it.
- [x] The dialog is still there after a minute untouched.
- [x] Two overlapping presses are each asked about, and removing both removes both.
- [x] A redraw that drops the entry drops its ask.

### Edge States

| Situation | Behavior |
| --- | --- |
| The page is reloaded with the dialog open | The ask is gone and the entry stays, ticked. My day's List still has its X. |
| Kept, with Keep the same to-dos on | The entry comes back tomorrow unticked, and Done for good asks again. |

### Out of Scope

- **Remembering an unanswered ask across a reload.**
- **Removing without asking.**
