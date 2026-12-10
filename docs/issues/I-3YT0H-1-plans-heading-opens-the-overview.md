---
id: I-3YT0H-1
status: done
implements: FS-3YT0H
blocked_by: []
labels: [feature]
title: "FS-3YT0H slice 1: the overview moves to the sidebar's Plans heading, and My Plans leaves the account menu"
---
Implements FS-3YT0H §Requirements (R1, R5, R8, R24 for the heading)

> **Note (2026-12-11):** the heading's look is restyled by **I-3YT0H-7** (FS-3YT0H R32, the
> "Quiet ink" pick, D17). The body below stays as the record of what this slice built.

## What to Build

All plans (`/myplans`) moves from the account menu to the sidebar, in one step so it is never
unreachable from the chrome.

- `PlansPanel`'s "Plans" title becomes one link to `/myplans`, with an "All ›" affordance inside
  the same link (N15). It carries `aria-current="page"` on `/myplans`. The dock and the narrow
  drawer both render `PlansPanel`, so both get it. A tap on it in the drawer closes the drawer
  (FS-49CQ2 R5), as a tap on a plan link already does.
- `UserProfile`'s menu loses "My Plans": Profile, then Sign out.
- Presentation is pending (R25): reuse today's tokens and the `FOCUS_RING`; the marked state uses
  the same treatment as the active plan row or `bg-muted` (no new token). Sentence-case labels
  as they are.

## Acceptance Criteria

- [ ] The heading is a single link to `/myplans` containing "Plans" and "All"; `aria-current`
      only on `/myplans`. Tested in the dock and the drawer.
- [ ] The account menu lists Profile, Sign out, and no "My Plans".
- [ ] The dock's title still sits beside the toggle (the `pl-9` indent) and the drawer's at its edge.
- [ ] Existing `Sidebar.test.tsx` / `PlansDrawer.test.tsx` expectations still hold.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None.

## Expected files

- `client/src/components/PlansPanel.tsx` + `client/src/components/PlansPanel.test.tsx` (new)
- `client/src/components/UserProfile.tsx` + `client/src/components/UserProfile.test.tsx` (new)
- possibly `client/src/components/Sidebar.test.tsx`, `client/src/components/PlansDrawer.test.tsx`

Regenerates contract: no. Touches no in-flight file and none of I-KP5R3-2's files.

## Spec Reference

FS-3YT0H §Requirements R1, R5, R8, R24; §Decisions N3, N5, N15; §User Stories 10, 11, 16, 24–27;
§Acceptance Criteria "Top bar" (menu), "Sidebar" (heading).

## TDD Approach

- RED: render `PlansPanel` at `/myplans`; expect a link named /Plans/ to `/myplans` with `aria-current="page"`.
- GREEN: wrap the title in a `Link`.
