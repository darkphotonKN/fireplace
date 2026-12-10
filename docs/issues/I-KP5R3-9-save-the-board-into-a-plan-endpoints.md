---
id: I-KP5R3-9
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-4, I-KP5R3-8]
labels: [feature]
title: "FS-KP5R3 slice 9: save the board into a plan, createBoardCopy and updateBoardCopy with the link, the copy-changed / copy-gone refusals, and the link-only read GET /api/board/link"
---
Implements FS-KP5R3 §Requirements (R27–R31, R33, R34, R75, R76, R63 DRAWING_COPY_CHANGED/GONE/UNLINKED), §API surface (createBoardCopy, updateBoardCopy, getDrawingBoardLink, the problem's `copy` member)

## What to Build

The board can be copied into a plan, and its linked copy updated, through the contract, with D6's
never-overwrite rule. No UI: that is slice 14, unblocked by the owner's pick (D16) and still
behind its issue blockers.

In `internal/drawingboard/`:
- **createBoardCopy** (POST `/api/board/copies`): access seam `RequireMember(planId)` (none →
  404). Read the board row. No row, or `version != boardVersion` → `409 · VERSION_CONFLICT`
  (R27). `CreateDrawing(planId, title, board document, thumbnail)`. Then write the link
  (`planId`, `itemId`, `copyVersion` 1, `boardVersion`) on the board row (R28). Answer 201 `{item,
  link}`. If the link write fails after the copy, answer `503 · SERVICE_UNAVAILABLE`, and leave the
  copy and the old link as they are (R33). *Round 3 (D21) changes this answer to `503 ·
  DRAWING_COPY_UNLINKED` with `copy`, on create and update.*
- **updateBoardCopy** (PUT `/api/board/copy`): no link → `409 · DRAWING_COPY_GONE`. The board
  version check as above. `RequireMember(link.planId)` none → `DRAWING_COPY_GONE` (R34).
  `SaveDrawing(link.planId, link.itemId, board document, thumbnail, expected = link.copyVersion)`:
  `Aborted` → `409 · DRAWING_COPY_CHANGED`, `NotFound` → `409 · DRAWING_COPY_GONE` (R31). On
  success, advance `copyVersion` and `boardVersion`. The title is untouched (G3). Answer 200 `{item,
  link}` (the item is re-read with `GetItem` for the response).
- Codes: add `DrawingCopyChanged` and `DrawingCopyGone` (409) to `common/errcode/errcode.go`,
  attached by the gateway through `apierr.Conflict`. Add both to the client's `ErrorCode`.
- Both operations' bodies are small. Keep the default body limit, but map a 413 as slice 4 does.
- Board reads now return the link (slice 4 already returns the columns).
- **getDrawingBoardLink** (GET `/api/board/link`, R75, charter default D19): a typed operation
  beside the board's three in `typed_drawing_board.go`, answering 200 `DrawingBoardLinkResp`
  `{link}`: the board's link, or `null` with no row or no link. `401 · UNAUTHENTICATED`, `503 ·
  SERVICE_UNAVAILABLE`. It never carries the document, version or `updatedAt`, and the
  repository read behind it selects only the four link columns, so the up-to-2 MiB document is
  never loaded for it. Nothing is written.
- **Client:** `getBoardLink()` in `client/src/api/board.ts` over the generated
  `getDrawingBoardLink`, returning `DrawingBoardLink | null`. The plan page and the drawing page
  (slice 15's clip, G31) use it instead of `getBoard`. No UI in this slice.
- **Contract hotspot:** the new operation and the copy operations change the contract. `make
  openapi client` regenerates `openapi.yaml` and `client/src/api/generated/schema.d.ts`, and
  `make gates` must pass. Commit the regenerated files with the handlers. Serial with the other
  hotspot slices (4 → 8 → 9 → 7).

## Acceptance Criteria

- [ ] New copy: the item is created in the plan with the board's document, the link is set, and
      201 is returned. Board GET shows the link.
- [ ] Stale `boardVersion`, or no board → `409 · VERSION_CONFLICT`, and nothing is created.
- [ ] Stranger plan → 404, and nothing is created.
- [ ] Update: replaces the copy's document, bumps its version, leaves its title, advances the
      link.
- [ ] Update after a direct `SaveDrawing` on the copy → `409 · DRAWING_COPY_CHANGED`. After delete,
      archive, plan delete or member removal → `409 · DRAWING_COPY_GONE`. With no link →
      `DRAWING_COPY_GONE`. Nothing is written in each case.
- [ ] A second copy (same or other plan) moves the link. The earlier copy is unchanged.
- [ ] A link-write failure after a successful copy → 503, the copy exists, the old link is kept
      (test with a failing repository). The code is pinned by round 3.
- [ ] GET `/api/board/link` with no row or no link → 200 `{link: null}`. After a copy → `{link:
      {planId, itemId, copyVersion, boardVersion}}` equal to the board read's link. The body has
      no `document`, `version` or `updatedAt` member, and nothing is written (typed-operation
      test). Without a token → 401.
- [ ] The link read's repository query selects only the link columns (repository test against
      Postgres, or a test pinning the query).
- [ ] `getBoardLink()` returns the link or `null`, and branches on `code` only (vitest).
- [ ] `openapi.yaml` gains `getDrawingBoardLink` and `DrawingBoardLinkResp`, and
      `client/src/api/generated/schema.d.ts` is regenerated from it.
- [ ] `make openapi client`, `make gates`, `make test` pass.

## Round 3 (D21): R33 gets its own code, gateway side

Charter default D21 (FS-KP5R3 D21, R33, R63, R76, §API surface). Rounds 1–2 answer R33's partial
save as a plain `503 · SERVICE_UNAVAILABLE` with no copy id, so the client can't tell "nothing
written" from "the copy stands" and slice 14 guesses from a re-read. This round gives R33 its own
signal. Nothing else about the copy operations changes.

- **The code:** add `DrawingCopyUnlinked Code = "DRAWING_COPY_UNLINKED"` to
  `common/errcode/errcode.go` beside `DrawingCopyGone`, with a doc comment in the file's style:
  503; the copy was written in the plan (created, or the linked copy updated) but the board's
  link wasn't written or advanced; the problem carries `copy`; decided by the gateway (FS-KP5R3
  R33, R63, D21). Add it to the client's `ErrorCode` and `MESSAGES` in `client/src/api/client.ts`
  (a fallback message only; the client switches on `code`).
- **The extension member (R76):** `apierr.Problem` gains an optional `Copy *UnlinkedCopy`,
  tagged `json:"copy,omitempty"`, with `PlanID`, `ItemID` (uuid, `json:"planId"`, `json:"itemId"`,
  both required inside the object, doc tags like the other fields). camelCase like
  `DrawingBoardLink`. `omitempty`, so every other problem body is unchanged. Add a constructor
  beside `Conflict` / `Unavailable` (e.g. `apierr.Unlinked(op, planID, itemID, detail)`) that
  answers 503, `DRAWING_COPY_UNLINKED`, the member, and `errors: []`. One seam: no per-handler
  status switch.
- **The mapping, `copy.go` / `typed_copy.go`:** `notLinked` returns an error that still satisfies
  `errors.Is(err, ErrNotLinked)` and carries the link's `PlanID` and `ItemID` (a small typed error
  wrapping `ErrNotLinked`, read with `errors.As`). `copyProblem` maps it to the new constructor:
  the new copy's id on create, the linked copy's id on update (also when the update's link write
  matched no row because a copy made meanwhile moved the link, `ErrLinkNotWritten`). Every other
  path is unchanged, so a plain `503 · SERVICE_UNAVAILABLE` from these two ops is only "plan-service
  unreachable, nothing written". Check there is no other 503 after a write (round 2 moved the
  update's item read before the save, so there should be none) and say so in the PR.
- **Operation descriptions** (`createBoardCopy`, `updateBoardCopy` in `typed_copy.go`): replace
  "the answer is 503 SERVICE_UNAVAILABLE" for the partial save with "503 DRAWING_COPY_UNLINKED, with
  `copy` naming the copy that stands", and state that 503 SERVICE_UNAVAILABLE means nothing was
  written. The `Errors` lists already include 503.
- **Comment (from round 2's review):** `copy.go`'s item-read comment (line ~135, "…so the item read
  here, at the save's updatedAt, is the copy as saved.") overclaims. Soften it to "…is the copy as
  saved, except a concurrent item edit."
- **Contract:** `make openapi client` regenerates `openapi.yaml` (the `Problem` schema gains the
  optional `copy` object; both ops' descriptions change) and `client/src/api/generated/schema.d.ts`.
  `make gates` must pass with **no oasdiff errors**: an optional response property and a new
  code are additive. No `.oasdiff-ignore` entry. Commit the regenerated files with the handlers.
  Contract hotspot: serial with any other slice regenerating.
- **Not in this round:** `client/src/api/board.ts` (its doc comments and the touched-today stamp
  on R33 are slice 14's round 2), any UI.

### Round 3 acceptance

- [ ] `errcode.go` has `DRAWING_COPY_UNLINKED` with its doc comment. The client's `ErrorCode`
      has it.
- [ ] Create with a failing link write → 503, `Content-Type: application/problem+json`, `code:
      DRAWING_COPY_UNLINKED`, `copy: {planId, itemId}` = the created item, `errors: []`. The copy
      exists, and the board's link is unchanged (typed-operation test with a failing repository).
- [ ] Update with a failing link write → the same code, `copy` = the linked copy. The copy holds the
      new document, and the link's `copyVersion` and `boardVersion` are unchanged.
- [ ] Update whose link moved meanwhile (the replacing write matches no row) → the same code naming
      the updated copy. The newer link stays.
- [ ] Plan-service unavailable on `CreateDrawing` / `SaveDrawing` → `503 · SERVICE_UNAVAILABLE`,
      and the body has **no** `copy` key. Nothing written.
- [ ] Every other problem leaves without a `copy` key (an `apierr` test on the shared model).
- [ ] `copy.go`'s item-read comment says "except a concurrent item edit".
- [ ] `make openapi client`, `make gates` (no breaking change), `make test` pass. `openapi.yaml`
      and `schema.d.ts` are regenerated and committed together.

## Blocked By

- I-KP5R3-4 (the board package and table)
- I-KP5R3-8 (the gateway's plan client drawing methods; serializes the openapi regeneration)

## Expected files

Rounds 1–2:
- `services/api-gateway/internal/drawingboard/{copy.go,typed_copy.go,typed_copy_test.go,model.go,repository.go,repository_test.go,service.go}`
- `services/api-gateway/internal/drawingboard/{typed_drawing_board.go,typed_drawing_board_test.go}`:
  the link-only read
- `services/api-gateway/internal/gateway/plan/{typed_drawings.go,typed_drawings_test.go}`
  (`ThumbnailType` exported, `CreateDrawing` on the plan client)
- `services/api-gateway/internal/apierr/problem.go`
- `services/api-gateway/config/{routes.go,api.go,drawing_board_test.go}` (the plan client
  dependency)
- `common/errcode/errcode.go`
- `client/src/api/client.ts` (ErrorCode)
- `client/src/api/board.ts` + `board.test.ts` (`getBoardLink`)
- **Regenerated:** `services/api-gateway/openapi.yaml`, `client/src/api/generated/schema.d.ts`

Round 3 (D21):
- `common/errcode/errcode.go` (`DRAWING_COPY_UNLINKED`)
- `services/api-gateway/internal/apierr/{problem.go,apierr_test.go}` (the `copy` member and its
  constructor)
- `services/api-gateway/internal/drawingboard/{copy.go,typed_copy.go,typed_copy_test.go}`
- `client/src/api/client.ts` (ErrorCode, MESSAGES)
- **Regenerated:** `services/api-gateway/openapi.yaml`, `client/src/api/generated/schema.d.ts`
- Not touched: `client/src/api/board.ts` (slice 14 round 2's)

Regenerates contract: **yes** (openapi + client; a contract hotspot, serial with 4, 8 and 7).

## Spec Reference

FS-KP5R3 §Requirements R27–R34, R63, R75, R76; §Decisions G1–G4, G13, G31, D19, D21; §API surface
createBoardCopy, updateBoardCopy, getDrawingBoardLink, the problem's `copy` member, Changed operations; §Acceptance Criteria "Save to plan" (server rows); §Edge States save-to-plan rows;
ADR-0022 Decision 5.
