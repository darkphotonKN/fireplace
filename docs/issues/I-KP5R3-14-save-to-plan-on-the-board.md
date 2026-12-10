---
id: I-KP5R3-14
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-3, I-KP5R3-5, I-KP5R3-9]
labels: [feature]
title: "FS-KP5R3 slice 14: Save to plan on the board as margin sketches: the clip note, the dialog with its mini-map, update-or-new, refusals and the toast"
---
Implements FS-KP5R3 §Requirements (R26–R35, R64–R66, R76), §Decisions (D16, D21, G25, G29, G32, G33), §Edge States (save-to-plan and clip-note rows)

## What to Build

From the board, a user clips the sketch into a plan as a copy, updates the linked copy later, and
sees on the board which plan and which item its copy sits beside. The presentation is the owner's
pick, margin sketches (D16). The behaviour is locked (D4–D6) and doesn't change.

- **The neighbour (G25), in `client/src/lib/margin.ts`** (new, pure, shared with slice 15): given a
  plan's live top-level long-term items in order, a drawing's neighbour is the nearest earlier item
  that isn't a drawing. Drawings before any such item are the **lead row** ("at the top of the
  margin"). Also export the rows (each non-drawing item with the drawings that follow it), which
  the mini-map and slice 15 both draw.
- **The clip note (R64, G33)** in a corner of the board, a paper note with a paper-clip mark:
  - linked: "Clipped in ‹plan›" / "beside ‹neighbour›" + an out-arrow. The whole note is one link
    to `/plan/<planId>#drawing-<itemId>` (G32);
  - not linked: "Not clipped into a plan yet" / "Save to plan puts a copy in its margin", no link;
  - ahead of the copy (`version > link.boardVersion`): a third line, "Changed since you clipped it";
  - gone (the plan isn't in the plans list, or the copy isn't among that plan's live items): "The
    clip in ‹plan› is gone" / "Save to plan clips a new copy", no link.

  The plan name comes from the plans list. The neighbour comes from the linked plan's items (the
  existing items list, top-level long-term), read on load and after each save. A pending or failed
  items read drops the "beside" line only. Never an error.
- **Save to plan (R26, R65)** is enabled only while the board has shapes (G24). It opens a modal
  centred over a scrim, in two columns:
  - left: "Save to plan", the **name** (prefilled with the copy's title when linked), then, when
    linked, **"Update the clip"** with "beside ‹neighbour›, in ‹plan›" first; under it "Or clip a
    new copy into a plan. The link moves to it." (unlinked: "Clip a copy into a plan:"); then the
    plan **search** and one option per plan (owned ∪ shared, from the existing plans list): its
    name, a "member" tag when shared, and "Lands in the margin beside its last item". The linked
    plan stays in the list (R29). The variant draws neither the name nor the search. D4 locks both.
  - right: "Where it lands in ‹plan›", the mini-map, "Plan on the left, sketches in the margin.",
    **Cancel**, and the confirm: **Update** when the update is chosen, else **Clip copy**.
  - The choice starts on the update when linked, else on the first plan.
  - No plans: "You don't have a plan yet" + a link to plan creation replaces the plans and the
    map. No plan creation inside (R26).
- **The mini-map (R66, G29):** the chosen plan's non-drawing top-level items by title (notes drawn
  as notes), a filled margin slot beside an item per drawing that follows it, and the landing spot
  outlined: the linked copy's slot for an update, a ghost slot at the end for a new copy. At most
  five rows: a new copy shows the last four rows and the ghost, an update shows the copy's row with
  one row either side, and rows left out show as "…". An empty plan shows only the ghost and "This
  plan has no items yet". Its data is the chosen plan's items, read when a plan is chosen: a quiet
  placeholder while pending, and "Couldn't show this plan's margin" on failure (saving still works).
- **Saving:** flush the board autosave, then send its version (R27). A 409 means reload the board,
  and the user saves again. A new copy calls `createBoardCopy` with a thumbnail from
  `makeThumbnail` (R28). The update calls `updateBoardCopy` (R29, R30).
- **Refusals (R31):** on `DRAWING_COPY_CHANGED` / `DRAWING_COPY_GONE` the dialog stays open, the
  update option is disabled with "Edited in the plan since you saved, so it won't be overwritten.
  Clip a new copy instead." / "The clip in ‹plan› is gone. Clip a new copy instead.", and the
  choice moves to the first plan. Never retry the update.
