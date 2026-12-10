# ADR-0020 — Account-level preferences live in the service that reads them, keyed by user id

Status: accepted
Date: 2026-12-10
Scope: root. Governs where every per-user, every-plan preference is stored, and what "stored on
the account" means for any feature that asks for it. Settings keyed by (plan, user) and on-device
view choices are named here only to draw the line; their homes don't change.
Realized by: FS-BQ6GA (day plan focus: the focus style, C6 and R23–R25; answers its open item O1)
Clarified by: **ADR-0021** — rule 2, when no backend service reads the preference (it lives in
api-gateway, in its own table keyed by user id).
Related: ADR-0001 (the verified identity that keys a preference; metadata once the interceptor
lands), ADR-0009 (the gateway / plan / insights split this keeps domain knowledge inside),
ADR-0015 (the owning service answers questions about its own data; callers don't keep a copy)

## Context

Decided by the owner on 2026-12-10, when FS-BQ6GA's open item O1 was put to them before its
storage slice. It was not run through challenge-me. Recorded without adversarial review.

FS-BQ6GA lets a user pick how Focus mode is presented (Spotlight, Up next, Path, Deck) and asks
for the choice to be "stored on the account": one value per user, the same on every plan. That is
the platform's first per-user, every-plan preference. What existed before:

- **insights-service settings are keyed (plan, user).** Day plan hours (FS-02JBZ,
  `day_plan_settings`) and the daily reset with keep (FS-KK5FT, `day_plan_resets`) are stored
  server-side, but per plan.
- **The gateway's `users` table holds identity and profile only.** No setting lives there.
- **The client keeps view choices in `localStorage`.** The FireIntelligence / My day switch
  (`dayPlanView`), and FS-BQ6GA's List / Focus switch, are per device by design.

The owner's words: "these settings should all be in account, you can't have your day plan gone if
you start new, neither should your choice of resetting daily, or the visual stuff like the cards.
i think tab switches can be local".

So "on the account" is about durability: a setting must survive a new device or a cleared
browser. It doesn't say where on the server it sits. Every later "put it in account" ask will
reach the same fork, so it's settled once here, not per feature:

- **Per owning service.** The preference lives with the domain that reads it, keyed by user id.
- **One account store at the gateway.** A `users` column or a profile table that every service
  reads, or that the gateway hands down.

## Decision

1. **"On the account" means stored server-side per user**, so it survives a new device, a new
   browser or a cleared cache. It doesn't mean one central store.
2. **An account-level preference lives in the service that reads it, keyed by user id alone.**
   One row per user, no plan in the key, in that service's own database. No row means the
   documented default.
3. **The user id is the caller's verified identity (ADR-0001).** The gateway fills it from the
   token, never from the HTTP request body, and it moves to metadata with every other RPC when
   ADR-0001's interceptor reaches insights-service. Saving a preference needs no plan, so it needs
   no plan-service access check (ADR-0015 governs plan-scoped operations, and this isn't one).
4. **The owning service returns the preference with the reads that use it** and exposes its own
   write. The gateway adds a typed endpoint that forwards it and knows nothing of the values
   beyond the contract's enum.
5. **On-device view choices stay in `localStorage`.** Tab and view switches (the plan switch, the
   List / Focus switch) are per device on purpose and are not account preferences.

The first instance: the day plan focus style lives in insights-service, in
`day_plan_focus_styles` keyed by `user_id`, default `path`. It's returned in `DayPlanSettings` on
every day plan read and settings write, and saved through a gateway endpoint (FS-BQ6GA C6,
R23–R25).

## Consequences

**Good**

- **Domain vocabulary stays in its domain.** The service that knows what `path` or `deck` means is
  the one that validates and stores it. The gateway keeps no list of every domain's settings.
- **No new hop on reads.** The service already has the preference when it builds its response,
  with no call out to an account store.
- **Each preference ships with its feature.** One migration, one RPC and one endpoint in the
  service that owns the feature. Nothing in another service has to change.
- **The line is easy to apply.** Ask: should it survive a new device? Then it's server-side. Does
  it vary by plan? Then it's keyed (plan, user), else user alone. Is it a tab or view switch? Then
  it's on the device.

**Bad / accepted**

- **No single place lists a user's preferences.** A cross-service "export my settings" or a
  settings page that shows all of them has to fan out to each owning service.
- **User deletion fans out too.** Each service holding per-user rows must purge them. That is the
  same gap FS-02JBZ O3 records, now in more tables (FS-BQ6GA lists purging focus styles out of
  scope).
- **A preference two services need has no obvious home.** The rule assumes one reader. If a
  second service needs it, it asks the owner over gRPC, as callers ask plan-service for a plan
  relation (ADR-0015). It doesn't get a copy.
- **"Account" settings and per-plan settings sit side by side in one service** (focus style next
  to hours and reset in insights-service). The key, not the table's location, says which is which.

**Rejected**

- **One account-preferences store at the gateway** (`users` columns or a profile table, read by
  services or passed down). The gateway would have to know each domain's setting vocabulary and
  validation, pulling domain knowledge out of the service that owns it. That cuts against
  ADR-0009's split, where the gateway is the HTTP surface and the domains live in their services,
  and against ADR-0015's pattern of the owner answering for its own data. Every new preference
  would also touch the gateway's schema as well as the feature's service.
- **Keep the focus style in `localStorage`.** It contradicts the owner's ask: a new device would
  lose it.

**Revisit when:** a preference is needed by more than one service in a way a gRPC read can't
serve, or a product need for a single settings export or settings page makes the fan-out costly.
Either would likely supersede clause 2.
