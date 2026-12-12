---
id: I-Y3QMN-4
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-3]
labels: [feature]
title: "FS-Y3QMN slice 4: client entitlements, the guest banner and the members-only line"
---
Implements FS-Y3QMN §Requirements (R31, R32, R41 client half), §Edge States (entitlements read fails)

## What to Build

The client's one source of truth for what the caller may do, and the two shared pieces every later
client slice uses.

- `src/api/entitlements.ts`: `getEntitlements` over the generated client.
- An entitlements provider + hook: read once per session start and again on demand (after a claim);
  a `403 · FEATURE_NOT_IN_ROLE` from any call refreshes it. While the read is pending or failed,
  gated controls stay in their member state (the server still refuses). Exposes `role`,
  `can(feature)`, `limit(key)`, `used(key)`.
- The guest banner (R32): slim, on every signed-in page, "You're trying Fireplace · Sign up free to
  keep your work", "Sign up free" → `/auth?tab=signup`; never for a member.
- A shared `MembersOnly` line/wrapper: "Members only · sign up free", "sign up free" →
  `/auth?tab=signup`, for slices 6–10 to reuse.
- `src/api/client.ts`: the three new codes in `ErrorCode` with messages. Switch on code, never
  `detail`.

No generated-code change here (slice 3 did it).

## Acceptance Criteria
- [ ] A guest sees the banner with the link; a member doesn't (vitest).
- [ ] The provider reads entitlements once per session, re-reads after `refresh()`, and re-reads on
  a 403 `FEATURE_NOT_IN_ROLE`.
- [ ] A failed entitlements read leaves `can()` true for every feature.
- [ ] `ErrorCode` includes the three codes; `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-3

## Spec Reference
FS-Y3QMN §Requirements R31, R32, R41; User Stories 15, 28, 29.

## TDD Approach
- RED: banner renders for role guest, not for member.
- GREEN: provider + banner in the signed-in frame.

Files expected to touch:
- `client/src/api/entitlements.ts` (new)
- `client/src/context/EntitlementsContext.tsx`, `EntitlementsContext.test.tsx` (new)
- `client/src/components/GuestBanner.tsx`, `GuestBanner.test.tsx` (new)
- `client/src/components/MembersOnly.tsx`, `MembersOnly.test.tsx` (new)
- `client/src/components/LayoutContent.tsx` (banner placement)
- `client/src/app/layout.tsx` (provider)
- `client/src/api/client.ts` (codes, messages, the 403 hook)
