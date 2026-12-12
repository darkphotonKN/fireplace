---
id: I-Y3QMN-6
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-4]
labels: [feature]
title: "FS-Y3QMN slice 6: the guest's local-only board and its Save to plan dialog"
---
Implements FS-Y3QMN §Requirements (R36, R37), §Edge States (abandoned local board)

## What to Build

When `drawing_board_sync` is off, `/board` is the same editor kept in `localStorage` only (one
board per browser, a `guestBoard` module with load / save / clear), with no `/api/board` call and
no clip note. When `drawing_save_to_plan` is off, Save to plan opens a guest dialog instead of
`SaveToPlanDialog`: heading "Save to plan"; it says a drawing is saved into a plan as a copy beside
its items (FS-KP5R3's wording: Save to plan clips a copy into a plan), that the free trial plan
can't hold drawings, and that signing up is free and keeps this board and unlocks saving. Buttons
**Cancel** and **Sign up, it's free** → `/auth?tab=signup`. No server call.

Members keep today's board exactly (FS-KP5R3).

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the guest `/board` row.
- [ ] A member's board still loads and autosaves through `api/board` (existing tests unchanged).
- [ ] `guestBoard` round-trips a document; a corrupt stored value loads as an empty board.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-4

## Spec Reference
FS-Y3QMN §Requirements R36, R37; User Stories 10–12; D10, D11; FS-KP5R3 R64, R65 (wording reused).

## TDD Approach
- RED: guest role → BoardPage makes no `getBoard` call and restores from `localStorage`.
- GREEN: the storage switch on `can('drawing_board_sync')`.

Files expected to touch:
- `client/src/drawing/BoardPage.tsx`, `BoardPage.test.tsx`
- `client/src/drawing/guestBoard.ts`, `guestBoard.test.ts` (new)
- `client/src/drawing/GuestSaveDialog.tsx`, `GuestSaveDialog.test.tsx` (new)
