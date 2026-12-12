---
id: I-Y3QMN-10
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-2, I-Y3QMN-4]
labels: [feature]
title: "FS-Y3QMN slice 10: the Day plan card shows and respects today's free plans"
---
Implements FS-Y3QMN §Requirements (R35)

## What to Build

The Day plan card reads `limit`/`used` for `day_plan_generations_per_day` (Plan my day) and
`custom_day_plan_generations_per_day` (Order my day). With a numeric limit it shows how many are
left today; at zero, or on `429 · ALLOWANCE_EXHAUSTED`, those two buttons are disabled with "Today's
free plans are used · sign up free for more" and the stored day plan stays on screen. Build it
myself, ticks, skips and settings stay usable. After a successful draw or order, entitlements are
refreshed so the count is right. Unlimited shows nothing new. Insights' own limit codes keep their
existing handling.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the Day plan card row.
- [ ] A member (null limits) sees the card exactly as today.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-2 (the gateway counts), I-Y3QMN-4 (entitlements)

## Spec Reference
FS-Y3QMN §Requirements R35; User Stories 5–9; D6.

## TDD Approach
- RED: limit 2, used 2 → Plan my day disabled with the line; Build it myself enabled.
- GREEN: read the hook in the card.

Files expected to touch:
- `client/src/components/DayPlanSection.tsx` (+ test)
- `client/src/components/OrderMyDay.tsx` (+ test)
- `client/src/components/useDayPlans.ts` (+ test)
