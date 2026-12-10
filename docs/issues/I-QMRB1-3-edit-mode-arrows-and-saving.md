---
id: I-QMRB1-3
status: done
implements: FS-QMRB1
blocked_by: [I-QMRB1-2]
labels: [feature]
title: "FS-QMRB1 slice 3: Customize layout, edit mode with the arrows, Reset to default, Done and debounced saving"
---
Implements FS-QMRB1 §Requirements (R23–R27, R29–R32)

## What to Build

A planner can open edit mode from the title card, move sections and widgets with the arrows,
reset to the default and leave with Done. Every change shows at once and is saved behind it.
Hide and show come in slice 4, drag in slice 5.

**Moves in the model (R26, R27, R29).** Add pure functions to `client/src/lib/planLayout.ts`:
`moveSection(layout, id, 'up' | 'down' | 'left' | 'right')`, `moveWidget(layout, id, direction)`,
and `canMove…` predicates saying when each arrow is disabled. Every result passes `isValid`.
Follow R26 and R27 bullet by bullet, including the join positions and the end-of-page case.
Reset is `DEFAULT_LAYOUT`.

**Saving (R30, R31).** `client/src/components/planLayout/useLayoutSave.ts` applies a change to
the cached layout at once and debounces a `setPlanLayout` PUT of the whole layout by ~500 ms. It
keeps at most one PUT in flight and sends the latest layout after it settles, flushes on
`flush()` and on unmount, and exposes `saving | saved | failed | invalid`. On a failure the
layout stays; `retry()` re-sends the current one. `invalid` is chosen by
`error.code === 'VALIDATION_FAILED'` (400 or 422), never by `detail` (ADR-0004).

**Edit mode (R23–R25, R29, R32).**
- **Customize layout** on the title card in `layout.tsx`, disabled while loading and after a
  failed read (with the tooltip, R17). Edit mode lives in the plan layout's state, so it stays on
  across the plan's routes and ends when the user leaves the plan (R32).
- An edit bar under the title card (`client/src/components/planLayout/EditBar.tsx`) with **Reset
  to default**, **Done** and the save state: "Saving…", "Saved", "Couldn't save your layout." with
  Retry, and "This layout couldn't be saved." with Reset to default. Outside edit mode, a failed
  flush shows the first message as a toast through the app's existing toast.
- Dashed outlines and a handle per visible section and widget
  (`client/src/components/planLayout/BlockHandle.tsx`) with ↑ ↓ ← → buttons labelled "Move
  <name> up" and so on, disabled per the `canMove…` predicates. Focus stays on the pressed
  button. Leave room in the handle for slice 4's Hide and slice 5's grip. Content stays usable.
- Done flushes a pending save and leaves edit mode. Reset applies the default at once and saves
  it with one PUT, with no confirm; edit mode stays on. Reset calls the on-hidden action (from
  `client/src/components/widgets/registry.ts`) of each widget it hides that was showing (R22).

Files expected to touch:
- `client/src/lib/planLayout.ts`, `client/src/lib/planLayout.test.ts`
- `client/src/components/planLayout/{useLayoutSave.ts,EditBar.tsx,BlockHandle.tsx}` (new) + tests
- `client/src/components/planLayout/PlanLayoutView.tsx`
- `client/src/app/plan/[planId]/layout.tsx`, `client/src/app/plan/[planId]/layout.test.tsx`

## Acceptance Criteria

- [ ] Customize layout opens edit mode with outlines, handles and the edit bar; it's disabled while loading and after a failed read.
- [ ] The move functions have one unit test per R26 and R27 bullet, each disabled case included; every result is valid.
- [ ] A change shows at once; several within 500 ms send one PUT; a change during an in-flight PUT is sent after it settles; the last change is what's stored.
- [ ] Done leaves edit mode and flushes a pending save; unmounting the plan page flushes it too.
- [ ] Reset to default shows and saves R5 with one PUT; there's no DELETE.
- [ ] A failed save keeps the arrangement and shows "Couldn't save your layout." with Retry; Retry sends the current layout.
- [ ] A `VALIDATION_FAILED` answer shows "This layout couldn't be saved." with Reset to default, chosen by `code`.
- [ ] A Reset that hides a showing widget calls its on-hidden action once.
- [ ] Edit mode stays on across the plan's routes and ends on leaving the plan.
- [ ] Moving a section with the arrows doesn't remount it (its mount counter stays at 1).
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-QMRB1-2 (the model, the cached layout and the flat render).

## Spec Reference

FS-QMRB1 §Requirements R23–R27, R29–R32; §Acceptance Criteria › Client: edit mode (all but the
hide and hidden-list items); §Edge States (save fails, save rejected, two tabs, rapid presses,
tab closed in the debounce window, token expired, narrow screen in edit mode).
User stories 1–4, 13, 16–18, 20–22, 25, 27.

## TDD Approach

- RED: `moveWidget` ↑ on the lower widget of a two-widget stack swaps the pair; ↑ on the upper
  one moves it into the row above when that row has room, else into a new widget row just above.
- GREEN: the move functions. Then `useLayoutSave` with fake timers (coalescing, one in flight,
  flush on unmount). Then the edit-mode UI.
