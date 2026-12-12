---
id: I-Y3QMN-3
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-1]
labels: [feature]
title: "FS-Y3QMN slice 3: guest, claim and entitlements endpoints, and the contract"
---
Implements FS-Y3QMN §Requirements (R15, R20–R27), §API surface, §Edge States (creation and claim rows)

## What to Build

**The one contract slice.** Every `openapi.yaml` and `client/src/api/generated` change of FS-Y3QMN
lands here, in one regeneration: three new operations and the documented 403/429 on gated
operations. Run `make -C services/api-gateway openapi client`, then `make gates`.

**`createGuest` — `POST /api/guest`, public (R20–R23).** Per-IP bound (in-memory rolling hour per
gin `ClientIP`, refused attempts not counted), then global bound (guest rows created on the current
UTC day, from `users`; mind `created_at` is `TIMESTAMP` without zone), both from `Policy`; over →
`429 · GUEST_LIMIT_REACHED`, detail pointing to sign-up. Insert the guest row (role `guest`, name
"Guest", NULL email/password). Create "My free plan" (plan type `project`) through plan-service's
existing `CreatePlan`, with the guest's id on the context (`auth.WithUserID`) so identity is
injected (ADR-0001); on failure delete the row and answer as the plan create failed. Issue the token
pair as sign-in does, publish `user.created`, return `201 GuestSession {accessToken, refreshToken,
accessExpiresIn, refreshExpiresIn, planId}`. The plan create reaches the auth package through a
small interface satisfied in `config/`, not an import of `plangw` into `authgw`.

**`claimGuest` — `POST /api/guest/claim`, bearer (R24–R26).** Body `{name, email, password}` with
sign-up's validation. One `UPDATE … WHERE id = $1 AND role = 'guest'` sets name, email, bcrypt hash
and role `member`; 0 rows → `403 · FORBIDDEN`; unique violation → `409 · ALREADY_EXISTS`. Returns
`AuthResponse` with fresh tokens.

**`getEntitlements` — `GET /api/me/entitlements`, bearer (R27).** `{role, features, limits, usage,
day}`: every catalog feature and limit key, null for unlimited, today's usage from slice 1's store,
the server's UTC date. Lives in `internal/entitlements`.

**Documented errors (R15).** In `config/api.go`, after registration, add a documented 403 to every
catalogued operation and 429 to `planMyDay` / `orderCustomDayPlan` where missing, from the catalog,
without editing each package. Add `createGuest`, `claimGuest`, `getEntitlements` to slice 1's
ungated list.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Guest creation and claim" (all seven).
- [ ] FS §Acceptance Criteria "Enforcement": the old guest token is served on `createPlan` after a
  claim; `openapi.yaml` lists 403 on every gated operation and 429 on the two limited ones.
- [ ] A guest's `createPlan`, `putDrawingBoard`, `getSuggestedVideos` and `summarizeNote` → 403
  end to end with a real guest token (fake downstreams record no call).
- [ ] The classification test still passes with the three new operations.
- [ ] `make -C services/api-gateway openapi client` regenerated and committed together;
  `make gates` green (additive only).

## Blocked By
I-Y3QMN-1

## Spec Reference
FS-Y3QMN §Requirements R15, R20–R27; §API surface; User Stories 2, 16, 18, 19, 21, 25, 28;
ADR-0023 Decisions 1, 4; ADR-0024.

## TDD Approach
- RED: `createGuest` with a failing plan fake leaves no user row; claim race → one 200, one 403.
- GREEN: create-then-compensate; the conditional `UPDATE`.

Files expected to touch:
- `services/api-gateway/internal/gateway/auth/service.go`, `service_test.go`
- `services/api-gateway/internal/gateway/auth/repository.go`, `repository_test.go` (guest insert,
  claim update, guests-today count)
- `services/api-gateway/internal/gateway/auth/local.go`
- `services/api-gateway/internal/gateway/auth/typed_guest.go`, `typed_guest_test.go` (new)
- `services/api-gateway/internal/gateway/auth/guest_limiter.go`, `guest_limiter_test.go` (new: per-IP)
- `services/api-gateway/internal/gateway/auth/users_transport.go` (`GuestSession`, claim request)
- `services/api-gateway/internal/entitlements/typed_entitlements.go`, `typed_entitlements_test.go` (new)
- `services/api-gateway/internal/entitlements/catalog.go` (ungated list)
- `services/api-gateway/config/api.go` (deps, registrations, documented 403/429)
- `services/api-gateway/config/api_test.go`
- `services/api-gateway/config/routes.go` (wiring, plan-create adapter)
- `services/api-gateway/openapi.yaml` (generated)
- `client/src/api/generated/schema.d.ts` (generated)