- **The toast (R32, R33):** the dialog closes and a toast at the foot of the board reads "Clipped
  into ‹plan›'s margin" (new copy) or "Updated beside ‹neighbour›" (update), with **Open** →
  `/plan/<planId>#drawing-<itemId>` and a dismiss. A 503 after the copy: "Saved to ‹plan›, but
  the board isn't linked to it" + Open. *Round 2 (D21) replaces this with the code-driven R33
  outcomes below.*
- `client/src/api/board.ts` gains the two copy calls. Branch on `code` only.

## Acceptance Criteria

- [ ] `lib/margin.ts`: neighbour and rows for a plan ordered milestone, drawing, note, drawing,
      milestone, drawing; a drawing first in the order is in the lead row; archived items are
      skipped.
- [ ] The clip note's four states (linked, not linked, ahead, gone), its link address, and a failed
      items read dropping only the "beside" line.
- [ ] The dialog: disabled on an empty board, the no-plans state, the update option first when
      linked, the linked plan still offered for a new copy, the default choice, Update / Clip copy.
- [ ] The mini-map: the copy's slot outlined for an update, the ghost at the end for a new copy, the
      five-row bound with "…", the empty plan, the failed read.
- [ ] Flush before copy, new copy, update, both refusals (dialog stays, update disabled with the
      wording, choice on a plan), the 503 partial, and the toast's wording and Open address.
- [ ] The client branches on `code` only.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Round 2 (D21 + review)

Charter default D21 (FS-KP5R3 D21, R33, R64, R76, G33, edge rows) plus round 1's review findings.
Needs I-KP5R3-9 round 3 (the `DRAWING_COPY_UNLINKED` code, the problem's `copy` member and the
regenerated types) landed first.

- **`saveToPlan` reads R33 from the code.** On `DRAWING_COPY_UNLINKED`, take `planId` and
  `itemId` from the problem's `copy` member (`ApiError.problem.copy`, typed by the regenerated
  schema) and return `{ kind: 'unlinked', mode: 'new' | 'update', planId, itemId }`. If `copy` is
  somehow absent, fall back to the chosen plan (new) or the link (update) and Open to `/plan/<planId>`
  (new) or the linked spot (update); never guess. `SERVICE_UNAVAILABLE` is now always
  `{ kind: 'not_saved', reason: 'unavailable' }` (nothing written). Drop the re-read inference:
  `afterUnavailable`, the `before` parameter, the `listChecklists` import and the `unknown`
  outcome go, and the dialog stops passing its mini-map items as `before`. There is no "Couldn't
  tell whether it reached ‹plan›" line any more.
- **R33's wording, `SaveToPlanDialog`.** The dialog closes and the toast reads, with Open →
  `drawingSpotHref(planId, itemId)`:
  - new copy: **"Saved to ‹plan›, but not linked"**;
  - update: **"Updated the copy in ‹plan›, but the board's link wasn't advanced. Your next update
    may be refused as changed."** It must not say "not linked": the clip note still names that copy.
- **Touched-today on R33, `api/board.ts`.** `createBoardCopy` and `updateBoardCopy` stamp
  `markTouchedToday()` before throwing when the problem's code is `DRAWING_COPY_UNLINKED` (an item
  was created or written: FS-KSJFR R11 rules over R14, FS-KP5R3 R33). Every other failure still
  doesn't stamp. Update both functions' doc comments: `SERVICE_UNAVAILABLE` means nothing was
  written; `DRAWING_COPY_UNLINKED` is R33 with `copy`.
- **Surface a failed R27 reload.** On `VERSION_CONFLICT` the reload's result is reported, not
  assumed: `useDrawingAutosave`'s `loadTheirs` resolves to whether it loaded (today it swallows a
  failed read), the host's `reload` returns it, and `saveToPlan` returns `{ kind: 'stale', reloaded:
  boolean }`. Reloaded: "Your board changed in another tab and is reloaded. Save again." Not
  reloaded: "Your board changed in another tab and couldn't be reloaded here. Nothing was saved.
  Try again." The dialog stays open either way and never claims a reload that didn't happen.
- **G33 in `ClipNote`.** The gone note with no plan name reads the plan-neutral **"The clip is
  gone"**, not "The clip's plan is gone" (wrong when the plans read failed and only the copy is
  missing). "The clip in ‹plan› is gone" stays for a copy missing from a plan in the list.
  "Clipped in a plan" stays for a linked note whose plan name is unknown.
- **The stored version from the flush.** `useDrawingAutosave`'s `flush` resolves to the version it
  left stored (e.g. `{ kind: 'saved', version } | { kind: 'failed' }`), and `saveToPlan` copies
  that version. Remove `BoardPage`'s separate `storedVersion` ref and the host's `stored().version`;
  the host keeps only what the thumbnail needs (the shapes). Update the flush's other callers
  (`BoardPage`'s leave guard, `PlanDrawingPage`'s) to the new result.
- **`drawingSpotHref` test** in `client/src/lib/margin.test.ts`: `/plan/<planId>#drawing-<itemId>`.
- **The fallback lines stay as the FS edge rows now state them** (too large, plan not found,
  board not saved first, couldn't reach the plan, couldn't save; Loading your plans…, Couldn't
  load your plans · Try again, No plan matches). No wording change there beyond the above.

