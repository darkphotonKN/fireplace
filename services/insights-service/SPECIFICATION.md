# insights-service — Specification

<!-- migrating to thin format: one line per capability, → FS-NNNN pointers -->

> Scope: AI suggestions (checklist, daily, video) + event-driven generation. Platform maps: ../../CLAUDE.md.

insights-service is the **owner** of the AI Insights + video-suggestion domain in the Fireplace platform. This document describes the **target design this service implements**. Where a piece is not yet finished (DLQ, read-path cache, starting the event consumer), it is marked **In Progress** — it is this service's feature that is partially implemented.

## Domain Terms

| Term                  | Meaning                                                                                                                                                         |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Insight**           | An AI-generated productivity artifact for a plan: a single suggestion, a set of daily focus items, or video recommendations.                                    |
| **Content Generator** | The pluggable LLM seam (`ContentGenerator.Generate(ctx, call, prompt) → text`, where `call` names the ledger kind, plan and user the usage is recorded under). Implemented by `ai.Generator` over OpenAI (`gpt-5-mini` by default, `OPENAI_MODEL` overrides). One generator per system prompt. |
| **Discovery**         | The subsystem that turns AI-generated search terms into concrete tutorial videos (YouTube crawler). Both halves live here.                                     |
| **Focus**             | A plan's high-level goal string, fetched from plan-service and fed into every prompt.                                                                           |
| **Plan Context**      | Focus + flattened checklist items fetched from plan-service; insights owns none of this data.                                                                   |

## Features

- [x] Single checklist suggestion
- [x] Daily suggestions, de-duped across draws
- [x] Video suggestion prompt (search-term generation)
- [x] Pluggable `ContentGenerator` interface seam
- [x] Plan-context read path over gRPC, with ownership assertion
- [ ] Event-driven generation trigger (consumer implemented but never started by `SetupServices`)
- [ ] Exactly-once event processing (implemented; unreachable until the consumer is started)
- [x] Real OpenAI `ContentGenerator`
- [x] Video finder resolving search terms to videos
- [ ] DLQ for unexpected inbox errors
- [ ] Serve cached insights instead of regenerating per RPC
- [ ] Populate `generated_insights.content` (written empty today)
- [ ] Planless draft generation for guided plan creation → FS-0006
- [ ] Generation outcomes published as events → FS-0006
- [ ] Note summary generation → FS-PGG2N

## Guided suggestions

- [ ] Daily brief of moves anchored to items → FS-DF4ZB
- [ ] Step suggestions for a parent item → FS-DF4ZB
- [ ] Item-tree suggestion for a plan → FS-DF4ZB
- [ ] Suggestion feedback and dismissal filtering → FS-DF4ZB

## Day Plan

- [ ] Day plan built on the daily brief → FS-02JBZ
- [ ] Day ticks on day plan entries → FS-02JBZ
- [ ] Revision ladder for learning plans → FS-02JBZ
- [ ] Global LLM spend cap with a rule-based fallback → FS-02JBZ
- [x] Custom day plan picked from the plan's own items → FS-QVWTD
- [x] Daily reset setting, with day plans carried forward when off → FS-KK5FT
- [x] Ordering a day plan with FireIntelligence → FS-BQ6GA
- [x] Skip for now on day plan entries → FS-BQ6GA
- [x] Account-level focus style → FS-BQ6GA

## Retrieval

- [ ] Shared playbook corpus with batch ingest → FS-DF4ZB
- [ ] Personal memory from item completion events → FS-DF4ZB
- [ ] Tenant-scoped retrieval over playbook and memory → FS-DF4ZB
- [ ] Retrieval and generation eval → FS-DF4ZB

## gRPC Surface (`insights.InsightsService`, :7106)

