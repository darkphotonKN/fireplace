---
id: I-KP5R3-47
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-46, I-KP5R3-43, I-KP5R3-44]
labels: [feature]
title: "FS-KP5R3 slice 47: \"Create drawing\" in a milestone or note card's menu makes a blank drawing, clips it to the end of that card's margin and opens it"
---
Implements FS-KP5R3 §Change: Create a drawing from a card (§Requirements R221–R223, R226–R230, §Acceptance Criteria, §Edge States)

## What to Build

- **API wrapper:** `createPlanDrawing(planId, {title, document, thumbnail})` in
  `client/src/api/drawings.ts` over the generated op from slice 46, typed from
  `components["schemas"]` (no hand-edited generated code).
- **Menu item** (R221, R222): `ItemActions` gains an optional `onCreateDrawing`, drawn as
  "Create drawing" (lucide `PenLine`) straight after Duplicate; dropped for a drawing as the other
  extras are (R58). Gated with `MembersOnly` on `drawing_save_to_plan`: disabled with "Members only
  · sign up free" for a role without it, never calling. Update `menuHeightGuess`'s row count.
  Passed by `ChecklistGrid.tsx` for live top-level long-term milestone and note cards (grid and
  narrow fold) and by `Todo.tsx` for top-level live milestone and note list rows; never for
  drawings, steps, daily or archived items, or the milestone and note pages.
- **Create flow in `Todo.tsx`** (R223, R226–R229): one at a time per plan page. Title "Drawing for
  ‹itemName›" cut to 200 code points, trailing whitespace trimmed; document `drawingDocument([])`;
  thumbnail `makeThumbnail([])` (a `ThumbnailError` → toast "Couldn't create the drawing. Please
  try again.", nothing sent). On 201: add the item last, then, unless the card's row is the last
  row, `commitOrder` with slice 43's end-of-row helper; on its failure the order is put back and
  the toast reads "Created ‹drawing›, but couldn't put it beside ‹card›. It's at the end of the
  plan." Then `router.push('/plan/<planId>/d/<itemId>')`, and on a successful placement slice 44's
  "Clipped ‹drawing› to ‹card›" toast. On refusal: nothing navigates, the list is unchanged; `403 ·
  FEATURE_NOT_IN_ROLE` toasts its code message and refreshes entitlements; anything else toasts
  "Couldn't create the drawing. Please try again." Switch on `code`, never `detail`.
- **Board unchanged** (R230): no change to the board, the save dialog or the clip note; the new
  drawing wears no clip.

## Acceptance Criteria

- [ ] Milestone card, note card, narrow-fold card and top-level list row show "Create drawing"
      after Duplicate; a drawing, a step, an archived item and the milestone/note pages don't.
- [ ] A guest sees it disabled with "Members only · sign up free"; no request is sent.
- [ ] One POST with title "Drawing for ‹card›", the blank v3 document and a blank thumbnail; a
      250-character card title sends 200 characters.
- [ ] On 201: one reorder placing it after the card's last drawing (none when the card's row is
      last), then `/plan/<planId>/d/<itemId>` opens with "Clipped ‹drawing› to ‹card›".
- [ ] Failed reorder: drawing stays last, R226's toast, the page still opens.
- [ ] Refused create: nothing opens, the list is unchanged, R229's toast; a 403 refreshes
      entitlements.
- [ ] A second choice while one is in flight sends nothing.
- [ ] Save to plan, Update the clip and the clip note unchanged (existing tests pass).
- [ ] Tests: `components/ItemActions.test.tsx`, `components/Todo.drawings.test.tsx`,
      `api/drawings.test.ts`, `components/ChecklistGrid.test.tsx`; `npm test`, `npm run lint`,
      `npm run build` pass.

## Blocked By

I-KP5R3-46 (the generated `createPlanDrawing`), I-KP5R3-43 (the end-of-row placement helper),
I-KP5R3-44 (the clip toast words)

## Spec Reference

FS-KP5R3 §Change: Create a drawing from a card: R221, R222, R223, R226, R227, R228, R229, R230;
uses R211's placement and R215's toast from §Change: Margin drags that land, and a margin toggle.

Files expected: `client/src/api/drawings.ts`, `client/src/api/drawings.test.ts`,
`client/src/components/ItemActions.tsx`, `client/src/components/ItemActions.test.tsx`,
`client/src/components/ChecklistGrid.tsx`, `client/src/components/ChecklistGrid.test.tsx`,
`client/src/components/Todo.tsx`, `client/src/components/Todo.drawings.test.tsx`.

## TDD Approach

- RED: `ItemActions.test.tsx`: a milestone with `onCreateDrawing` shows "Create drawing" after
  Duplicate; a drawing given the same handler doesn't.
- GREEN: the menu row; then the flow in `Todo.drawings.test.tsx` with a mocked
  `createPlanDrawing` and `reorderChecklistItems`, asserting the POST body, the reorder ids and
  the push.
