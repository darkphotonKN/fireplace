---
id: I-Y3QMN-1
status: done
implements: FS-Y3QMN
blocked_by: []
labels: [feature]
title: "FS-Y3QMN slice 1: gateway foundation: role column, the YAML policy, the feature check, new codes"
---
Implements FS-Y3QMN §Requirements (R1–R14, R16, R19, R41 gateway half), §Edge States (role read fails, missing user row)

## What to Build

The gateway learns roles and enforces the policy, with no visible change for today's users (every
existing account becomes `member`, and members have every feature on). Nothing creates a guest yet.
**No contract change in this slice:** `make -C services/api-gateway openapi` must produce no diff.
The documented 403/429 (R15) land in slice 3, the one contract slice.

**Migration 000027 (R1, R2).** `users.role TEXT NOT NULL DEFAULT 'member'` + CHECK (`guest`,
`member`); `email` and `password` drop NOT NULL (email stays UNIQUE). `ai_allowance_usage(user_id,
allowance, day DATE, count)` with PK (user_id, allowance, day), FK to `users` ON DELETE CASCADE,
`count >= 0`. The down migration raises an error while any row has a NULL email or password.

**NULL-safe users reads (R3).** Every scan in `internal/gateway/auth/repository.go` (`GetByID`,
`GetByEmail`, `GetByIDs`, `ListAll`) survives a NULL email/password (nullable scan or
`COALESCE(…, '')`), so a guest's email is `""` everywhere. `GetByEmail("")` matches no row; a NULL
password never signs in. Check `config/plan_people.go` and `publisher.go` for the same.

**Policy (R5–R8).** New package `internal/entitlements`:
- `Policy` interface: feature on for role, limit for (role, allowance) as number-or-unlimited, the
  two guest-creation bounds. Nothing about files (ADR-0024 Decision 2).
- The YAML implementation: `roles.yaml` embedded with `go:embed`, `ROLE_POLICY_FILE` overrides when
  set. Strict parse (R6): unknown/missing role, feature, limit or top-level key, wrong value types,
  non-positive `guests` values all fail.
- `roles.yaml` with exactly FS R8/R9/R10's defaults.
- The catalog (R9, R10): operation id → feature key, limit key → operation id, and the explicit
  ungated list.

**Classification test (R11)** in `config/`: builds `RegisterAPI` with nil deps, walks every
operation id, and fails on one that's neither catalogued nor ungated, or a catalogued id that
isn't registered.

**Allowance store.** In `internal/entitlements`: reserve (single conditional upsert while
`count < limit`, R17), give back (count − 1, floor 0, targets the reservation's day), and today's
usage per allowance. Repository tests only here; slice 2 wires reserve/give-back, slice 3 reads
usage.

**Role read and the feature check (R12–R14).** A role reader (one PK read of `users.role` by id,
no cache). A huma middleware added to the protected chain in `config.MountSerialized` /
`Protected`: for an operation in the catalog, read the role and answer `403 ·
FEATURE_NOT_IN_ROLE` when its feature is off, before the handler (so before body validation and
plan access). Missing row → `401 · UNAUTHENTICATED`; role read error → `503 ·
SERVICE_UNAVAILABLE`. Ungated operations read nothing. Detail wording per R16.

**Boot (R6).** `SetupRouter` / `cmd/main.go` load the policy at start and exit non-zero, naming the
problem, when it fails.

**Codes (R41).** `common/errcode`: `FEATURE_NOT_IN_ROLE`, `ALLOWANCE_EXHAUSTED`,
`GUEST_LIMIT_REACHED`, with comments in the file's style; `apierr` maps them to 403/429/429, and
`statusTitle` in `config/api.go` gains 429 "Too Many Requests".

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Schema and reads" (all four).
- [ ] FS §Acceptance Criteria "Policy" (all five).
- [ ] With a fake `Policy` turning `plan_create` off for `member`, a member's `createPlan` gets
  `403 · FEATURE_NOT_IN_ROLE` and the plan client fake records no call; with it on, served.
- [ ] A refused `createPlan` with an invalid body is 403, not 422.
- [ ] An ungated operation performs no role read (counting fake).
- [ ] Missing user row on a gated operation → 401; role read error → 503.
- [ ] Allowance store: reserve stops at the limit; two concurrent reserves at limit − 1 → exactly
  one succeeds; give back never goes below 0; usage reads today's counts.
- [ ] `make -C services/api-gateway openapi` produces no diff.
- [ ] `make test` in services/api-gateway passes; `make check-builds` at the root passes.

## Blocked By
None

## Spec Reference
FS-Y3QMN §Requirements R1–R14, R16, R17 (store only), R19, R41 (gateway half); §Decisions D2–D6;
ADR-0023, ADR-0024.

## TDD Approach
- RED: the strict-parse table test (one bad YAML per failure) and the classification test.
- GREEN: the loader and catalog; then the middleware against a fake `Policy` and role reader.

Files expected to touch:
- `services/api-gateway/migrations/000027_add_user_role_and_ai_allowance_usage.up.sql` (new)
- `services/api-gateway/migrations/000027_add_user_role_and_ai_allowance_usage.down.sql` (new)
- `services/api-gateway/internal/gateway/auth/repository.go`
- `services/api-gateway/internal/gateway/auth/repository_test.go`
- `services/api-gateway/internal/gateway/auth/domain.go`
- `services/api-gateway/internal/gateway/auth/publisher.go` (only if the email read needs it)
- `services/api-gateway/config/plan_people.go`, `config/plan_people_test.go`
- `services/api-gateway/internal/entitlements/policy.go` (new: `Policy` interface)
- `services/api-gateway/internal/entitlements/yaml.go`, `yaml_test.go` (new: loader, strict parse)
- `services/api-gateway/internal/entitlements/roles.yaml` (new)
- `services/api-gateway/internal/entitlements/catalog.go`, `catalog_test.go` (new)
- `services/api-gateway/internal/entitlements/role.go`, `role_test.go` (new: role reader)
- `services/api-gateway/internal/entitlements/allowance.go`, `allowance_test.go` (new: store)
- `services/api-gateway/internal/entitlements/check.go`, `check_test.go` (new: the middleware)
- `services/api-gateway/config/api.go` (protected chain, `statusTitle` 429)
- `services/api-gateway/config/routes.go` (load policy, wire role reader)
- `services/api-gateway/config/classification_test.go` (new)
- `services/api-gateway/cmd/main.go` (fail start on a bad policy, if not in `SetupRouter`)
- `services/api-gateway/internal/apierr/problem.go`, `apierr.go` (+ tests)
- `common/errcode/errcode.go`
