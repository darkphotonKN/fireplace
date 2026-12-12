---
id: I-Y3QMN-9
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-4]
labels: [feature]
title: "FS-Y3QMN slice 9: Recommended videos unchooseable without the feature"
---
Implements FS-Y3QMN §Requirements (R34), §Edge States (guest's stored layout shows videos)

## What to Build

With `video_recommendations` off, the plan layout treats `videos` as hidden whatever the stored
layout says (a pure helper in `lib/planLayout.ts`, e.g. the effective layout for a set of
features), so `PlanLayoutView` never mounts Recommended videos and nothing calls
`getSuggestedVideos`. Edit mode's chooser (`EditBar`'s hidden list) lists **Recommended videos**
disabled with "Members only · sign up free", with no Show button and no drag grip. A save from edit
mode stores `videos` hidden. With the feature on, nothing changes.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the Recommended videos row (stored layout showing videos
  included).
- [ ] The helper is unit-tested: feature off moves `videos` to hidden; on returns the layout
  unchanged; the result always passes `isValid`.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-4

## Spec Reference
FS-Y3QMN §Requirements R34; User Story 13; D12; FS-QMRB1 (layout, chooser).

## TDD Approach
- RED: `DEFAULT_LAYOUT` with videos off → `videos` in hidden, no row holds it.
- GREEN: the helper; then `EditBar`'s disabled entry.

Files expected to touch:
- `client/src/lib/planLayout.ts` (+ test)
- `client/src/components/planLayout/usePlanLayout.ts` (+ test)
- `client/src/components/planLayout/EditBar.tsx` (+ test)
- `client/src/components/planLayout/PlanLayoutView.test.tsx`
- `client/src/app/plan/[planId]/layout.tsx` (+ `layout.test.tsx`)
