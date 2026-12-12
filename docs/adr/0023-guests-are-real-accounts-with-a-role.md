# ADR-0023 — Guests are real accounts with a role

Status: accepted
Date: 2026-12-12
Scope: api-gateway (the `users` table, token issuance, guest creation and claim), client. No
proto change, no plan-service or insights-service change, no change to `common/auth`'s verifier.
Realized by: FS-Y3QMN (try Fireplace without an account; features and limits per role)
Related: ADR-0001 (identity travels as gRPC metadata, keyed by user id), ADR-0009 (the gateway
owns users and issues tokens), ADR-0015 (plan access is a relation plan-service answers),
ADR-0024 (what a role may do comes from the policy), ADR-0019 (generation is explicit and bounded)

## Context

Decided by the owner on 2026-12-12 under the guest-trial charter (defaults D1, D2, D9). Recorded
without adversarial review: charter defaults approved by the owner under the guest-trial charter.

The owner wants a visitor to try Fireplace without signing up: one free plan that saves things
and can plan the day with AI, and a drawing board. Whatever a trial visitor is, every existing
path has to keep working for them:

- **plan-service and insights-service key everything on the user id.** Plans, items, members,
  day plans, ticks, settings and the usage ledger all hang off the identity that arrives as gRPC
  metadata (ADR-0001). Plan access is a relation plan-service answers for a user id (ADR-0015).
- **The gateway verifies one kind of token.** `common/auth` checks an `access` JWT whose `sub` is
  a user id. A second identity kind would need a second verifier or a branch in it, in every
  service that verifies.
- **A trial should be keepable.** If the visitor likes it, the plan, items and day plans they
  made should become theirs when they sign up, not be copied or lost.

## Decision

1. **A guest is a real account.** Trying Fireplace creates a `users` row with role `guest`, no
   email, no password, and the name "Guest". It gets an ordinary access and refresh token pair,
   so every existing path (plan-service, insights-service, plan access, the gateway's own
   tables) works on its user id unchanged.
2. **Role is a column on `users`.** `users.role TEXT NOT NULL DEFAULT 'member'`, checked to be
   one of `guest` or `member` in v1. Existing rows become `member`. `email` and `password`
   become nullable; Postgres `UNIQUE` allows any number of NULLs, so guests never collide.
   Every read of `users` handles a NULL email and password.
3. **The role is not a token claim.** Tokens stay exactly as they are; the verifier is
   untouched. Where the role matters, the gateway reads it from the `users` row (ADR-0024).
4. **Claiming converts in place.** A guest signs up by claiming: name, email and password are
   written onto the same row and its role becomes `member`. The user id doesn't change, so
   everything made during the trial carries over with no copy. Fresh tokens are issued.
5. **Only the gateway knows roles.** plan-service and insights-service never see a role, and no
   proto carries one.

## Consequences

**Good**

- **Zero downstream change.** A guest's plan, items and day plans are ordinary rows keyed by an
  ordinary user id. Insights' own per-plan and platform caps still apply to guests as to anyone.
- **Claiming keeps the work** with one `UPDATE`, because nothing is keyed by anything but the id.
- **A claimed guest is a member on its very next request**, since the role is read from the row,
  not from a token minted before the claim.

**Bad / accepted**

- **Nullable email and password ripple through every `users` scan.** Go code that scans `email`
  into a `string` breaks on a guest row; each scan moves to a nullable type or `COALESCE`.
- **Guest rows accumulate.** A guest whose browser loses its tokens leaves an unreachable
  account and plan behind. No cleanup job in v1 (charter Out); the bound is ADR-0024's
  creation caps.
- **A public endpoint mints accounts.** Creating a guest needs no credential, so it must be
  bounded (per IP and per day) to keep it from being a way to mint model-calling accounts.
- **Reading the role costs a lookup** on the operations that are gated by role.

**Rejected**

- **A fake or anonymous identity** (a device id, a guest token type). Every downstream service
  keys on the user id; a second identity would need a parallel path in each, and a verifier
  change in `common/auth`.
- **The role as a JWT claim.** A claimed guest would keep its guest token until it expired, and
  a claim-reading verifier is a change to `common/auth`.
- **Copying the trial into a new account on sign-up.** Copying plans, items and day plans across
  two services is a multi-service saga for something an in-place update does.
- **A separate guests table.** Everything that joins or resolves `users` (people lookup,
  members, the board, the layout) would need to look in two places.

**Revisit when:** a third role appears that downstream services must act on (then the role may
need to travel), guest rows grow enough to need cleanup, or tokens become revocable server-side.
