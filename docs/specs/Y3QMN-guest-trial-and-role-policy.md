# FS-Y3QMN: Try Fireplace without an account, with features and limits per role

> Status: work-order · SPECIFICATION.md: api-gateway `## Users` "Guest accounts, and claiming one as a member", `## Authorization` "Features and limits per role"; client `## Onboarding` "Try Fireplace without an account", "Sign up from a trial, keeping its work", `## Roles` "Features and limits shown per the account's role" → this FS · Written 2026-12-12 by write-a-spec `--from-thread` from the guest-trial charter (owner's words + defaults D1–D15); amended 2026-12-13 `--from-thread` with owner decisions D16–D18 and run decisions D19–D21 (R42–R46 added; earlier R numbers unchanged); D17 amended 2026-12-13 `--from-thread` (owner: "Yes, fix and ship") to widen the give-back from an empty `planMyDay` plan to one with no unticked entries (R18, its acceptance criterion and edge state updated; R numbers unchanged) · Related FS: FS-KP5R3 (the Drawing board and Save to plan, whose dialog and wording this reuses), FS-QMRB1 (the plan layout and its block chooser), FS-02JBZ / FS-QVWTD / FS-BQ6GA (the day plans and their insights caps), FS-ZESEF (session refresh), FS-XCTMG / FS-0003 (the landing) · Related ADRs: docs/adr/0023-guests-are-real-accounts-with-a-role.md (governing), docs/adr/0024-features-and-limits-per-role-from-a-yaml-policy.md (governing), docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0009-consolidate-to-gateway-plan-insights.md, docs/adr/0014-milestones-are-a-client-reading-of-items.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0021-client-only-preferences-live-in-the-gateway.md, docs/adr/0022-drawing-documents-are-opaque-and-stored-apart.md

## Summary

A visitor can try Fireplace without an account. The landing keeps its sign-up button and gains a
**Try it free, no account** link. It makes a **guest**: a real account with no email or password,
which gets one free plan, "My free plan", and the Drawing board. The guest's plan saves items,
notes and milestones and can plan the day with FireIntelligence, on a smaller daily allowance. The
guest's board is kept in the browser only, never on the server. Signing up from a guest session
**claims** the guest: the same account becomes a member, so everything made during the trial is
kept, and the board is uploaded once.

What each role may do comes from a YAML **policy** in the gateway: per role, which **features**
are on and what the daily **limits** are. The gateway is the only enforcer. The client reads the
caller's **entitlements** and shows what's off as "Members only · sign up free". YAML is a
time-saving choice for now, not a restriction: an admin panel can replace it later, which is why
the gateway reads the policy through a `Policy` interface (ADR-0024).

Terms. **Guest** and **member** are the two **roles**. "Member" as a role is not a plan's
**member** (the relation a share row gives, `services/api-gateway/CONTEXT.md`); this FS always
says "the member role" or "a member account" for the role, and "a plan's member" for the
relation. **Claim**, **policy**, **feature key**, **limit**, **allowance** and **entitlements**
are new. All are used here as this summary uses them and routed to `domain-model` for
`services/api-gateway/CONTEXT.md` and `client/CONTEXT.md`; this FS doesn't define them there.

## Background: what ships today (measured 2026-12-12, base 06e4cac)

- **users** (`migrations/000023`): `email TEXT UNIQUE NOT NULL`, `password TEXT NOT NULL`, no
  role. The latest gateway migration is `000026_create_drawing_boards`. Go reads of `users` all
  live in `internal/gateway/auth/repository.go` (`GetByID`, `GetByEmail`, `GetByIDs`, `ListAll`),
  which scan `email` and `password` into `string` fields of `authgw.User` (`domain.go`). A NULL
  in either column fails those scans today. `config/plan_people.go` (`PersonByEmail`,
  `personFrom`) and `publisher.go` (`user.created`) read `User.Email`. Responses (`UserResponse`,
  `ProfileResponse`) carry `email` as a required string.
- **Tokens.** Sign-in and refresh return `AuthResponse {accessToken, refreshToken,
  accessExpiresIn, refreshExpiresIn (nanoseconds), userInfo}` through `LocalClient`. Sign-up
  returns 201 with no body; a taken email is `409 · ALREADY_EXISTS`. The verifier is
  `common/auth`; `internal/auth.AuthMiddleware` + `BridgeIdentity` put the user id on the
  context. Every typed operation runs `protect` (`config.Protected`) before its handler.
- **Operations.** 71 typed operations, registered in `config/api.go` `RegisterAPI` from
  `internal/gateway/{auth,plan,calendar}`, `internal/{notes,insights,useranalytics,planlayout,
  scratchpad,drawingboard}`. No operation exists for step suggestions or the brief refresh
  (FS-DF4ZB isn't built). The AI generators reachable today are `getChecklistSuggestion`,
  `summarizeNote`, `generateAINotes` (a gateway-local model call in `internal/notes`),
  `getSuggestedVideos` / `refreshSuggestedVideos`, `planMyDay` and `orderCustomDayPlan`.
- **Insights caps.** `planMyDay`: first draw of a date free, then 3 counted redraws per plan and
  date, `429 · BRIEF_REFRESH_LIMIT_REACHED`; a failed generation returns `200` with
  `source: rules` and spends nothing; an unchanged plan returns the stored plan (unchanged
  `generatedAt`) and spends nothing. `orderCustomDayPlan`: 5 per plan and date,
  `429 · DAY_PLAN_ORDER_LIMIT`; outcome `kept` means nothing was spent. Days are the server's UTC
  date. These stay the platform ceiling (charter Bounds).
- **Client.** Tokens live in `localStorage` (`src/api/session.ts`). The landing's CTAs are
  `CtaLink` (`SIGN_UP_HREF = /auth?tab=signup`) in the hero, the chrome bar and the return
  section. `/auth` holds the Sign in / Sign Up tabs. `/board` renders `drawing/BoardPage`, which
  loads and autosaves through `api/board` (`getBoard`, `saveBoard`, `deleteBoard`), shows the
  clip note, and opens `SaveToPlanDialog`. The plan layout's `DEFAULT_LAYOUT` shows Recommended
  videos (`videos`); edit mode's `EditBar` lists hidden blocks (`showable`) with Show and a drag
  grip, which is the block chooser. The error code list lives in `src/api/client.ts`.
- **Proxy.** `gin.Default()` with no `SetTrustedProxies`: `ClientIP` reads `X-Forwarded-For`
  from any peer.

## Decisions and why

| # | Decision | Why |
|---|---|---|
| O | The owner's words (approved): landing keeps sign-up and gains a direct try link; a guest gets ONE free plan and the drawing board; the guest board is never on the server, only local; Save to plan on a guest board says a drawing is saved into a plan, the guest plan can't take one, and signing up is FREE; the guest plan saves things and can plan the day with AI on a smaller allowance; a YAML file decides features and limits per role; video recommendations aren't choosable for guests by default; YAML is a time-saving choice, not a restriction. | Owner. |
| D1 | A guest is a real `users` row, role `guest`, no email, no password, name "Guest", with ordinary tokens. *(charter default D1)* | plan-service and insights key on user id (ADR-0023). |
| D2 | Roles `guest`, `member`; `users.role` NOT NULL DEFAULT `member`, CHECK; existing rows become `member`; email and password nullable. *(charter default D2)* | Smallest schema that holds a guest. |
| D3 | `internal/entitlements/roles.yaml`, `go:embed`, `ROLE_POLICY_FILE` override, strict parse at boot, read through `Policy`. *(charter default D3)* | Owner's ask; ADR-0024. |
| D4 | Gateway is the only enforcer; role read from `users` on gated operations only; `403 · FEATURE_NOT_IN_ROLE`, `429 · ALLOWANCE_EXHAUSTED`, both in `common/errcode`. *(charter default D4)* | One HTTP surface, no downstream change. |
| D5 | `ai_allowance_usage(user_id, allowance, day, count)`, per server UTC day, reserved atomically before forwarding, given back when nothing was generated. *(charter default D5)* | Same day boundary as insights' caps. |
| D6 | Guest defaults: features off: plan_create, plan_sharing, plan_delete (added by D16), drawing_board_sync, drawing_save_to_plan, video_recommendations, every AI generator except the day plan. On: items, notes, milestones, search, calendar, plan layout, day plan (both). Limits: 2 day plan generations, 2 custom day plan generations per day. Member: all on, unlimited in the gateway. *(charter default D6)* | "Plan their day" is the AI the owner named. |
| D7 | `POST /api/guest` (public) creates the guest and "My free plan" (category project), returns tokens + plan id; bounded per IP (3/hour, in-memory, gin `ClientIP`) and globally (100/day, counted from `users`); `429 · GUEST_LIMIT_REACHED`. *(charter default D7)* | A public endpoint minting model-calling accounts is bounded twice. |
| D8 | The one plan is made at creation; plan_create is off, so there's no count race. *(charter default D8)* | Smaller than a count check. |
| D9 | `POST /api/guest/claim` (guest only) with name, email, password converts in place and returns fresh tokens; a taken email is the sign-up conflict code; the sign-up page in a guest session claims. *(charter default D9)* | Keeps the work. |
| D10 | Guest board: same editor at `/board`, `localStorage` only, one per browser, no server calls; on claim it's uploaded once, then cleared. *(charter default D10)* | The owner's "exists locally". |
| D11 | Guest Save to plan: explains drawings are saved into a plan, the trial plan can't hold them, "Sign up, it's free" keeps the board and unlocks saving; goes to claim; no server call. *(charter default D11)* | Owner's wording with "free" stated. |
| D12 | Recommended videos for a guest: in the chooser, disabled, "Members only · sign up free"; never rendered, never fetched; the gateway refuses the video operations too. *(charter default D12)* | "Unchooseable", and the guest learns it exists. |
| D13 | `GET /api/me/entitlements` → role, features, limits, usage today; every gated UI reads it; banner "You're trying Fireplace · Sign up free to keep your work"; New plan, share and profile editing hidden or disabled with the sign-up line. *(charter default D13)* | One client source of truth; the server stays the authority. |
| D14 | Landing: sign-up stays; secondary "Try it free, no account" → `/try`, which creates the guest, stores tokens like sign-in and opens the plan; signed-in visitors to `/try` go to their dashboard. *(charter default D14)* | The owner's two links. |
| D15 | Guest data lives as long as the browser keeps the tokens; no cleanup job. *(charter default D15)* | Out of scope. |
| D16 | A guest can't delete its one plan. New feature key `plan_delete` gates `deletePlan` (moved off the ungated list): guest off, member on. The guest's delete control on My plans shows "Members only · sign up free" and never fires; the gateway answers `403 · FEATURE_NOT_IN_ROLE`. *(owner decision, 2026-12-13; closes the former open item 1)* | A guest left with no plan and no way to make one is a dead end. |
| D17 | The allowance is also given back when `planMyDay` returns a plan with no unticked entries. Insights has no candidates (no open item, no due revision, or every slot already taken by an entry ticked today) and saves an AI-sourced plan with a fresh `generatedAt` holding only the pinned, ticked entries, without a model call; an empty plan is the case with no entries at all. *(owner decision, amended 2026-12-13: first read covered only the empty plan; review found the all-ticked path also charged)* | Nothing was generated, so nothing is charged. |
| D18 | `useEntitlements()` exposes `status: 'pending' \| 'loaded' \| 'failed'` and the server's `day`. Pending shows the member fallback, except members-only surfaces that must never fetch for a guest wait for `loaded`; failed behaves as a member and doesn't lock Customize layout. *(owner decision, 2026-12-13)* | One boolean couldn't tell "not yet" from "won't". |
| D19 | Recommended videos render only when `status === 'loaded' && can('video_recommendations')`, so no video request leaves in the first-load window. *(run decision, 2026-12-13; owner to hear it)* | Honors D12's "never fetched" against the member fallback. |
| D20 | A guest's profile hides "Member since". *(run decision, 2026-12-13; owner to hear it)* | A guest isn't a member. |
| D21 | The Day plan card re-reads entitlements when the `day` it holds isn't today's UTC date: on focus / visibility and before a press. *(run decision, 2026-12-13; owner to hear it)* | A tab left open across 00:00 UTC would show yesterday's used-up allowance. |

## Requirements

### Schema (gateway migration 000027)

- **R1.** A migration adds `users.role TEXT NOT NULL DEFAULT 'member'` with a CHECK that it is
  `guest` or `member`; every existing row ends as `member`. It drops NOT NULL from `email` and
  `password`; `email` stays UNIQUE (many NULLs allowed). Its down migration refuses to run while
  any row has a NULL email or password, rather than deleting guests. *(charter default D2)*
- **R2.** The same migration creates `ai_allowance_usage(user_id UUID, allowance TEXT, day DATE,
  count INT NOT NULL CHECK (count >= 0), PRIMARY KEY (user_id, allowance, day))`, with
  `user_id` referencing `users(id) ON DELETE CASCADE`. *(charter default D5)*
- **R3.** **Every Go read of `users` handles NULL email and password** (ADR-0023). The scans in
  `internal/gateway/auth/repository.go` (`GetByID`, `GetByEmail`, `GetByIDs`, `ListAll`) read
  them into nullable types or through `COALESCE(…, '')`, and so does any scan added by this FS.
  A guest's email reaches every response (`UserResponse`, `ProfileResponse`, `AuthResponse.
  userInfo`, plan people) as `""`, so no response schema changes. `user.created` carries an empty
  email for a guest. `GetByEmail("")` never matches a guest. Sign-in with an email can never
  reach a guest row, and a row with a NULL password never signs in.
- **R4.** `role` is read by the new role read (R11) and the claim; existing reads may select it but
  no response publishes it except entitlements (R27).

### The policy (ADR-0024)

- **R5.** The policy file is `services/api-gateway/internal/entitlements/roles.yaml`, embedded
  with `go:embed`. When `ROLE_POLICY_FILE` is set and non-empty, that file is read instead.
  *(charter default D3)* Its shape:

  ```
  roles:
    guest:
      features: { <feature key>: true|false, … every key }
      limits:   { <limit key>: <non-negative integer> | unlimited, … every key }
    member:
      features: { … }
      limits:   { … }
  guests:
    max_new_per_ip_per_hour: 3
    max_new_per_day: 100
  ```
- **R6.** **Strict at boot.** The gateway refuses to start (logs the reason, exits non-zero) when
  the file is unreadable or malformed YAML; when it has an unknown top-level key, an unknown role,
  or a role other than `guest` and `member` missing; when a role names a feature or limit key the
  catalog (R9, R10) doesn't define, or omits one it does; when a feature value isn't a boolean, a
  limit isn't a non-negative integer or `unlimited`, or a `guests` value isn't a positive
  integer. Unknown keys are refused, never ignored.
- **R7.** **`Policy` is an interface** with what enforcement needs and nothing about files:
  whether a feature is on for a role, a role's limit for an allowance (a number or unlimited),
  and the two guest-creation bounds. The YAML loader is one implementation; enforcement,
  entitlements and guest creation receive a `Policy` and never read the file. A replacement
  source (an admin panel) is a new implementation and changes no caller. (ADR-0024 Decision 2)
- **R8.** The shipped `roles.yaml` holds exactly the defaults in the feature table (R9) and limit
  table (R10) and `guests: {max_new_per_ip_per_hour: 3, max_new_per_day: 100}`.
  *(charter defaults D6, D7)*

### The catalog: operation → feature key

- **R9.** The catalog in `internal/entitlements` maps each gated operation id to exactly one
  feature key. It is the only list of feature keys. The shipped defaults: *(charter default D6;
  `plan_delete` by owner decision D16)*

  | Feature key | Gated operations (operation id) | guest | member |
  |---|---|---|---|
  | `plan_create` | `createPlan` | off | on |
  | `plan_sharing` | `addPlanMember`, `removePlanMember` | off | on |
  | `plan_delete` | `deletePlan` | off | on |
  | `drawing_board_sync` | `getDrawingBoard`, `getDrawingBoardLink`, `putDrawingBoard`, `deleteDrawingBoard` | off | on |
  | `drawing_save_to_plan` | `createBoardCopy`, `updateBoardCopy` | off | on |
  | `video_recommendations` | `getSuggestedVideos`, `refreshSuggestedVideos` | off | on |
  | `checklist_suggestions` | `getChecklistSuggestion` | off | on |
  | `note_summaries` | `summarizeNote` | off | on |
  | `ai_notes` | `generateAINotes` | off | on |
  | `step_suggestions` | none today (FS-DF4ZB's operations register here when built) | off | on |
  | `brief_refresh` | none today (FS-DF4ZB's operations register here when built) | off | on |
  | `items` | `listChecklists`, `listArchivedChecklists`, `listUpcomingChecklists`, `getChecklist`, `createChecklist`, `reorderChecklists`, `updateChecklist`, `duplicateChecklist`, `updateChecklistDates`, `archiveChecklist`, `deleteChecklist` | on | on |
  | `notes` | `listNotes`, `getNote`, `createNote`, `updateNote`, `deleteNote`, `listNoteComments`, `createNoteComment`, `updateNoteComment`, `deleteNoteComment` | on | on |
  | `milestones` | none (a client reading of items, ADR-0014; read by the client only) | on | on |
  | `search` | `searchPlans` | on | on |
  | `calendar` | `getCalendar` | on | on |
  | `plan_layout` | `getPlanLayout`, `setPlanLayout` | on | on |
  | `day_plan` | `getDayPlan`, `planMyDay`, `tickDayPlanEntry`, `untickDayPlanEntry`, `setItemRevisions`, `setDayPlanSettings`, `setDayPlanReset`, `skipDayPlanEntry`, `setFocusStyle` | on | on |
  | `custom_day_plan` | `getCustomDayPlan`, `addCustomDayPlanEntry`, `orderCustomDayPlan`, `removeCustomDayPlanEntry`, `listDayPlanCandidates` | on | on |

  **Ungated** (no role read, no feature key): `signup`, `signin`, `refresh`, `getUser`,
  `listUsers`, `getProfile`, `updateProfile`, `listPlans`, `listSharedPlans`, `getPlan`,
  `updatePlan`, `listPlanMembers`, `getPlanDrawing`, `putPlanDrawing`,
  `getPlanDrawingThumbnail`, `getPlanScratchpad`, `putPlanScratchpad`, `getUserAnalytics`, and
  this FS's `createGuest`, `claimGuest`, `getEntitlements` (which apply their own rules,
  R20–R27). The 53 gated and 18 existing ungated operations are all 71 operations of base
  06e4cac. `deletePlan` keeps its owner-only plan-access rule (FS-12ZMF R27); `plan_delete`
  runs first, so a guest is refused before plan access is asked.
- **R10.** Limit keys, each bound to one operation, with the shipped defaults: *(charter
  default D6)*

  | Limit key (= `allowance`) | Counted operation | guest | member |
  |---|---|---|---|
  | `day_plan_generations_per_day` | `planMyDay` | 2 | unlimited |
  | `custom_day_plan_generations_per_day` | `orderCustomDayPlan` | 2 | unlimited |

- **R11.** **Every registered operation is classified.** A test registers the full API
  (`RegisterAPI` with nil handlers) and fails if any operation id is neither in the catalog nor in
  the ungated list, or if the catalog names an operation id that isn't registered. A new operation
  can't ship ungated by accident.

### Enforcement (gateway)

- **R12.** **The feature check runs in the protected chain.** After authentication and before the
  handler, for an operation in the catalog, the gateway reads the caller's role from `users` by
  the authenticated id (one primary-key read, no cache, no token claim), and when the operation's
  feature is off for that role it answers `403 · FEATURE_NOT_IN_ROLE` and the handler never runs:
  no plan-access call, no downstream call, no write. *(charter default D4)* It runs before body
  validation, so a refused guest gets 403 whatever the body.
- **R13.** An ungated operation reads no role. A caller whose `users` row is missing on a gated
  operation (deleted account, token still valid) is `401 · UNAUTHENTICATED`, never served.
- **R14.** The role read happens on each gated request, so a guest that claims (R24) is treated as
  a member on its next request, with its old access token. *(charter default D4)*
- **R15.** The documented errors of every gated operation include `403`, and of `planMyDay` and
  `orderCustomDayPlan` also `429`, so the generated contract states them. They are added from the
  catalog at registration in one place (`config/api.go`), not by editing each package.
- **R16.** The problem's `detail` for `FEATURE_NOT_IN_ROLE` names the feature in words and says
  members have it; for `ALLOWANCE_EXHAUSTED` it says today's allowance is used and when it resets
  (00:00 UTC). Clients switch on `code` only (ADR-0004).

### Allowances (gateway)

- **R17.** **Reserve before forwarding.** For `planMyDay` and `orderCustomDayPlan`, after the
  feature check and the handler's plan-access check, and before the insights call, when the
  caller's role has a numeric limit for the operation's allowance, the gateway reserves one in a
  single statement that inserts or increments `ai_allowance_usage` for (user, allowance, today
  UTC) only while `count < limit`. No row affected → `429 · ALLOWANCE_EXHAUSTED`, and insights is
  not called. An `unlimited` limit reserves and counts nothing. *(charter default D5)*
- **R18.** **Give back when nothing was generated.** The reservation is returned (count − 1, never
  below 0) when:
  - the insights call returns any error (including `429 · BRIEF_REFRESH_LIMIT_REACHED`,
    `429 · DAY_PLAN_ORDER_LIMIT`, `503`, `404`, `400`);
  - `planMyDay` returns a plan with `source: rules`;
  - `planMyDay` returns a plan whose `generatedAt` is earlier than the reservation (the stored
    plan was served; nothing was drawn);
  - `orderCustomDayPlan` returns outcome `kept`;
  - `planMyDay` returns a plan with no unticked entries: insights had no candidates (nothing
    open, nothing due, or every slot already ticked today) and saved an AI-sourced plan holding
    only the pinned, ticked entries, or no entries at all, without a model call. *(owner decision
    D17, amended 2026-12-13)*

  It stands only for `planMyDay` with `source: ai`, drawn at or after the reservation, holding at
  least one unticked entry, and `orderCustomDayPlan` with outcome `ordered`. A failed give-back is logged, never returned to
  the caller (the user loses at most one allowance for the day).
- **R19.** Allowances add a bound and never a generation: no allowance code calls a model, runs on
  a read, a page load or a job, or retries a generation (ADR-0019). Insights' own caps apply
  unchanged on top; the smaller wins.

### Guest creation (gateway)

- **R20.** `POST /api/guest` (`createGuest`) is public and takes no body. It checks, in order, the
  per-IP bound and the global bound (R21), then creates a `users` row with role `guest`, name
  "Guest", NULL email and password; then creates the guest's plan through plan-service's existing
  `CreatePlan`, as the guest (its id on the context so the plan client injects it, ADR-0001), named
  "My free plan", plan type `project`, empty focus and description; then issues a token pair
  exactly as sign-in does, and publishes `user.created` as sign-up does. It returns `201` with the
  tokens, their lifetimes and the plan id. *(charter defaults D1, D7, D8)*
- **R21.** **Two bounds.** *(charter default D7)*
  - Per IP: at most `guests.max_new_per_ip_per_hour` successful creations per gin `ClientIP` in
    any rolling hour, counted in memory (lost on restart, per gateway process).
  - Global: at most `guests.max_new_per_day` rows with role `guest` created on the current UTC
    day, counted from `users` at request time.
  Either over → `429 · GUEST_LIMIT_REACHED`, whose detail points to sign-up, and nothing is
  created. A refused attempt doesn't count toward the per-IP bound.
- **R22.** **All or nothing.** If the plan create fails, the guest row is deleted and the request
  answers as the plan create failed (`503 · SERVICE_UNAVAILABLE` when plan-service is
  unreachable). No guest without its plan is left behind, and no tokens are returned.
- **R23.** No guest operation adds a proto message, a plan-service or insights-service change, or a
  change to `common/auth`.

### Claim (gateway)

- **R24.** `POST /api/guest/claim` (`claimGuest`) is protected and takes `{name, email, password}`,
  all required, with the validation and codes sign-up uses. In one statement it sets name, email,
  bcrypt-hashed password and role `member` on the caller's row **only while its role is `guest`**,
  then issues a fresh token pair and returns it as sign-in does (`AuthResponse`, with the new
  `userInfo`). The user id is unchanged, so the plan, items, notes and day plans carry over.
  *(charter default D9)*
- **R25.** A taken email → `409 · ALREADY_EXISTS` (the sign-up conflict code), and the row stays a
  guest. A caller whose role isn't `guest` (already a member, or a claim that lost a race) →
  `403 · FORBIDDEN`, nothing written.
- **R26.** After a claim, the old tokens keep working until they expire (stateless, FS-ZESEF), and
  are a member's tokens from the next request (R14).

### Entitlements (gateway)

- **R27.** `GET /api/me/entitlements` (`getEntitlements`) is protected and returns the caller's
  `role`, `features` (every catalog feature key → on/off for the role), `limits` (every limit key
  → a number, or null for unlimited), `usage` (every limit key → today's count, 0 when none) and
  `day` (the server's UTC date the usage is for). It never generates or writes anything.
  *(charter default D13)*

### Client: trying it

- **R28.** The landing keeps every sign-up CTA as it is. The hero gains a secondary link
  **"Try it free, no account"** to `/try`, beside its existing CTAs, in the `quiet` CTA style; the
  return section gains the same link. *(charter default D14)*
- **R29.** `/try` calls `createGuest`, stores the tokens exactly as sign-in does
  (`src/api/session.ts`), and replaces the route with `/plan/<planId>`. While it runs it shows a
  short "Setting up your free plan…" state. A visitor already signed in (guest or member) is sent
  to `/` (the dashboard home) without calling `createGuest`. *(charter default D14)*
- **R30.** On `429 · GUEST_LIMIT_REACHED`, `/try` shows that the free trial is busy right now and
  offers **Sign up free** (`/auth?tab=signup`) and **Sign in**; on any other failure, a retry and
  the same two links. It never loops.

### Client: entitlements and the guest's UI

- **R31.** The client reads entitlements once per session start and after a claim, and holds them
  in one place every gated UI reads; the server stays the authority. A `403 ·
  FEATURE_NOT_IN_ROLE` from any call refreshes them. *(charter default D13)*
- **R42.** **Entitlements state.** `useEntitlements()` exposes `status: 'pending' | 'loaded' |
  'failed'` and the server's `day` (the UTC date from `getEntitlements`, R27). *(owner decision
  D18)*
  - **pending**: before the first read settles. The member fallback (every feature on, every
    limit unlimited, nothing used) is shown, except a members-only surface that must never fetch
    for a guest (Recommended videos, R45) waits for `loaded`.
  - **loaded**: a read succeeded; `can`, `limit`, `used` and `day` are the server's.
  - **failed**: the read failed. The UI behaves as a member, Customize layout is not locked, and
    the server still refuses with 403 / 429, handled by code (§Edge States).
- **R32.** A guest sees a slim banner on every signed-in page: **"You're trying Fireplace · Sign
  up free to keep your work"**, where "Sign up free" links to `/auth?tab=signup`. A member never
  sees it. *(charter default D13)*
- **R33.** A control whose feature is off for the caller is shown disabled with **"Members only ·
  sign up free"** ("sign up free" links to `/auth?tab=signup`), or hidden where D13 allows: New
  plan (sidebar, My Plans, home, `/create-plan`), sharing (the plan's people), profile editing,
  and the AI controls of `checklist_suggestions`, `note_summaries` and `ai_notes`. A disabled
  control never calls its operation. *(charter defaults D6, D13)* Profile editing is a client
  rule only: no gateway feature gates `updateProfile` (D13 names it, D6 doesn't).
- **R43.** **Deleting a plan** (`plan_delete` off): on My plans the plan card's delete control is
  shown disabled with "Members only · sign up free"; it never opens the delete confirmation and
  never calls `deletePlan`. A plan's member still gets no control (FS-12ZMF R27). *(owner
  decision D16)*
- **R44.** A guest's profile doesn't show "Member since". *(run decision D20)*
- **R34.** **Recommended videos for a guest** (`video_recommendations` off): the plan layout treats
  `videos` as hidden whatever the stored layout says, so the block is never rendered and its
  videos are never fetched. In edit mode the chooser lists **Recommended videos** disabled, with
  "Members only · sign up free", and no Show and no drag grip. A layout the guest saves stores
  `videos` hidden. *(charter default D12)*
- **R45.** The Recommended videos block renders, and so fetches, only when `status === 'loaded'
  && can('video_recommendations')`, so a guest never fetches videos while entitlements are
  pending. A member sees the block once the read lands. When the read failed the block isn't
  rendered either: by this rule it is the one surface that doesn't take R42's member behavior on
  failure. *(run decision D19)*
- **R35.** **Day plan allowances.** The Day plan card reads `usage` and `limits` for
  `day_plan_generations_per_day` (FireIntelligence) and `custom_day_plan_generations_per_day`
  (Order my day). With a numeric limit it shows how many are left today; at zero, or on `429 ·
  ALLOWANCE_EXHAUSTED`, Plan my day / Order my day are disabled with "Today's free plans are used ·
  sign up free for more", and the stored day plan stays on screen. Build it myself, ticks, skips
  and settings stay usable. Unlimited shows nothing new. *(charter default D6)*
- **R46.** **The day turns over.** The Day plan card re-reads entitlements when the server `day`
  it holds isn't today's UTC date: when the tab regains focus or becomes visible, and before a
  press of Plan my day or Order my day. So a tab open across 00:00 UTC shows the reset allowance
  and doesn't refuse a press on yesterday's count. *(run decision D21)*

### Client: the guest board

- **R36.** For a guest (`drawing_board_sync` off), `/board` is the same editor, loaded from and
  autosaved to `localStorage` only, one board per browser, and it makes no board call
  (`getBoard`, `saveBoard`, `deleteBoard`, `getDrawingBoardLink`). Clear board clears the local
  copy. The clip note isn't shown (there is no link). *(charter default D10)*
- **R37.** **Guest Save to plan** (`drawing_save_to_plan` off): Save to plan opens a dialog headed
  "Save to plan" that says a drawing is saved into a plan as a copy beside its items, that the
  free trial plan can't hold drawings, and that signing up is free and keeps this board and
  unlocks saving. Its buttons are **Cancel** and **Sign up, it's free**, which goes to
  `/auth?tab=signup`. It makes no server call. *(charter default D11)*

### Client: claiming

- **R38.** In a guest session, `/auth?tab=signup` (and `/auth`'s Sign Up tab) shows the sign-up
  form, headed so it's clear the trial is kept, and submitting it calls `claimGuest` instead of
  sign-up. On success it stores the new tokens as sign-in does, refreshes entitlements, uploads
  the local board (R39) and goes to the guest's plan. Errors show as sign-up shows them; a
  `409 · ALREADY_EXISTS` says the email already has an account and offers Sign in.
  *(charter default D9)*
- **R39.** **The board is uploaded once.** After a successful claim, if a local guest board holds
  shapes, the client saves it as the member's board (`putDrawingBoard`, version 0) and clears the
  local copy only after that save succeeds. If the save fails, the local copy stays and the upload
  is retried the next time `/board` opens in that member session; once uploaded or cleared it is
  never uploaded again. *(charter default D10)*
- **R40.** Sign in from a guest session signs into that account; the guest's tokens are
  replaced and its work stays on the guest account, out of reach (D15). The local board isn't
  uploaded on a sign-in.

### Errors

- **R41.** `common/errcode` gains `FEATURE_NOT_IN_ROLE` (403), `ALLOWANCE_EXHAUSTED` (429) and
  `GUEST_LIMIT_REACHED` (429); the client's code list (`src/api/client.ts`) gains the same three.
  *(charter defaults D4, D7)*

## User Stories

1. As a visitor on the landing, I want a "Try it free, no account" link beside sign-up, so that I
   can see Fireplace before handing over an email.
2. As a visitor, I want trying it to drop me straight into a ready plan, so that I don't start at
   an empty screen.
3. As a guest, I want to add items, notes and milestones to my free plan and have them saved, so
   that the trial feels real.
4. As a guest, I want to search, use the calendar and arrange the plan's layout, so that I see how
   I'd use it every day.
5. As a guest, I want FireIntelligence to plan my day, so that I try the AI the product is about.
6. As a guest, I want to redo my day plan once, so that a bad first draw isn't the end.
7. As a guest, I want to build my day by hand and order it with FireIntelligence a couple of times,
   so that I see both day plans.
8. As a guest, I want to see how many free AI plans I have left today, so that I'm not surprised
   by a refusal.
9. As a guest, I want a clear sign-up line when today's allowance is used, so that I know how to
   get more.
10. As a guest, I want to sketch on the drawing board, so that I can try it without an account.
11. As a guest, I want my board to survive a reload in this browser, so that I don't lose a sketch.
12. As a guest pressing Save to plan, I want to be told drawings live in plans, that my trial plan
    can't hold one, and that signing up is free, so that I know what to do.
13. As a guest, I want to see that Recommended videos exist but are for members, so that I know
    what signing up adds.
14. As a guest, I want New plan and Share to say "Members only · sign up free", so that I'm not
    lost wondering why they don't work.
15. As a guest, I want a banner saying I'm trying Fireplace and how to keep my work, so that I
    don't lose it by accident.
16. As a guest, I want to sign up from the trial and keep my plan, items, notes and day plans, so
    that my trial wasn't wasted.
17. As a guest signing up, I want my local board to become my account's board, so that my sketch
    comes with me.
18. As a guest whose email already has an account, I want to be told so and offered Sign in, so
    that I don't create a duplicate.
19. As a new member who was a guest, I want every feature on at once, without signing in again, so
    that the upgrade is seamless.
20. As a member, I want nothing about my account to change, so that guests cost me nothing.
21. As a signed-in visitor opening /try, I want to land on my dashboard, so that I don't make a
    stray guest.
22. As the owner, I want features and limits per role in one YAML file, so that I can change what
    guests get without a code change.
23. As the owner, I want a broken policy file to stop the gateway from starting, so that a typo
    never opens a feature.
24. As the owner, I want the policy read through an interface, so that an admin panel can replace
    the file later.
25. As the owner, I want guest creation bounded per IP and per day, so that a public endpoint can't
    mint unlimited model-calling accounts.
26. As the owner, I want every operation classified as gated or ungated by a test, so that a new
    endpoint never slips past the policy.
27. As the owner, I want allowances counted per UTC day with failed generations given back, so
    that guests are charged only for what they got.
28. As a client developer, I want one entitlements read, so that every gated control reads the
    same truth.
29. As a client developer, I want stable codes for "not in your role", "allowance used" and
    "trial busy", so that the UI switches on code, never on text.
30. As an operator, I want guest rows to read safely everywhere users are read, so that a NULL
    email never breaks a page.
31. As a guest, I want deleting my free plan to say "Members only · sign up free", so that I can't
    strand myself with no plan and no way to make one.
32. As a guest whose plan has nothing to plan, I want pressing Plan my day not to cost me one of
    today's free plans, so that I'm charged only for a real draw.
33. As a guest who keeps a tab open past midnight UTC, I want the Day plan card to show today's
    fresh allowance, so that yesterday's count doesn't refuse me.
34. As a guest, I want the plan page never to start loading videos before it knows my role, so
    that a members-only feature never reaches me.

## Acceptance Criteria

Schema and reads
- [ ] After migration 000027 every pre-existing user has role `member`; inserting a role other
  than `guest`/`member` fails; two rows with NULL email coexist.
- [ ] `GetByID`, `GetByEmail`, `GetByIDs` and `ListAll` return a guest row (NULL email and
  password) without error, with email `""`; `getProfile`, `getUser`, `listUsers` and
  `listPlanMembers` answer 200 with a guest present.
- [ ] Sign-in with an empty email or any email never authenticates a guest.
- [ ] The down migration fails while a guest row exists, and succeeds when none does.

Policy
- [ ] The embedded `roles.yaml` loads and equals R9/R10/R8's defaults.
- [ ] Boot fails, naming the problem, for each of: unknown role, missing role, unknown feature key,
  missing feature key, unknown limit key, missing limit key, non-boolean feature, negative or
  non-integer limit, unknown top-level key, non-positive `guests` value, unreadable
  `ROLE_POLICY_FILE`.
- [ ] With `ROLE_POLICY_FILE` pointing at a file that turns `video_recommendations` on for guests,
  a guest's `getSuggestedVideos` is served.
- [ ] Enforcement, entitlements and guest creation are constructed with a `Policy` value; a fake
  `Policy` in tests drives them with no file.
- [ ] The classification test fails when an operation is added to the API without a catalog or
  ungated entry, and when the catalog names an unregistered operation.

Enforcement
- [ ] A guest calling each operation of `plan_create`, `plan_sharing`, `plan_delete`, `drawing_board_sync`,
  `drawing_save_to_plan`, `video_recommendations`, `checklist_suggestions`, `note_summaries` and
  `ai_notes` gets `403 · FEATURE_NOT_IN_ROLE`, and the downstream fake records no call.
- [ ] A guest's `createPlan` with an invalid body still gets 403, not 422.
- [ ] A guest's `deletePlan` on its own plan gets `403 · FEATURE_NOT_IN_ROLE`, plan-service records
  no access check and no delete, and the plan is still listed; a member owner's `deletePlan` is
  served as today. *(D16)*
- [ ] A guest calling an operation of `items`, `notes`, `search`, `calendar`, `plan_layout`,
  `day_plan` and `custom_day_plan` is served as a member is.
- [ ] A member calling any gated operation is served; an ungated operation performs no role read.
- [ ] A gated call whose user row is gone answers `401 · UNAUTHENTICATED`.
- [ ] After `claimGuest`, the old guest access token calling `createPlan` is served.
- [ ] `openapi.yaml` lists 403 on every gated operation and 429 on `planMyDay` and
  `orderCustomDayPlan`.

Allowances
- [ ] A guest's third `planMyDay` of a UTC day that drew with `source: ai` twice gets
  `429 · ALLOWANCE_EXHAUSTED` and insights is not called.
- [ ] A `planMyDay` that returns `source: rules`, a stored plan (`generatedAt` before the
  reservation) or an error leaves the guest's count where it was.
- [ ] A `planMyDay` that returns a `source: ai` plan with no unticked entries (empty, or every
  entry ticked today) leaves the guest's count where it was; one with at least one unticked entry
  adds one. *(D17, amended)*
- [ ] An `orderCustomDayPlan` with outcome `kept` or an error leaves the count; `ordered` adds one;
  the third `ordered`-bound call of the day is refused 429.
- [ ] Two concurrent `planMyDay` calls at count 1 of 2: exactly one reaches insights.
- [ ] A member's `planMyDay` writes no `ai_allowance_usage` row.
- [ ] The count resets at 00:00 UTC (a reservation on a new UTC day starts at 1).

Guest creation and claim
- [ ] `createGuest` returns 201 with tokens and a plan id; the plan is named "My free plan", type
  `project`, owned by the guest; `getEntitlements` with the token says role `guest`.
- [ ] The fourth `createGuest` from one IP within an hour, and the 101st guest of a UTC day, get
  `429 · GUEST_LIMIT_REACHED` and create no row.
- [ ] When plan-service fails the plan create, no guest row remains and no tokens are returned.
- [ ] `claimGuest` with a free email returns tokens; the row keeps its id, has role `member`, the
  given name and email; the guest's plan and items are listed by the new tokens; sign-in with the
  new email and password works.
- [ ] `claimGuest` with a taken email → `409 · ALREADY_EXISTS`, row still a guest.
- [ ] `claimGuest` by a member → `403 · FORBIDDEN`; two concurrent claims → one 200, one 403.
- [ ] `getEntitlements` returns every catalog feature and limit key; a guest's `usage` reflects
  today's count; a member's limits are null.

Client
- [ ] The landing hero and return section show "Try it free, no account" linking to `/try`, and
  every sign-up CTA is unchanged.
- [ ] `/try` signed out: calls `createGuest` once, stores tokens, lands on `/plan/<planId>`.
  Signed in: goes to `/` with no `createGuest` call. On `GUEST_LIMIT_REACHED`: shows Sign up
  free and Sign in, no retry loop.
- [ ] A guest sees the banner with "Sign up free" → `/auth?tab=signup`; a member doesn't.
- [ ] For a guest, New plan, Share, profile editing and the three AI controls are disabled with
  "Members only · sign up free" (or hidden) and make no call.
- [ ] For a guest, the plan page renders no Recommended videos block and makes no
  `getSuggestedVideos` call, even with a stored layout showing it; edit mode lists it disabled
  with "Members only · sign up free" and no Show or grip.
- [ ] The Day plan card shows remaining free plans for a guest, and at zero or on
  `ALLOWANCE_EXHAUSTED` disables Plan my day / Order my day with the sign-up line while Build it
  myself still works.
- [ ] A guest's `/board` draws, survives reload from `localStorage`, and makes no `/api/board`
  call; Save to plan opens the guest dialog with the three statements and "Sign up, it's free" →
  `/auth?tab=signup`, with no server call.
- [ ] Signing up from a guest session calls `claimGuest`, not `signup`; on success the local board
  is saved with `putDrawingBoard` (version 0) and then cleared; on a failed save it stays and is
  retried on the next `/board` open.
- [ ] A `403 · FEATURE_NOT_IN_ROLE` refreshes entitlements; UI switches on the three new codes,
  never on `detail`.
- [ ] For a guest, each owned plan's delete control on My plans is disabled with "Members only ·
  sign up free"; pressing it opens no confirmation and makes no `deletePlan` call. For a member
  owner it deletes as today. *(D16, R43)*
- [ ] `useEntitlements()` reports `status` `pending` before the first read, `loaded` with the
  server's `day` after it succeeds, and `failed` when it fails; on `failed` gated controls show
  their member state and Customize layout isn't locked. *(D18, R42)*
- [ ] With entitlements pending, the plan page renders no Recommended videos block and makes no
  `getSuggestedVideos` call; once loaded as a member it renders and fetches. *(D19, R45)*
- [ ] A guest's profile shows no "Member since"; a member's does. *(D20, R44)*
- [ ] With entitlements holding yesterday's `day`, the Day plan card re-reads them on focus /
  visibility and before a Plan my day or Order my day press, and shows the reset allowance.
  *(D21, R46)*

## Edge States

| Case | Behavior |
|---|---|
| Guest's tokens lost (cleared storage, other browser) | The guest's data is unreachable; nothing cleans it (D15). `/try` makes a new guest, within the bounds. |
| Guest's refresh token expires (720h) | The session ends as any session does (FS-ZESEF); the data is out of reach (D15). |
| Many guests behind one IP (office, school) | The fourth in an hour gets `GUEST_LIMIT_REACHED` with sign-up offered. Accepted (D7). |
| Gateway restarts | The per-IP counts reset; the global per-day count, read from `users`, doesn't. |
| `X-Forwarded-For` spoofed by a client reaching the gateway directly | `ClientIP` trusts it today, so the per-IP bound can be evaded; the global bound still holds. Trusted-proxy configuration is out of scope (see Out of Scope). |
| Two creations race at the global bound | Both may pass the count; the day can overshoot by the concurrent creations. Accepted: the per-IP bound and the next request's count limit it. |
| A claimed guest | Leaves the guest count for its creation day (counted from role), freeing a slot. Accepted. |
| Guest deletes its one plan | Blocked (D16). The delete control on My plans shows "Members only · sign up free" and never fires; a direct `deletePlan` call gets `403 · FEATURE_NOT_IN_ROLE` before plan access is asked, and the plan stays. |
| Guest is added as a plan's member by someone | Impossible: members are added by email and a guest has none. |
| Role read fails (database down) on a gated operation | `503 · SERVICE_UNAVAILABLE`; the operation is not served (fail closed). |
| Allowance give-back fails | Logged; the user loses one allowance for the day. Never surfaced. |
| `planMyDay` refused by insights' own cap first | Insights' 429 is returned and the allowance is given back. |
| Day rolls over (UTC) between reserve and give-back | The give-back targets the reservation's day row. |
| Guest's layout stored with videos visible (default) | The client hides videos for the guest without saving; a save from edit mode stores it hidden. After a claim, Recommended videos stays hidden until shown. |
| Claim while the board upload fails | The claim stands; the local board stays and is retried on the next `/board` open (R39). |
| Claim, then the member's board already has a document | Impossible on first claim (no board row for a guest); if a save conflicts (`409 · VERSION_CONFLICT`), the local copy stays and the client doesn't overwrite. |
| A local guest board left by an abandoned guest | It stays in `localStorage`; the next guest in that browser sees it (one per browser). It's never uploaded on a plain sign-in. |
| Entitlements read fails on the client | `status` is `failed` (R42): gated controls show their member state and Customize layout isn't locked; Recommended videos still isn't rendered (R45). The server still refuses with 403/429, which the UI handles by code. |
| Entitlements still pending on first load | The member fallback shows; Recommended videos waits for `loaded`, so a guest never fetches videos in that window (R45). |
| Tab open across 00:00 UTC | The card holds yesterday's `day`; on focus / visibility, or before a Plan my day / Order my day press, it re-reads entitlements and shows today's reset allowance (R46). A press the server refuses with 429 anyway is handled by code. |
| `planMyDay` on a plan with nothing to plan | Nothing open or due: insights saves an AI-sourced empty plan without a model call. Every slot already ticked today, or every item done: insights saves an AI-sourced plan with a fresh `generatedAt` holding only the pinned, ticked entries, again without a model call. Either way the plan has no unticked entries and the gateway gives the reservation back (R18, D17 amended). |
| Member opens `/try` | Sent to `/` (D14). |
| Guest opens `/create-plan` directly | The page shows the "Members only · sign up free" state and no form submits. |
| Policy file turns a feature off for members | Members get 403 on it, like guests; the client hides or disables it the same way. |

## API surface

New resources, field-level. Every error row is `status · code` (problem+json, ADR-0004). Shape
failures are `422 · VALIDATION_FAILED` as everywhere (ADR-0005).

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `createGuest` | `POST /api/guest` (public) | — | none | `201` `GuestSession {accessToken: string, refreshToken: string, accessExpiresIn: int64 (ns), refreshExpiresIn: int64 (ns), planId: uuid}` | `429 · GUEST_LIMIT_REACHED` · `503 · SERVICE_UNAVAILABLE` |
| `claimGuest` | `POST /api/guest/claim` (bearer) | — | `{name: string (required, non-empty), email: string (required), password: string (required)}`; no id, no role | `200` `AuthResponse` (as `signin`) | `401 · UNAUTHENTICATED` · `403 · FORBIDDEN` (caller isn't a guest) · `409 · ALREADY_EXISTS` (email taken) · `400` sign-up's validation codes · `422 · VALIDATION_FAILED` · `503 · SERVICE_UNAVAILABLE` |
| `getEntitlements` | `GET /api/me/entitlements` (bearer) | — | — | `200` `Entitlements {role: "guest" \| "member", features: {<feature key>: boolean} (every key of R9), limits: {<limit key>: integer ≥ 0 \| null} (every key of R10; null = unlimited), usage: {<limit key>: integer ≥ 0}, day: date (server UTC)}` | `401 · UNAUTHENTICATED` · `503 · SERVICE_UNAVAILABLE` |

Changed, endpoint-level:

| Ops | Change |
|---|---|
| The 53 gated operations of R9 | Gain `403 · FEATURE_NOT_IN_ROLE` (documented 403 added from the catalog). Request and response shapes unchanged. |
| `planMyDay`, `orderCustomDayPlan` | Also gain `429 · ALLOWANCE_EXHAUSTED` (429 is already documented for both). |
| Every response carrying a user's `email` | Unchanged schema; a guest's is `""`. |

## Out of Scope

- An admin panel for the policy (future; the `Policy` interface is its seam). (charter Out)
- A cleanup job for abandoned guests. (charter Out, D15)
- Paid tiers and any role beyond `guest` and `member`. (charter Out)
- Hardening the shared `JWT_SECRET`, and configuring gin's trusted proxies for `ClientIP`.
  (charter Out; the latter noted in Edge States)
- Any proto, plan-service or insights-service change; any change to `common/auth`'s verifier.
  Insights' own caps are unchanged and remain the platform ceiling. (charter Bounds)
- Gating the plan drawing operations (`getPlanDrawing`, `putPlanDrawing`,
  `getPlanDrawingThumbnail`): a guest plan never holds a drawing, since every drawing arrives
  through `drawing_save_to_plan`.
- A server-side check on `updateProfile` for guests (client-only per D13).
- Moving a guest's work to an existing account on sign-in (R40).
- Refresh-token revocation on claim.
- Updating the legacy `users` table block in `services/api-gateway/SPECIFICATION.md`; that is
  `spec-update`'s job when this ships.

## Open items for the owner

These aren't settled by the charter and are specified above in their most conservative form,
without a new decision:

1. **Step suggestions and brief refresh** have no gateway operation today; their keys exist so
   FS-DF4ZB's operations land gated. If FS-DF4ZB is dropped, the keys can go.
