---
id: I-3YT0H-6
status: done
implements: FS-3YT0H
blocked_by: [I-KP5R3-5]
labels: [feature]
title: "FS-3YT0H slice 6: /board keeps the top bar and the slim rail; the panel floats over the canvas"
---
Implements FS-3YT0H §Requirements (R18–R21)

## What to Build

On `/board`, at docked widths, the sidebar is its rail whatever the remembered state, and opening
it floats over the canvas. The user's remembered `sidebar` choice is never spent.

- **First paint:** `SIDEBAR_HEAD_SCRIPT` (`lib/sidebarState.ts`) paints `data-sidebar="hidden"`
  when `location.pathname` is `/board`, without reading or writing storage for that decision. The
  live mirror applies the same rule on client navigation into and out of `/board` (R18, R20), so
  leaving `/board` restores the remembered state with no write.
- **Toggle on `/board`:** `Sidebar` opens the panel as an overlay (the existing peek path,
  `data-peek` + `shadow-lg`, so the canvas doesn't reflow) and closes it on a second press,
  `Escape`, focus-out and navigation. It never calls the writer (R19). `aria-expanded` follows
  the overlay.
- Below md nothing changes: menu button and drawer (R21).
- Try to need **no `globals.css` change**: the existing `html[data-sidebar='hidden']` and
  `data-peek` rules already give the rail and the overlay. If a CSS change proves necessary,
  stop and wait for I-KP5R3-2 to finish with `globals.css` (it is editing it now).
- `/board`'s full-bleed main is I-KP5R3-5's (FS-KP5R3 R19 as amended), not this slice's.

## Acceptance Criteria

- [ ] Head script test (beside the parse cases in `sidebarState.test.ts`): `/board` with
      `sidebar=open` → `hidden`; `/` with `sidebar=open` → `open`; storage throwing → `/board`
      still `hidden`.
- [ ] On `/board`, the toggle shows and hides the overlay; storage `setItem` is never called
      for `sidebar` (spy); `Escape`, navigation and focus-out close it.
- [ ] `/board` → `/` with `sidebar=open` shows the sidebar open, no write; `/` → `/board` shows
      the rail.
- [ ] Hover peek on the `/board` rail works as elsewhere.
- [ ] Existing FS-S6WVY tests are unchanged off `/board`.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-5 (the `/board` route and its `LayoutContent` branch)

## Expected files

- `client/src/lib/sidebarState.ts` + `sidebarState.test.ts`
- `client/src/components/Sidebar.tsx` + `Sidebar.test.tsx`
- possibly `client/src/components/LayoutWrapper.tsx` (+ test) where the mirror lives
- **Not expected:** `client/src/app/globals.css` (I-KP5R3-2's in-flight file; see above)

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-3YT0H §Requirements R18–R21; §Decisions N6, N13; §User Stories 18–21; §Acceptance Criteria
"`/board`"; §Edge States (`/board` rows). FS-KP5R3 R19 (amended).
