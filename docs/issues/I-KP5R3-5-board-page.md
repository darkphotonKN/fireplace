---
id: I-KP5R3-5
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-2, I-KP5R3-4]
labels: [feature]
title: "FS-KP5R3 slice 5: the board page at /board, under the top bar beside the rail, autosaved, with conflicts, the size hold and New board"
---
Implements FS-KP5R3 §Requirements (R12, R13, R19–R24), §Decisions (G10–G12, G22, G23)

## What to Build

A signed-in user opens `/board` by its address and sketches. The drawing is saved as they go and
is still there next time. The way in is FS-3YT0H's board item (I-3YT0H-4; slice 13 is superseded).
Save to plan and the link's presentation are slice 14 (unblocked by the owner's pick, D16).

> **Amended 2026-12-11 for charter D15 (FS-KP5R3 R19 as amended):** `/board` keeps the top bar
> and, at docked widths, the sidebar's slim rail. There is **no bare-chrome branch**. The rail
> rule and the floating panel are I-3YT0H-6's; this slice only makes `/board`'s main full-bleed.

- **Route:** `client/src/app/board/page.tsx` renders a `BoardPage` that fills everything below
  the top bar and beside the sidebar (R19 as amended). `LayoutContent` gets a `/board` branch for
  **main only**: no padding and no `max-w-7xl`, so the editor fills the area. The top bar and the
  dock render as on every route. Signed-out visitors go through the same guard as other private
  routes.
- **`client/src/api/board.ts`**: a wrapper over the generated client (`getDrawingBoard`,
  `putDrawingBoard`, `deleteDrawingBoard`). No hand-written types. Branch on `code` only.
- **`client/src/drawing/useDrawingAutosave.ts`**: the save loop both hosts share (slice 12 reuses
  it). Debounce 800 ms, save at once on `visibilitychange` → hidden, one save in flight with the
  next from the returned version, skip an unchanged document (G12). It measures the body before
  sending: over 2 MiB, the status is "Too large to save" and it holds (G23). Statuses: Saving… /
  Saved / Couldn't save · Try again / Too large to save. A 409 opens the conflict state (R22:
  Load theirs / Keep mine) and holds autosave. `flush()` for in-app navigation. It arms the
  browser's own leave prompt while a change is unsaved (G22). The save function and the conflict
  reload are injected, so the hook knows no endpoint.
- **Load (R20):** inert canvas + loading line, then `DrawingEditor` with the parsed document. A
  failed load shows "Couldn't load your board" + Try again, and the editor never mounts. An
  unreadable document shows "This drawing can't be opened" and never autosaves (R4).
- **New board (R23, G10):** confirm ("Start a new board? This drawing isn't saved to a plan.")
  only when the board has shapes and either `link` is null or `link.boardVersion !==
  version`. Then DELETE, an empty canvas, and the next save from version 0.

## Acceptance Criteria

- [ ] `/board` shows the editor filling the area under the top bar and beside the dock, with
      the top bar and dock present. Signed-out → sign-in.
- [ ] Drawing, then waiting 800 ms → PUT with the loaded version. Reload shows the drawing.
- [ ] Hook tests: debounce, one in flight, unchanged skipped, hidden-tab flush, too-large hold
      and release, 409 → conflict, Load theirs and Keep mine, failed save → retry on next
      change.
- [ ] Load failure and unreadable document states per R20/R4. No PUT is ever sent in either.
- [ ] New board confirms per G10 (tested with link null, link current, link stale), then
      DELETE and an empty canvas.
- [ ] In-app navigation flushes first. A failed flush stops it with "Couldn't save your changes"
      + Leave anyway.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-2 (DrawingEditor)
- I-KP5R3-4 (board endpoints and generated types)

## Expected files

- `client/src/app/board/page.tsx` (new)
- `client/src/drawing/BoardPage.tsx` + test (new)
- `client/src/drawing/useDrawingAutosave.ts` + test (new)
- `client/src/api/board.ts` + test (new)
- `client/src/components/LayoutContent.tsx` (+ test)

Regenerates contract: no (consumes slice 4's). Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R4, R12–R13, R19–R24; §Decisions G10–G12, G22–G23; §User Stories 1–3,
10–11, 33; §Acceptance Criteria "Board (client)"; §Edge States board rows.
