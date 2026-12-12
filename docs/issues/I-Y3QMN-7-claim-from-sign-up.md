---
id: I-Y3QMN-7
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-4, I-Y3QMN-5, I-Y3QMN-6]
labels: [feature]
title: "FS-Y3QMN slice 7: sign up from a trial claims it, and the board comes along"
---
Implements FS-Y3QMN §Requirements (R38–R40), §Edge States (claim rows)

## What to Build

- `/auth` no longer bounces a signed-in **guest**: it shows the forms, the Sign Up tab headed so
  it's clear the trial is kept. Members are still redirected as today.
- In a guest session, Sign Up calls `claimGuest` (in `src/api/guest.ts`) instead of `signup`; on
  success store the new tokens as sign-in does, refresh entitlements, upload the local board, and go
  to the guest's plan. `409 · ALREADY_EXISTS` → "this email already has an account" with Sign in.
- Board upload once (R39): if `guestBoard` holds shapes, `putDrawingBoard` with version 0, then
  clear the local copy; a failed save keeps it and `/board` retries on its next open in a member
  session; a `409 · VERSION_CONFLICT` keeps it and never overwrites.
- Sign in from a guest session just signs in (R40); no upload.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the claim and board-upload row.
- [ ] A member on `/auth` is still redirected; a guest is not.
- [ ] Sign in from a guest session doesn't upload the local board.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-4 (entitlements refresh), I-Y3QMN-5 (`src/api/guest.ts`), I-Y3QMN-6 (`guestBoard`)

## Spec Reference
FS-Y3QMN §Requirements R38–R40; User Stories 16–19; D9, D10.

## TDD Approach
- RED: guest session, Sign Up submit → `claimGuest` called, `signup` not.
- GREEN: the branch in `AuthContext` / the auth page.

Files expected to touch:
- `client/src/app/auth/page.tsx` (+ test)
- `client/src/context/AuthContext.tsx`
- `client/src/api/guest.ts` (`claimGuest`)
- `client/src/drawing/guestBoard.ts` (upload-once)
- `client/src/drawing/BoardPage.tsx` (retry on open)
- `client/src/drawing/BoardPage.test.tsx`, `guestBoard.test.ts`
