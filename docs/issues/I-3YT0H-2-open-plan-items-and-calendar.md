---
id: I-3YT0H-2
status: done
implements: FS-3YT0H
blocked_by: [I-3YT0H-1]
labels: [feature]
title: "[DROPPED by owner, D17b] FS-3YT0H slice 2: the open plan unfolds into Items and Calendar in the sidebar"
---
> **DROPPED by the owner, closed without building (2026-12-11).** Charter D17(b): there are no
> Items or Calendar rows under the open plan. FS-3YT0H R9 now says no plan row unfolds, R10 is
> removed, and R11 keeps today's current-plan matching (no mark on milestone, note or calendar
> pages). A plan's calendar stays reachable from the plan page's Schedule card. Nothing was built
> for this slice. `status: done` here means closed, not built. Do not develop this issue.

> (Historical, before D17) The issue as first written:

Implements FS-3YT0H §Requirements (R9–R12, R22, R24)

## What to Build

The plan whose page, milestone page, note page or calendar is showing is the **open plan**. Its
row in `PlansPanel` is marked and shows two sub-rows; no other row does.

- Derive the open plan from the route: `/plan/<id>`, `/plan/<id>/m/…`, `/plan/<id>/n/…`
  (pathname) and `/calendar?planId=<id>` (search param). Put the rule in one small pure function
  (e.g. `openPlanFrom(pathname, search)` returning `{ planId, place: 'items' | 'calendar' } |
  null`) so it is tested apart from the panel. Today's `pathname.split('/plan/')[1]` marks
  nothing on milestone and note pages; this replaces it.
- **Items** → `/plan/<id>`, `aria-current="page"` on the plan, milestone and note routes.
  **Calendar** → `/calendar?planId=<id>`, `aria-current="page"` there. The plan row carries
  `aria-current="true"` and keeps today's coral mark on all of them.
- Reading the search param in the shell: `useSearchParams` in a client component under the root
  layout needs a `<Suspense>` boundary for `npm run build`; keep the fallback the unmarked panel.
- Collapsed: nothing new on the rail; a peek shows the sub-rows (R22). The drawer shows them too
  and a tap closes it (R24).
- Presentation pending (R25): today's tokens, no icons beyond what lucide already provides if
  any are used at all; no new token.

## Acceptance Criteria

- [ ] `openPlanFrom` table test: plan, milestone, note, calendar with and without `planId`, `/`,
      `/myplans`, `/board`, `/plans/<id>` (legacy route: null).
- [ ] On each open-plan route only that plan shows Items and Calendar; the right one is
      `aria-current="page"`; the row is marked.
- [ ] Filtered out by All/Projects/Learning, the open plan's row and sub-rows are hidden.
- [ ] Dock, peek and drawer all show the sub-rows; a drawer tap closes the drawer.
- [ ] `npm test`, `npm run lint`, `npm run build` pass (the build catches a missing Suspense).

## Blocked By

- I-3YT0H-1 (same file, `PlansPanel.tsx`; serial)

## Expected files

- `client/src/components/PlansPanel.tsx` + `PlansPanel.test.tsx`
- `client/src/lib/openPlan.ts` + `client/src/lib/openPlan.test.ts` (new)
- possibly `client/src/components/Sidebar.tsx` / `PlansDrawer.tsx` (Suspense wrapper only)

Regenerates contract: no. Touches no in-flight file and none of I-KP5R3-2's files.

## Spec Reference

FS-3YT0H §Requirements R9–R12, R22, R24; §Decisions N3, N8, N14; §User Stories 12–14, 22, 24,
26–27; §Acceptance Criteria "Sidebar"; §Edge States (filtered out, list not loaded, calendar
without `planId`).