| Method                     | Input                | Output                                                         | Notes                                                                                            |
| -------------------------- | -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GenerateSuggestion`       | `plan_id`, `user_id` | `suggestion` (string)                                          | One verb-first actionable checklist item, 4–20 words.                                            |
| `GenerateDailySuggestions` | `plan_id`, `user_id` | `suggestions` (repeated string)                                | 3 items derived from longterm tasks; each draw nudged away from the prior so they don't collide. |
| `GetSuggestedVideos`       | `plan_id`, `user_id` | `videos` (repeated `Video{title,url,source,type,description}`) | Read: the plan's stored videos, or none. Never calls the model or the finder (ADR-0019).          |
| `RefreshSuggestedVideos`   | `plan_id`, `user_id` | `videos` (repeated `Video{title,url,source,type,description}`) | The user's Refresh videos press: generates 3 search terms, crawls one YouTube search per term and takes the first hit, then stores the set for the plan in place of the last one. Capped at 5 per user per UTC day: over it, `ResourceExhausted` + `VIDEO_REFRESH_LIMIT_REACHED`. |

All requests carry `user_id` for ownership assertion. Every method first calls plan-service `GetPlan` (which enforces ownership by taking `user_id`) to fetch plan context. Errors map through the shared gRPC error mapper; a malformed `plan_id`/`user_id` → `InvalidArgument`, stub generator → `Internal`.

## Event Processing (`plan.created`)

**Flow:** exchange `plan.events` (topic) → queue `insights-service.plan.created` bound on routing key `plan.created` → `Consumer.consumePlanEvents` → `service.Create`. The consumer decodes the protobuf `PlanCreatedEvent`; `msg.MessageId` is the `event_id`.

**Exactly-once design (two layers):**

1. **Redis `SetNX` (best-effort)** — `dedup:insights:<event_id>`, ~5s TTL while in-progress, upgraded to 24h after a successful commit. Deleted on failure so a crash doesn't wedge the event. Its errors are intentionally ignored; it is an efficiency lock only.
2. **DB unique `(event_id, consumer)`** — the **true authority**. The inbox insert is attempted first inside the tx; a conflict rolls the whole tx back and is reported as already-processed.

`inbox.CreateTx` (ledger write) and `repo.CreateTx` (`generated_insights` write) run in **one atomic tx** (`ExecTx`), so the dedup mark and the business effect commit together or not at all.

**ack/nack policy** (`errorHandler`):

| Condition                                    | Action                   | Rationale                              |
| -------------------------------------------- | ------------------------ | -------------------------------------- |
| `ErrEventAlreadyProcessed` (duplicate)       | `Ack` + drop             | Already handled; no retry.             |
| `commonconstants.ErrTransient`               | `Nack(requeue)`          | Transient DB/infra fault; retry.       |
| `ErrUnexpectedError`                         | `Nack(no-requeue)` + log | Poison/unexpected; **TODO: real DLQ**. |
| default / unknown                            | `Nack(no-requeue)` + log | Safety net.                            |
| Unmarshal / UUID-parse failure (pre-service) | `Nack(no-requeue)`       | Poison message.                        |

insights-service **publishes no events**.

## Data Model

### `generated_insights` (migration 000001)

| Column         | Type          | Notes                                         |
| -------------- | ------------- | --------------------------------------------- |
| `id`           | UUID PK       | `gen_random_uuid()`                           |
| `plan_id`      | UUID NOT NULL |                                               |
| `user_id`      | UUID NOT NULL |                                               |
| `insight_type` | TEXT NOT NULL | CHECK in (`suggestion`, `daily`, `video`)     |
| `content`      | TEXT NOT NULL | written empty today; will hold generated text |
| `created_at`   | TIMESTAMPTZ   | default `NOW()`                               |
| `updated_at`   | TIMESTAMPTZ   | default `NOW()`, maintained by trigger        |

Index: `(plan_id, insight_type, created_at DESC)` for "latest insights for a plan of a given type." Written during event processing, **not yet read**.

### `plan_video_suggestions` (migration 000019)

| Column       | Type           | Notes                                                       |
| ------------ | -------------- | ----------------------------------------------------------- |
| `plan_id`    | UUID PK        | plan-service owns plans, so no foreign key                  |
| `videos`     | JSONB NOT NULL | ordered `[{title,url,source,type,description}]`; CHECK array |
| `created_at` | TIMESTAMPTZ    | default `NOW()`                                             |
| `updated_at` | TIMESTAMPTZ    | default `NOW()`, maintained by trigger                      |

One row per plan, replaced by each `RefreshSuggestedVideos`; read by `GetSuggestedVideos`. Per plan, not per user: every member of a shared plan sees the same set.

### `video_refresh_counters` (migration 000020)

| Column         | Type             | Notes                                       |
| -------------- | ---------------- | ------------------------------------------- |
| `user_id`      | UUID             | PK with `refresh_date`; auth owns users     |
| `refresh_date` | DATE             | server UTC date                             |
| `spent`        | INTEGER NOT NULL | refreshes spent that day; CHECK `>= 0`      |

`RefreshSuggestedVideos` spends one row count per press with a conditional upsert, so at most `VideoRefreshCap` (5) succeed per user and day, across all their plans. A refresh that stores nothing gives its spend back.

### `processed_events` (migration 000002)

| Column       | Type          | Notes                            |
| ------------ | ------------- | -------------------------------- |
| `event_id`   | UUID NOT NULL | part of PK                       |
| `consumer`   | TEXT NOT NULL | default `'insights'`, part of PK |
| `created_at` | TIMESTAMPTZ   | default `NOW()`                  |

PK `(event_id, consumer)` enforces dedup. Append-only ledger — never updated (no `updated_at`/trigger). Index on `created_at` for retention scans.

## Business Rules

- **Prompt: single suggestion** — one concrete task, verb-first, specific enough for one sitting, relevant to plan focus, **4–20 words**, no trailing punctuation or commentary.
- **Daily suggestions** — 3 items, biased toward breaking down **longterm** checklist items; each subsequent draw is instructed not to closely repeat the previous, so the set is de-duped.
- **Video suggestions** — prompt asks for exactly 3 relevant search terms from focus + checklist; terms feed the video-finder. Generated only on the user's Refresh videos press and stored per plan; the plan page's load reads the stored set and never generates (ADR-0019 clauses 1–2). Each person gets 5 refreshes per UTC day across all their plans, so one account can't spend the platform's token budget on videos; a refresh that fails or is refused does not count.
- **Ownership** — every request carries `user_id`; plan context is fetched via plan-service `GetPlan`, which enforces ownership, so generation is gated on the caller owning the plan. `AssertPlanOwnership` is also available for a standalone check.
- **Idempotency / exactly-once** — DB `(event_id, consumer)` is authority; Redis is best-effort; ledger + business write are atomic.

## Edge Cases

- **Duplicate redelivery** — Redis `SetNX` fails fast → `ErrEventAlreadyProcessed` → `Ack`+drop; even if Redis is unavailable, the DB unique constraint rolls the tx back and reports the same.
- **Transient vs poison** — transient DB errors → `Nack(requeue)`; malformed body / bad UUIDs / unexpected errors → `Nack(no-requeue)` (future DLQ).
- **Generation failure** — OpenAI errors are retried 3× with a 1s delay, then surface as `Internal`. A response with no choices is an error, not a panic.
- **No usable search terms** — if the LLM returns only blank lines, `RefreshSuggestedVideos` stores and returns an empty list rather than crawling empty queries.
- **All crawls fail** — `RefreshSuggestedVideos` returns `Internal` and stores nothing; a partial failure yields a `No relevant video found` placeholder for that term only.
- **Refresh refused or failed** — over the token budget (`ResourceExhausted`, `LLM_BUDGET_EXHAUSTED`) or on any generation error, nothing is stored and the last set stays.
- **Never refreshed** — `GetSuggestedVideos` returns an empty list; the page offers Refresh videos.
- **Daily refreshes spent** — the 6th `RefreshSuggestedVideos` of a user's UTC day is `ResourceExhausted` + `VIDEO_REFRESH_LIMIT_REACHED` after the plan is read and before the model or finder is asked; nothing is generated or stored. The next UTC day resets.
- **Refresh fails after spending** — budget refusal, model or finder failure, or a failed save gives the spend back, so failures never use up the cap.
- **plan-service unreachable** — plan-client dial/discovery failures surface as server faults (`Internal`); mapped status codes (`NotFound`, `PermissionDenied`, `InvalidArgument`, `Unauthenticated`) translate to the corresponding domain sentinels.

## Owned elsewhere

- **Plan context (focus + checklist)** → owned by **plan-service** (gRPC `GetPlan` / `ListItems` / `AssertPlanOwnership`, port 7103). insights-service owns none of this data.
- **HTTP `/api/insights` endpoints** → exposed by **api-gateway**, which authenticates the user and proxies to this service's gRPC surface, resolved from configuration (ADR-0012 §4).
