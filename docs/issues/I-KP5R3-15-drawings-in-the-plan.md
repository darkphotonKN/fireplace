---
id: I-KP5R3-15
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-9, I-KP5R3-11, I-KP5R3-12]
labels: [feature]
title: "FS-KP5R3 slice 15: drawings in their plan's margin, the narrow fold to tiles, the Drawings filter, search, and the plan and drawing page's ways to the board"
---
Implements FS-KP5R3 §Requirements (R41, R48, R59, R67–R75), §Decisions (D16, D19, G25–G28, G30–G32)

## What to Build

Drawings appear in their plan as margin sketches (D16), replacing slice 11's skip. The plan stays
the centre: milestones and notes keep the wide column, and each drawing sits in a narrow margin
beside the item it follows in the plan's order.

- **The margin reading (R67, G26).** Applies to the All filter, the grid reading, an item area at
  least ~900px wide (the area's own width, measured by a container query or a ResizeObserver, not
  the viewport), and at least one drawing on the page. Otherwise today's card grid is untouched.
  Rows come from `lib/margin.ts` (G25): each non-drawing item's card, unchanged, in the plan
  column, and beside it a ~230px margin behind a dashed rule, holding the drawings that follow it,
  stacked. A row with drawings has a short dashed tether. The lead row has an empty plan cell. A
  header reads "Plan" and "Margin", with **"Board ↗"** linking `/board` (R73).
- **A drawing's tile (R68):** thumbnail, title and edited time (`updatedAt`), at a slight
  alternating tilt under a degree. The viewer's own linked copy (G31) wears a paper clip on its top
  edge and "from your board". The link comes from the link-only read, `GET /api/board/link`
  (`getBoardLink`, slice 9), read once per mount; the plan page never calls `GET /api/board`
  (R75). A failed link read shows no clip and no error. The tile is a real link to `/plan/<planId>/d/<itemId>`, apart from its menu (slice 11's)
  and drag handle.
- **Thumbnails (R59, R48):** the generated `getPlanDrawingThumbnail` (`parseAs: "blob"` → an object
  URL, revoked on unmount), never a rendered document. At most one fetch per drawing a grid page
  shows, `If-None-Match` on a revisit, and a quiet placeholder when one fails.
- **Order is the margin (R69, G28).** No new field. A row moves as a unit: moving a milestone or
  note (Move up/down or drag) carries the drawings that follow it. Moving a drawing moves only it:
  Move up/down steps it one place in the top-level order, and a drag into another row's margin
  places it after that row's item, at the drop point. Every move sends the full top-level
  permutation (FS-0009), building on slice 11's hidden-drawing reorder.
- **Paging (G27):** grid and list pages count non-drawing rows as today. A drawing rides on its
  row's page, and the lead row is on page 1.
- **The Drawings filter (R70):** grid = drawing tiles in today's card grid in plan order, each
  captioned "beside ‹neighbour›". List = icon, title, trailing "beside ‹neighbour›". The pill shows
  the plan's drawing count. Notes and Checklist show no drawings.
- **The list reading (R71):** each drawing is its own row indented under the item it follows, with
  the drawing icon, a muted title and "from your board" on the viewer's linked copy. No thumbnail
  fetched. Display only: no nesting.
- **The narrow fold (R72):** under ~900px of item area, each drawing becomes a tile in the card
  grid straight after the item it follows, with the same content and clip. No margin header.
- **Search (G30):** the margin reading holds. A row shows when its item or any of its drawings
  matches. Matches are washed, and a matching drawing's neighbour shows unwashed.
- **Arriving at a drawing (G32):** `/plan/<planId>#drawing-<itemId>` opens the page holding it,
  scrolls it into view and gives it a brief highlight. An unknown id leaves the plan at the top.
- **The drawing page (R74):** slice 12's bar gains "in the margin beside ‹neighbour›" (the
  neighbour links to `/plan/<planId>#drawing-<itemId>`) and, for the viewer's linked copy,
  "Clipped from your board · Open board ↗" → `/board`, the link again from `getBoardLink`, never
  `GET /api/board`. A pending or failed items read drops the line, and a failed link read drops
  only the clip part.

