---
id: I-Y3QMN-12
status: done
implements: FS-Y3QMN
blocked_by: []
labels: [feature]
title: "FS-Y3QMN slice 12: guests can't delete their one plan"
---
Implements FS-Y3QMN §Requirements (R9 `plan_delete`, R43), §Edge States (guest deletes its one plan)

## What to Build

A guest can no longer delete "My free plan" and strand itself with no plan and no way to make one
(owner decision D16).

**Gateway.** A new feature key `plan_delete` in the catalog (`internal/entitlements/catalog.go`)
gating `deletePlan`, which moves off the ungated list. Its refusal words name deleting a plan
(R16). `roles.yaml`: guest `plan_delete: false`, member `plan_delete: true`. The feature check
already runs before the handler, so a guest's `deletePlan` is `403 · FEATURE_NOT_IN_ROLE` before
plan access is asked; a member owner's delete is unchanged (owner-only plan access, FS-12ZMF R27,
still applies). Update every test that enumerates feature keys or gated operations (catalog,
YAML loader fixtures, typed entitlements, `config/entitlements_test.go`'s classification and
documented-403 checks). Run `make openapi`: `deletePlan` already documents 403, so expect no
diff; if there is one, regenerate the client (`make openapi client`) and run `make gates`.

**Client.** On My plans (`client/src/app/myplans/page.tsx`) the owned plan card's delete control
sits behind `MembersOnly feature="plan_delete"`: for a guest it is shown disabled with "Members
only · sign up free", opens no confirmation and calls no `deletePlan`. A plan's member still gets
no control; a member owner deletes as today. Read `can('plan_delete')`, never `role === 'guest'`.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Enforcement": a guest's `deletePlan` on its own plan is `403 ·
  FEATURE_NOT_IN_ROLE`, plan-service records no access check and no delete, the plan is still
  listed; a member owner's `deletePlan` is served.
- [ ] FS §Acceptance Criteria "Client": the guest delete control row (disabled with the line, no
  confirmation, no call; member owner unchanged).
- [ ] The embedded `roles.yaml` loads with `plan_delete` set for both roles; a policy file
  missing `plan_delete` fails boot; the classification test passes with `deletePlan` gated.
- [ ] `getEntitlements` lists `plan_delete` (off for a guest, on for a member).
- [ ] `make test` in services/api-gateway passes; `make check-builds` at the root passes;
  `make -C services/api-gateway openapi` produces no diff (or the regenerated contract and client
  are committed together).
- [ ] `npm test`, `npm run lint`, `npm run build` pass in client.

## Blocked By
None (I-Y3QMN-1 and I-Y3QMN-8 are done)

## Spec Reference
FS-Y3QMN §Requirements R9 (`plan_delete` row, ungated list), R16, R43; §Decisions D6, D16;
§Edge States "Guest deletes its one plan"; User Story 31.

## TDD Approach
- RED: config test: a guest's `deletePlan` is 403 and the plan client fake records no call;
  client test: with `can('plan_delete') = false`, the delete control shows "Members only · sign up
  free" and a click calls no `deletePlan`.
- GREEN: the catalog row and `roles.yaml` keys; wrap the delete control in `MembersOnly`.

Files expected to touch:
- `services/api-gateway/internal/entitlements/catalog.go`, `catalog_test.go`
- `services/api-gateway/internal/entitlements/roles.yaml`
- `services/api-gateway/internal/entitlements/yaml_test.go`
- `services/api-gateway/internal/entitlements/typed_entitlements_test.go` (if it enumerates keys)
- `services/api-gateway/config/entitlements_test.go`
- `client/src/app/myplans/page.tsx`, `client/src/app/myplans/page.test.tsx`
