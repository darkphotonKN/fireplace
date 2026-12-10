---
id: I-3YT0H-4
status: done
implements: FS-3YT0H
blocked_by: [I-KP5R3-5, I-3YT0H-3]
labels: [feature]
title: "FS-3YT0H slice 4: the Drawing board item in the top bar (link, mark, plain icon)"
---
> **Amended 2026-12-11 for charter D17(c).** The board item shows a plain lucide icon (`Shapes`)
> beside its label, not a thumbnail slot; the on-device preview is dropped (I-3YT0H-5 closed
> unbuilt). The file keeps its first name ("board-chip"); FS-3YT0H now calls it the board item.

Implements FS-3YT0H §Requirements (R4, R6, R23, R27, R28)

## What to Build

The way to `/board` from every page. Supersedes I-KP5R3-13.

- New `BoardButton` (beside `HomeButton`, which it mirrors): a `Link` to `/board`, accessible name
  "Drawing board", `aria-current="page"` on `/board` only. It renders lucide **`Shapes`**
  (`aria-hidden`, 16px, `strokeWidth={1.5}`) and the "Drawing board" label. **No thumbnail, no
  image, no preview slot**, and nothing that reads, requests or stores board data (R4, R27).
- `LayoutContent`'s right group becomes Home, `BoardButton`, theme, account (R6).
- Below `sm` the label is read but not shown (`sr-only`, as `HomeButton`'s is today) and the icon
  stays (R28). 40×40 minimum tap target below md, `md:h-8` from md (FS-49CQ2 R17). The whole bar
  fits 375px: menu, logo, Home icon, board icon, theme, account (R23).
- It is a link in the top bar, so a tap with the drawer open closes the drawer (FS-49CQ2 R8,
  `closeOnLinkTap`).
- Look: this slice uses `HomeButton`'s current classes for rest, hover and the marked state
  (`text-primary` on `/board`) and `FOCUS_RING`. C3's words-not-buttons look and the coral dot
  under the current word (R26) are I-3YT0H-7's, applied to Home and this item together.

## Acceptance Criteria

- [ ] The item links `/board`, is named "Drawing board", sits after Home, and is `aria-current`
      only on `/board`.
- [ ] It renders the `Shapes` icon with stroke 1.5 and no `img`, thumbnail or preview element, on
      every route including `/board`.
- [ ] It makes no request of any kind (spy on the board API module) and touches no storage.
- [ ] Below `sm` the label is `sr-only` and the icon shows; the accessible name is still
      "Drawing board".
- [ ] At 375px nothing in the top bar overflows or wraps (a layout test or a measured check in
      the PR).
- [ ] Drawer open → tap the item → drawer closes.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- I-KP5R3-5 (the `/board` route exists; until then the item would lead to a 404)
- I-3YT0H-3 (same file, `LayoutContent.tsx`; serial)

## Expected files

- `client/src/components/BoardButton.tsx` + `client/src/components/BoardButton.test.tsx` (new)
- `client/src/components/LayoutContent.tsx` + `client/src/components/LayoutContent.test.tsx`

Regenerates contract: no. Touches no in-flight file and none of I-KP5R3-2's files.
`LayoutContent.tsx` is also in I-KP5R3-5, I-3YT0H-3, I-3YT0H-6 and I-3YT0H-7: serial.

## Spec Reference

FS-3YT0H §Requirements R4, R6, R23, R27, R28; §Decisions N2, N7, N18; §User Stories 5–7, 15, 23,
26, 27; §Acceptance Criteria "Top bar", "Collapsed and narrow", the board-icon line of
"Presentation"; §Edge States (never drew, drawer open tap).

## TDD Approach

- RED: render `BoardButton` at `/board`; expect a link named "Drawing board" to `/board` with
  `aria-current="page"` and no `img` inside it.
- GREEN: a `Link` with `Shapes` and the label, `aria-current` from `usePathname`.