## Acceptance Criteria

- [ ] Sample plan (milestone, drawing, note, drawing, milestone, drawing) at a wide item area: three
      rows, each drawing beside the item before it, the header with Board ↗. A drawing first in
      order is in the lead row. A plan with no drawings renders today's grid.
- [ ] The list reading makes zero thumbnail requests. The grid makes one per visible drawing. No
      document request is made from the plan page: no `GET /api/board` and no `getPlanDrawing`;
      the viewer's link comes from `GET /api/board/link`.
- [ ] Moving a milestone carries its drawings. Moving or dragging a drawing changes only its place.
      Every reorder body is a full permutation of the top-level set.
- [ ] Paging never splits a drawing from its neighbour.
- [ ] The Drawings filter (grid and list, "beside" captions, the count), the Notes and Checklist
      filters unchanged, and search washing per G30.
- [ ] Under ~900px of item area: woven tiles in plan order, no header. The list indents drawings.
- [ ] Only the viewer's own linked copy wears the clip and "from your board". A failed
      `GET /api/board/link` shows no clip and no error.
- [ ] The `#drawing-<id>` arrival (page, scroll, highlight) and an unknown id.
- [ ] The drawing page's "in the margin beside" line and its clip back to the board.
- [ ] Clicking a tile (not its menu or handle) opens its page. It is a real link.
- [ ] Matches the variant at `lg` and below `md`.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-9 (`GET /api/board/link` and `getBoardLink`)
- I-KP5R3-11 (readers know drawings: the skip, the hidden-drawing reorder and the menu this builds on)
- I-KP5R3-12 (the page a drawing opens, which R74 extends)

## Expected files

- `client/src/components/ChecklistGrid.tsx`, `client/src/components/Todo.tsx` (+ tests). **Also
  I-KP5R3-11's files**: serialized by the blocker.
- `client/src/components/PlanMargin.tsx` + test (new: the rows, header and tether)
- `client/src/components/DrawingTile.tsx` + test (new)
- `client/src/lib/margin.ts` + test. **Shared with I-KP5R3-14**: whichever slice runs first
  creates it, the other reuses it. Run the two serially.
- `client/src/lib/paging.ts` (+ test), if row-based paging (G27) doesn't fit in `Todo.tsx`
- `client/src/lib/itemSearch.ts` (+ test)
- `client/src/api/drawings.ts` (thumbnail fetch). **I-KP5R3-12 creates it**: serialized by the
  blocker.
- `client/src/drawing/PlanDrawingPage.tsx` (+ test) for R74. **I-KP5R3-12's file**: serialized by
  the blocker.
- `client/src/test/todoHarness.tsx` (slice 11's fixtures)
- Uses, doesn't edit: `client/src/api/board.ts` (`getBoardLink`, added by I-KP5R3-9)
- Not expected: `client/src/app/plan/[planId]/layout.tsx`. The margin lives inside the item
  reading, and the 900px rule is the item area's own width. Not expected:
  `client/src/app/globals.css` (I-3YT0H-7 also edits it; serialize with it if a token is needed).

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R41, R48, R59, R67–R75; §Decisions D8, D9, D14, D16, D19, G20, G25–G28,
G30–G32; §User Stories 27–28, 32, 35–36, 39–40; §Acceptance Criteria "Plan drawing page and
readings" (the D16 rows); §Edge States margin rows.

## TDD Approach

- RED: a Todo harness test with the six-item sample plan at a wide item area, expecting three rows
  with drawings beside their neighbours and zero list-reading thumbnail requests.
- GREEN: `PlanMargin` over `lib/margin.ts` rows, then the reorder-as-a-unit, the fold and the
  filter.
