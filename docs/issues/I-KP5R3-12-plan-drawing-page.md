---
id: I-KP5R3-12
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-3, I-KP5R3-5, I-KP5R3-8]
labels: [feature]
title: "FS-KP5R3 slice 12: the plan drawing page at /plan/<planId>/d/<itemId>, full screen, autosaved with a thumbnail every save"
---
Implements FS-KP5R3 §Requirements (R49–R54), §Decisions (G11, G12, G14, G15, G22)

## What to Build

A plan's owner or member opens a drawing by its address and edits it full screen. Every save
stores a fresh thumbnail. How a plan's items lead here is slice 15 (unblocked by the owner's
pick, D16, and still behind its issue blockers). The save-to-plan confirmation's action is Open
(slice 14, FS-KP5R3 R32), which goes to the plan at the copy, `/plan/<planId>#drawing-<itemId>`
(G32), not to this page.

This page reads no board link. Its "Clipped from your board" line (R74) is slice 15's, and it
learns the viewer's link from `GET /api/board/link` (`getBoardLink`, slice 9), never from `GET
/api/board` (G31, R75).

- **Route:** `client/src/app/plan/[planId]/d/[itemId]/page.tsx` renders a `PlanDrawingPage` full
  screen, covering the plan blocks and the sidebar (R51). Either the plan layout gets a bare
  branch for `/d/` (preferred: it then fetches no plan blocks) or the page renders as a fixed
  full-viewport layer. Pick one and say why in the PR.
- **`client/src/api/drawings.ts`**: wrappers over the generated `getPlanDrawing` and
  `putPlanDrawing`. Branch on `code` only.
- **Load (R52, G14):** a missing, archived, non-drawing or other-plan item, an unreachable plan, or
  a non-uuid id → "This drawing isn't here" + Back to the plan. Network or 5xx → "Couldn't load
  this drawing" + Try again. An unreadable document → R4.
- **Chrome (R53, G15):** **Back to ‹plan›** (always `/plan/<planId>`; the plan name from the plans
  list, "Back to plan" if unknown), the title (click to rename through the existing item update:
  Enter or blur saves, Esc cancels, empty refused), the save status.
- **Saving (R49, R54):** `useDrawingAutosave` from slice 5 with a save function that calls
  `makeThumbnail` (slice 3) and sends `{document, version, thumbnail}`. A thumbnail failure is
  "Couldn't save · Try again". Conflict: "Someone else changed this drawing." with Load theirs /
  Keep mine. A 404 on save → "This drawing was deleted" + Back, with the drawing read-only on
  screen. Leaving per G22.

## Acceptance Criteria

- [ ] The owner and a member open and edit the drawing. Edits autosave with a thumbnail in every
      PUT body.
- [ ] Every not-here case and the load failure render as G14 says. No PUT is sent from them.
- [ ] Back always goes to `/plan/<planId>`. The title rename saves through the item update and
      shows the new title.
- [ ] 409 → conflict choices. 404 on save → deleted state, read-only. Too large → hold.
- [ ] Moving `/plan/<id>` → `/plan/<id>/d/<item>` → back doesn't refetch the plan's blocks if the
      layout branch is used. Otherwise say so in the PR.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-3 (thumbnail maker)
- I-KP5R3-5 (`useDrawingAutosave`, and `LayoutContent`'s full-bleed `/board` main branch)
- I-KP5R3-8 (plan drawing endpoints and generated types)

## Expected files

- `client/src/app/plan/[planId]/d/[itemId]/page.tsx` (new)
- `client/src/drawing/PlanDrawingPage.tsx` + test (new)
- `client/src/api/drawings.ts` + test (new)
- `client/src/app/plan/[planId]/layout.tsx` (+ `layout.test.tsx`) and/or
  `client/src/components/LayoutContent.tsx`

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R49–R54; §Decisions G11–G12, G14–G15, G22; §User Stories 24–26, 34;
§Acceptance Criteria "Plan drawing page and readings"; §Edge States plan-drawing rows; charter
default D7.
