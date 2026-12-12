---
id: I-Y3QMN-5
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-3]
labels: [feature]
title: "FS-Y3QMN slice 5: \"Try it free, no account\" on the landing and the /try page"
---
Implements FS-Y3QMN §Requirements (R28–R30), §Edge States (member opens /try, many guests behind one IP)

## What to Build

- `CtaLink.tsx`: `TRY_HREF = '/try'`. The hero and the return section gain **"Try it free, no
  account"** in the `quiet` style beside their CTAs; every sign-up CTA is unchanged.
- `src/api/guest.ts`: `createGuest` over the generated client.
- `/try` (`src/app/try/page.tsx`): signed out → one `createGuest`, store the tokens exactly as
  sign-in does (`src/api/session.ts` / `AuthContext`), replace the route with `/plan/<planId>`,
  showing "Setting up your free plan…" meanwhile. Signed in (guest or member) → `/` with no call.
  `GUEST_LIMIT_REACHED` → "the free trial is busy right now" with **Sign up free** and **Sign in**;
  other failures → Retry plus the same links. Never loops (React strict-mode double effects
  included).

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the landing link and the three `/try` cases.
- [ ] Existing landing tests for sign-up CTAs still pass unchanged.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-3

## Spec Reference
FS-Y3QMN §Requirements R28–R30; User Stories 1, 2, 21; D14.

## TDD Approach
- RED: `/try` signed out calls `createGuest` once and navigates to the plan.
- GREEN: the page and the session store.

Files expected to touch:
- `client/src/components/landing/CtaLink.tsx`
- `client/src/components/landing/sections/HeroSection.tsx`, `HeroSection.test.tsx`
- `client/src/components/landing/sections/ReturnSection.tsx`, `ReturnSection.test.tsx`
- `client/src/api/guest.ts` (new)
- `client/src/app/try/page.tsx`, `page.test.tsx` (new)
- `client/src/api/session.ts`
- `client/src/context/AuthContext.tsx` (sign in with a token pair, if needed)
