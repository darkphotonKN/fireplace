---
id: I-Y3QMN-11
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-1, I-Y3QMN-2, I-Y3QMN-3, I-Y3QMN-4, I-Y3QMN-5, I-Y3QMN-6, I-Y3QMN-7, I-Y3QMN-8, I-Y3QMN-9, I-Y3QMN-10]
labels: [feature]
title: "FS-Y3QMN slice 11: verify the trial end to end on :3011 (HITL)"
---
Implements FS-Y3QMN §Acceptance Criteria, §Edge States

## What to Build

Nothing new. Run the worktree stack (client :3011, gateway :6061, plan-service :7203; migrate the
gateway DB to 000027) and walk the trial as a person would, with the owner:

1. Landing → "Try it free, no account" → lands in "My free plan" with the banner.
2. Add items, a note, a milestone; reload; they're there.
3. Plan my day twice (AI), then the third is refused with the sign-up line; Build it myself works.
4. Order my day within its allowance.
5. New plan, Share, profile editing, checklist suggestion, note summary, AI notes: members only.
6. Customize layout: Recommended videos listed disabled; never rendered; no video request in the
   network tab.
7. `/board`: draw, reload, still there; no `/api/board` request; Save to plan shows the guest
   dialog.
8. Sign up from the banner: same plan and items afterwards, the board on the server, every feature
   on, banner gone.
9. A fourth guest from the same browser/IP within the hour gets the busy message.
10. Boot with a broken `ROLE_POLICY_FILE` → the gateway refuses to start.

## Acceptance Criteria
- [ ] Every step above passes on :3011, observed by the owner.
- [ ] `make -C services/api-gateway gates` green; client `npm run build` green.

## Blocked By
I-Y3QMN-1 … I-Y3QMN-10

## Spec Reference
FS-Y3QMN §Acceptance Criteria (all), §Edge States.

Files expected to touch:
- none (verification only; fixes go back to the owning slice)
