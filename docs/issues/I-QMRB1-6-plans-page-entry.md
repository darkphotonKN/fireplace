---
id: I-QMRB1-6
status: done
implements: FS-QMRB1
blocked_by: [I-QMRB1-3]
labels: [feature]
title: "FS-QMRB1 slice 6: Customize layout from the plans page, landing in edit mode on the last-opened plan"
---
Implements FS-QMRB1 §Requirements (R34–R36)

## What to Build

`/myplans` gets a **Customize layout** link that opens the last-opened plan straight into edit
mode.

**Last-opened plan (R35).** `client/src/lib/lastOpenedPlan.ts`: `recordLastOpenedPlan(id)` and
`readLastOpenedPlan()` over the `localStorage` key `lastOpenedPlanId`, swallowing blocked-storage
failures the way `usePlanSwitch` does. The plan layout calls `recordLastOpenedPlan(planId)` once
`getPlan` succeeds, never on a 404.

**The link (R34).** In `client/src/app/myplans/page.tsx`, once the plan list has loaded and holds
at least one plan, show **Customize layout** linking to `/plan/<id>?edit=1`. `id` is the stored
id if it's in the list, else the plan with the latest `updatedAt`. There's no link while loading,
after a failure, or with no plans. While search results are showing, still pick from the full
list (`allPlans`).

**`?edit=1` (R36).** In `client/src/app/plan/[planId]/layout.tsx`, read `edit` from the search
params. When the layout read is `ready`, turn edit mode on. Once the read settles, either way,
remove the param with `router.replace` (no history entry). A failed read doesn't open edit mode.

Files expected to touch:
- `client/src/lib/lastOpenedPlan.ts`, `client/src/lib/lastOpenedPlan.test.ts` (new)
- `client/src/app/myplans/page.tsx`, `client/src/app/myplans/page.test.tsx`
- `client/src/app/plan/[planId]/layout.tsx`, `client/src/app/plan/[planId]/layout.test.tsx`

## Acceptance Criteria

- [ ] Opening a plan records its id; a 404 plan page doesn't.
- [ ] `/myplans` links to `/plan/<lastOpenedPlanId>?edit=1` when that id is in the list.
- [ ] With no stored id, a stored id not in the list, or blocked storage, it links to the plan with the latest `updatedAt`.
- [ ] There's no link with no plans, while loading, or after the list fails.
- [ ] `?edit=1` opens edit mode once the layout is ready, and the param is removed without a history entry.
- [ ] `?edit=1` with a failed read opens nothing and still removes the param; on a 404 plan the "This plan isn't here" page shows.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-QMRB1-3 (edit mode to land in).

## Spec Reference

FS-QMRB1 §Requirements R34–R36; §Acceptance Criteria › Client: plans page; §Edge States
(`?edit=1` on a 404 plan, `?edit=1` while the read fails, stale `lastOpenedPlanId`, blocked
storage). User stories 14, 15.

## TDD Approach

- RED: in `myplans/page.test.tsx`, with a stored id not in the list, the link points at the plan
  with the latest `updatedAt`.
- GREEN: `lastOpenedPlan.ts` and the link. Then the `?edit=1` handling in the layout test.
