# ADR-0021 — A preference only the client reads lives in api-gateway, in its own table keyed by user id

Status: accepted
Date: 2026-12-11
Scope: api-gateway. Clarifies how ADR-0020 rule 2 ("the service that reads it") applies when no
backend service reads the preference. Doesn't change ADR-0020's rules or its first instance.
Clarifies: ADR-0020 (rule 2, for a preference no backend service reads)
Realized by: FS-QMRB1 (rearrangeable plan page layout, stored per account)
Related: ADR-0009 (the gateway is the only HTTP surface and already holds packages of its own),
ADR-0001 (the verified identity that keys the row)

## Context

Decided by the owner on 2026-12-11, while scoping FS-QMRB1. It was not run through challenge-me.
Recorded without adversarial review.

FS-QMRB1 lets a user arrange the plan page's sections and widgets, one layout per account, the
same on every plan and device. ADR-0020 says such a preference is stored server-side, per user,
in "the service that reads it". Its first instance, the focus style, has an obvious reader:
insights-service builds the day plan and returns the style with it.

The page layout has no backend reader. No service makes a decision from it or returns it with
another read; only the client renders it. Read literally, rule 2 points nowhere, and the nearest
neighbour (insights-service, next to the focus style) would win by habit. This settles where a
client-only preference goes, so the next one doesn't reopen the question.

## Decision

1. **A preference that no backend service reads lives in api-gateway.** The gateway is the only
   server that touches it (it serves the client's read and write), so it is "the service that
   reads it" under ADR-0020 rule 2.
2. **Each such preference gets its own package and its own table, keyed by `user_id`.** One row
   per user, no plan in the key. No row means the documented default. It does not go on the
   `users` table.
3. **It's exposed through typed GET and PUT endpoints** in the gateway contract, with the user id
   taken from the verified token (ADR-0020 rule 3), never from the request body.

The first instance: the plan page layout (FS-QMRB1).

## Consequences

**Good**

- **ADR-0020 holds as written.** The rule still reads "the service that reads it"; this names
  that service for the client-only case instead of carving an exception.
- **No domain service owns presentation.** insights-service keeps day plan logic and its own
  settings; plan-service keeps plans. Neither learns what a page row or a widget is.
- **No cross-service hop.** The gateway answers the read and write from its own database, so the
  layout adds no gRPC call and no proto change.

**Bad / accepted**

- **The gateway now holds per-user preference vocabulary** for client-only settings (the
  section and widget ids and the layout rule's shape). That's the knowledge ADR-0020 kept out of
  the gateway for domain settings. It's accepted because here there is no domain service it
  could belong to.
- **One more place to purge on user deletion**, the same fan-out ADR-0020 accepts.
- **Judging "no backend reads it" is a call each time.** A preference that starts client-only
  and later gains a backend reader has to migrate to that service.

**Rejected**

- **insights-service, beside the focus style.** It's where the only other account preference
  sits, but it would make insights own the plan page's layout, which isn't part of its domain.
- **A column on the gateway `users` table.** ADR-0020 keeps that table to identity and profile
  only. A preference there is the "one account store" ADR-0020 rejected.

**Revisit when:** a backend service needs to read a client-only preference (under ADR-0020 it
then moves to that service, and the gateway goes back to forwarding), or enough client-only preferences pile up in the gateway that a settings page wants them in
one read.
