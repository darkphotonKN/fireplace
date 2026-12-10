---
id: I-3YT0H-3
status: done
implements: FS-3YT0H
blocked_by: []
labels: [feature]
title: "FS-3YT0H slice 3: the logo and title are brand only, Home is the one way home"
---
Implements FS-3YT0H §Requirements (R2, R3, R7)

## What to Build

Today the logo and `HomeButton` both link `/`. The logo stops linking.

- In `LayoutContent`'s top bar, the `Link href="/"` around `Logo` and the `h1` becomes a plain
  element: not a link, not focusable. The `h1` "Fireplace" stays (read but not shown below `sm`,
  FS-49CQ2 R16 minus "still linking home"). Its left position and the `md:pl-2.5` centring over
  the rail are unchanged (FS-S6WVY R14).
- `HomeButton` is unchanged (links `/`, `aria-current` on `/` only); update its doc comment, which
  says "the title links home too".
- No top-bar link points at `/myplans`, a plan or a calendar (R7): assert it.
- `Header.tsx` is dead code; leave it (FS-3YT0H Out of Scope).

## Acceptance Criteria

- [ ] The top bar contains no link around the logo or title; tabbing from the menu button (below
      md) goes straight to Home.
- [ ] Home is the only top-bar link to `/`.
- [ ] `LayoutContent.test.tsx`: any test that clicked the logo to go home is rewritten to Home.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None.

## Expected files

- `client/src/components/LayoutContent.tsx` + `LayoutContent.test.tsx`
- `client/src/components/HomeButton.tsx` (comment only)

Regenerates contract: no. Touches no in-flight file and none of I-KP5R3-2's files.
`LayoutContent.tsx` is also in I-KP5R3-5, I-3YT0H-4 and I-3YT0H-6: serial.

## Spec Reference

FS-3YT0H §Requirements R2, R3, R7; §Decisions N4; §User Stories 4, 17; §Acceptance Criteria
"Top bar"; §Edge States (drawer open, tap Home).
