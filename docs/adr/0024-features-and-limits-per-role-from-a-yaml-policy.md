# ADR-0024 — Features and limits per role come from a YAML policy in the gateway

Status: accepted
Date: 2026-12-12
Scope: api-gateway (the policy, its enforcement, the allowance ledger), `common/errcode` (two new
codes), client (reads entitlements; the server stays the authority). No proto change, no
plan-service or insights-service change.
Realized by: FS-Y3QMN (try Fireplace without an account; features and limits per role)
Related: ADR-0023 (guests are real accounts with a role), ADR-0019 (generation is explicit and
bounded; this adds a per-role bound on top, never a generation), ADR-0009 (the gateway is the
only HTTP surface), ADR-0004 (problem+json with a stable code), ADR-0005 (shape at the edge,
domain in the owner)

## Context

Decided by the owner on 2026-12-12 under the guest-trial charter (defaults D3, D4, D5). Recorded
without adversarial review: charter defaults approved by the owner under the guest-trial charter.

Once guests exist (ADR-0023), something has to say what a guest may do and how much: one plan,
no sharing, no server board, no video recommendations, the day plan with a smaller AI
allowance. The owner asked for a YAML file that decides features and limits per role. In the
owner's words, YAML is a time-saving choice for now, not a restriction: an admin panel can
replace it later.

Forces:

- **The gateway is the one HTTP surface** (ADR-0009). Every user action passes through it, so
  one enforcer there covers everything, with no proto or downstream change.
- **Insights already bounds generation** per plan, per date and across the platform (ADR-0019).
  A role allowance is a smaller bound on top for some roles, never a new path to a model.
- **A policy file can be wrong.** A typo that silently turns a feature on for guests, or a role
  missing a key, must not reach a running server.

## Decision

1. **The policy is a YAML file in the gateway.** `internal/entitlements/roles.yaml`, embedded with
   `go:embed`; `ROLE_POLICY_FILE` may point at another file. It lists, per role, every feature
   (on or off) and every limit, plus the guest creation bounds.
2. **YAML is a time-saving choice for now, not a restriction.** An admin panel can replace it
   later, which is why the source sits behind a `Policy` interface: the gateway reads features
   and limits through `Policy`, never through the file, and the YAML loader is one
   implementation of it. Replacing the file with a panel means a new `Policy` implementation,
   not a change to the enforcement.
3. **Parsed strictly at boot.** An unknown role, feature or limit key, a role missing a key, or a
   malformed value fails start. A feature key is known only if the gateway's catalog defines it.
4. **The gateway is the only enforcer.** Each gated operation is mapped to one feature key in a
   catalog in code. On a gated operation the gateway reads the caller's role from the `users`
   row (no token claim), and refuses a feature that is off for the role with
   `403 · FEATURE_NOT_IN_ROLE`. Operations not in the catalog are ungated and read no role.
5. **Limits are allowances counted in the gateway.** A gateway table
   `ai_allowance_usage(user_id, allowance, day, count)` counts per server UTC day, the same day
   boundary as insights' caps. The gateway reserves one atomically (a conditional increment)
   before forwarding, and gives it back when no generation was spent. Over the limit is
   `429 · ALLOWANCE_EXHAUSTED`. An unlimited limit is never counted.
6. **Both codes live in `common/errcode`.** Clients switch on the code (ADR-0004).

## Consequences

**Good**

- **One place decides.** Turning a feature on for guests is a YAML edit and a restart, with no
  code change; every gated operation already asks.
- **The source can change without touching enforcement.** The `Policy` seam is what an admin
  panel plugs into.
- **A bad policy never serves.** Strict parsing fails the boot instead of opening a feature.
- **No downstream change.** plan-service and insights-service don't know roles exist.
- **ADR-0019 holds unchanged.** An allowance only refuses or counts a user action that already
  generates; it never adds a model call, a read-path generation or a job.

**Bad / accepted**

- **A policy change needs a restart** (and, for the embedded file, a deploy) until a panel exists.
- **Gated operations cost one indexed `users` read** to learn the role.
- **The catalog and the YAML must agree.** A new gated operation needs a catalog entry and a key
  in every role; strict parsing makes a missing key loud, and a test makes an unmapped operation
  loud.
- **Two counters for one action.** A guest's day plan draw is counted here and by insights'
  own per-plan cap; the smaller bound wins, and their numbers can differ.

**Rejected**

- **Enforcing in plan-service or insights-service.** It would need the role on every gRPC call
  (a proto change) and spread one policy over three processes.
- **Roles and limits hard-coded in Go.** It would save the parser, but the owner asked for a file
  that can change without a code change.
- **A database-backed policy now.** That is what an admin panel would bring; without the panel it
  is a table edited by hand. The `Policy` interface keeps the door open.
- **The role in the JWT.** See ADR-0023: a claimed guest would stay a guest until its token
  expired, and the verifier would change.

**Revisit when:** an admin panel is built (a new `Policy` implementation), limits need a window
other than the UTC day, or a third role appears.