### Round 2 acceptance

- [ ] `DRAWING_COPY_UNLINKED` on a new copy → toast "Saved to ‹plan›, but not linked", Open →
      `/plan/<planId>#drawing-<itemId>` from `copy`; on an update → R33's update wording with the
      same Open. No re-read of the plan happens (the items list isn't called after the save).
- [ ] `SERVICE_UNAVAILABLE` → "Couldn't reach the plan. Nothing was saved. Try again.", dialog open.
- [ ] No `unknown` outcome and no "Couldn't tell whether it reached" text remain.
- [ ] `createBoardCopy` / `updateBoardCopy` stamp touched-today on `DRAWING_COPY_UNLINKED` and on
      success only (`client/src/api/touchedToday.test.ts`, `board.test.ts`).
- [ ] A 409 whose reload fails shows the not-reloaded line; one whose reload works shows the
      reloaded line.
- [ ] The clip note: plan in the list, copy missing → "The clip in ‹plan› is gone"; plan missing,
      or plans read failed with the copy missing → "The clip is gone"; plans read failed with the
      copy present → "Clipped in a plan", still a link.
- [ ] The copy names the version `flush` returned; `BoardPage` has no `storedVersion` ref.
- [ ] `margin.test.ts` pins `drawingSpotHref`.
- [ ] The client branches on `code` only. `npm test` and `npm run lint` pass (no `npm run build`
      while a dev server runs on this tree).

## Blocked By

- I-KP5R3-3 (thumbnail maker)
- I-KP5R3-5 (board page)
- I-KP5R3-9 (copy endpoints; round 2 needs its round 3: `DRAWING_COPY_UNLINKED` and `copy`)

## Expected files

Round 1:
- `client/src/lib/margin.ts` + test (new). **Shared with I-KP5R3-15**: whichever slice runs first
  creates it, the other reuses it. Run the two serially.
- `client/src/drawing/saveToPlan.ts` + test (new)
- `client/src/drawing/ClipNote.tsx` + test (new)
- `client/src/drawing/SaveToPlanDialog.tsx` + test (new)
- `client/src/drawing/PlanMiniMap.tsx` + test (new)
- `client/src/drawing/BoardPage.tsx` (+ test)
- `client/src/api/board.ts` (+ `board.test.ts`), `client/src/api/touchedToday.test.ts`
- Consumes, unchanged: the plans list and the items list (`client/src/api/checklists.ts`).
- Not expected: `client/src/app/globals.css`. Draw the clip and the note with component classes.

Round 2 (D21 + review):
- `client/src/drawing/saveToPlan.ts` + test
- `client/src/drawing/SaveToPlanDialog.tsx` + test
- `client/src/drawing/ClipNote.tsx` + test
- `client/src/drawing/BoardPage.tsx` + test
- `client/src/drawing/useDrawingAutosave.ts` + test (`flush` returns the stored version,
  `loadTheirs` reports whether it loaded). I-KP5R3-5's and -12's file, both done.
- `client/src/drawing/PlanDrawingPage.tsx` (+ test if it pins the flush result): the flush
  result's other caller. **Also I-KP5R3-15's file** (R74): run round 2 after -15 lands, or
  serialize the two.
- `client/src/api/board.ts` + `board.test.ts`, `client/src/api/touchedToday.test.ts`
- `client/src/lib/margin.test.ts` (`drawingSpotHref`). **Also I-KP5R3-15's**: serialize as above.
- Uses, doesn't edit: `client/src/api/client.ts` and `client/src/api/generated/schema.d.ts`
  (I-KP5R3-9 round 3 adds the code and `copy`).

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R26–R35, R64–R66, R76; §Decisions D4–D6, D14, D16, D21, G1–G4, G13, G24,
G25, G29, G32, G33; §User Stories 12–23, 37–38; §Acceptance Criteria "Save to plan" (the D16 rows);
§Edge States save-to-plan and clip-note rows.

## TDD Approach

- RED: `margin.test.ts`, the neighbour of each drawing in the six-item sample plan, and the lead row.
- GREEN: the pure neighbour/rows function. Then the clip note's states, then the dialog.
