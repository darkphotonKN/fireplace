---
id: I-3YT0H-5
status: done
implements: FS-3YT0H
blocked_by: [I-KP5R3-3, I-KP5R3-5, I-3YT0H-4]
labels: [feature]
title: "[DROPPED by owner, D17c] FS-3YT0H slice 5: the board page keeps a device preview, and the chip shows it"
---
> **DROPPED by the owner, closed without building (2026-12-11).** Charter D17(c): the top bar's
> Drawing board item shows a plain icon (lucide `Shapes`, FS-3YT0H R27) instead of a sketch
> thumbnail, and the on-device board preview is dropped entirely. FS-3YT0H R13–R17 are removed.
> Nothing was built for this slice (no `boardPreview.ts`, no `useBoardPreview`, no `AuthContext`
> change). `status: done` here means closed, not built. Do not develop this issue.

> (Historical, before D17) The issue as first written:

Implements FS-3YT0H §Requirements (R13–R17)

## What to Build

The chip shows a small preview of the sketch without ever reading the board document.

- New `client/src/lib/boardPreview.ts`: read, write and clear one `localStorage` entry holding
  `{ userId, image }` (the thumbnail maker's base64 and type). Reads tolerate throwing storage and
  ignore an entry for another `userId` (R15, R16). A subscribe helper over the `storage` event for
  other tabs (R17), the same shape as `lib/sidebarState.ts`.
- The board page (`BoardPage`, from I-KP5R3-5) refreshes it with `makeThumbnail` (I-KP5R3-3)
  after a successful save, at most once per 10 s, and once on unmount if a save landed after the
  last refresh. New board writes the empty board. Failed, held ("Too large to save") and
  conflicted saves don't touch it (R14). Prefer a hook the page calls (e.g.
  `useBoardPreview(drawing, lastSavedVersion)`) so `BoardPage` gains a line, not logic.
- `BoardChip` renders the stored image when there is one for this account, else the empty board.
- Sign-out removes the entry: `AuthContext.signOut` calls `clearBoardPreview()` (R16).
- FS-KP5R3 R49 is unchanged: nothing is sent to the server.

## Acceptance Criteria

- [ ] `boardPreview` tests: round trip, another account's entry ignored, throwing storage reads
      as none and writes are dropped, `storage` event notifies.
- [ ] Hook tests (fake timers): save → preview; second save within 10 s → no re-render; unmount
      after a newer save → refresh; failed / too-large / 409 → unchanged; New board → empty.
- [ ] The chip shows the stored image for this account and the empty board otherwise, and makes
      no board request on any route.
- [ ] Sign-out clears the entry.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-3 (`makeThumbnail`)
- I-KP5R3-5 (`BoardPage` and its save loop)
- I-3YT0H-4 (`BoardChip`)

## Expected files

- `client/src/lib/boardPreview.ts` + `boardPreview.test.ts` (new)
- `client/src/drawing/useBoardPreview.ts` + test (new), and `client/src/drawing/BoardPage.tsx`
  (one call). **Overlap:** `client/src/drawing/**` is I-KP5R3-2's area while it runs; this slice
  is behind I-KP5R3-3 and -5, which are behind -2, so it can't collide unless the order is broken.
- `client/src/components/BoardChip.tsx` + test
- `client/src/context/AuthContext.tsx` (+ test if one exists)

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-3YT0H §Requirements R13–R17; §Decisions N9–N12; §User Stories 6–9, 28; §Acceptance Criteria
"Chip preview"; §Edge States (preview rows).
