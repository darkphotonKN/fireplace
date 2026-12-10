---
id: I-KP5R3-4
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 4: the Drawing board per account, GET/PUT/DELETE /api/board with a version check and the 2 MiB cap, end to end in api-gateway"
---
Implements FS-KP5R3 §Requirements (R9–R18, R63 DRAWING_TOO_LARGE), §API surface (Drawing board: getDrawingBoard, putDrawingBoard, deleteDrawingBoard)

## What to Build

The account's board can be read, autosaved and cleared through the gateway contract. No UI yet
(slice 5). Saving into a plan is slice 9. This slice creates the link columns and returns `link`,
always null for now.

**Storage (R14).** One migration (the next free number in `services/api-gateway/migrations/`):
`drawing_boards` with `user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE`,
`document BYTEA NOT NULL`, `version BIGINT NOT NULL`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT
now()`, `linked_plan_id UUID NULL`, `linked_item_id UUID NULL`, `linked_copy_version BIGINT NULL`,
`linked_board_version BIGINT NULL`, and a CHECK that the four link columns are all null or all
set. Down drops it.

**Package** `services/api-gateway/internal/drawingboard/` (model, repository, service, typed
operations), shaped like `internal/scratchpad`:
- The save is one atomic compare-and-set (R12). With version 0 and no row it inserts v1, else it
  runs `UPDATE … WHERE user_id = $1 AND version = $2`. No row affected → stale → `409
  VERSION_CONFLICT` via `apierr.Conflict`. The same document bytes at the current version is a
  no-op (R13).
- `document` is taken as raw JSON (`json.RawMessage`), schema type object. A non-object is 422
  (R9). It is stored as bytes and returned as the same JSON value.
- Read with no row → `{document: null, version: 0, updatedAt: null, link: null}`, nothing written
  (R15).
- DELETE removes the row and answers 204 either way (R17).

**Size cap (R10).** Set `MaxBodyBytes = 2 MiB` on putDrawingBoard. Add
`DrawingTooLarge Code = "DRAWING_TOO_LARGE"` to `common/errcode/errcode.go` (doc comment in the
file's style). Make a body over the cap leave as `413 · DRAWING_TOO_LARGE` problem+json, not
Huma's default (which maps to `INTERNAL_ERROR` through `apierr.CodeForStatus`). Either map 413 to
the code for operations that opt in, or add an `apierr` 413 helper. Whichever you pick, slices 8
and 9 reuse it, so keep it one seam.

**Contract.** Register the three operations (§API surface), wire them in `config/routes.go` and
`config/api.go`, then run `make openapi client` and `make gates`. Add `DRAWING_TOO_LARGE` to the
client's `ErrorCode` list in `client/src/api/client.ts`.

## Acceptance Criteria

- [ ] The migration up and down apply. Deleting a user deletes their row. The link CHECK refuses a
      partial link.
- [ ] GET empty state; PUT v0 → v1; PUT current → v+1; PUT unchanged → same version; stale →
      `409 · VERSION_CONFLICT`. Two concurrent PUTs from one version → one 200, one 409
      (repository test against Postgres).
- [ ] Exactly 2,097,152 bytes of body is accepted. One byte more → `413 · DRAWING_TOO_LARGE` as
      `application/problem+json`.
- [ ] `document` as array, string or null, a missing or negative `version`, or an unknown member →
      `422 · VALIDATION_FAILED`.
- [ ] The document read back is the same JSON value as sent.
- [ ] DELETE → 204 with and without a row. Unauthenticated → 401 on all three.
- [ ] `make openapi client`, `make gates` and `make test` pass. No existing operation changes shape.

## Blocked By

None

## Expected files

- `services/api-gateway/migrations/0000NN_create_drawing_boards.{up,down}.sql` (new)
- `services/api-gateway/internal/drawingboard/*` (new, with tests)
- `services/api-gateway/internal/apierr/problem.go` (+ test)
- `services/api-gateway/config/routes.go`, `services/api-gateway/config/api.go`
- `common/errcode/errcode.go`
- `client/src/api/client.ts` (ErrorCode)
- **Regenerated:** `services/api-gateway/openapi.yaml`, `client/src/api/generated/*`

Regenerates contract: **yes** (openapi + client). Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R9–R18, R63; §API surface "HTTP: the Drawing board"; §Acceptance Criteria
"Board (api-gateway)"; §Edge States board rows; ADR-0021, ADR-0022.
