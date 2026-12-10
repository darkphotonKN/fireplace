---
id: I-KP5R3-6
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 6: the drawing item type, plan_drawings, and the CreateDrawing/GetDrawing/SaveDrawing/GetDrawingThumbnail RPCs in plan-service"
---
Implements FS-KP5R3 §Requirements (R10, R11, R12, R13, R36–R42, R45), §API surface (gRPC: plan-service; Storage)

## What to Build

plan-service can hold drawings: a `drawing` item with its document and thumbnail beside it, created
whole, read and saved with a version check, and its thumbnail read alone. No gateway yet (slice 8).

**Migration (R36)**, the next free number in `services/plan-service/migrations/`:
- widen `chk_checklist_type` to `('task','note','drawing')`;
- add `chk_drawing_top_level CHECK (type <> 'drawing' OR parent_id IS NULL)` and
  `chk_drawing_undated CHECK (type <> 'drawing' OR (start_date IS NULL AND due_date IS NULL))`;
- create `plan_drawings` (`item_id` PK `REFERENCES checklist_items(id) ON DELETE CASCADE`,
  `document BYTEA NOT NULL`, `thumbnail BYTEA NOT NULL`, `thumbnail_type TEXT NOT NULL CHECK
  (thumbnail_type IN ('image/webp','image/png'))`, `version BIGINT NOT NULL`, `updated_at
  TIMESTAMPTZ NOT NULL DEFAULT now()`).
- The down migration reverses it.

`internal/itemtype`: add `Drawing = "drawing"`.

**Proto** (`common/api/proto/plan/checklist.proto`): add `CreateDrawing`, `GetDrawing`,
`SaveDrawing` and `GetDrawingThumbnail` to `ChecklistService`, with their messages, per §API
surface (`bytes` for document and image, `int64` versions). Run `make proto-gen` with Homebrew
protoc first on PATH. Commit the regenerated Go with the proto.

**Package** `services/plan-service/internal/drawing/` (model, repository, service, handler), shaped
like `internal/notecomment`:
- `CreateDrawing` (R38): one transaction. Check the plan exists (`NotFound`). Insert the item
  (type `drawing`, top-level, `longterm`, undone) **last in its plan**: `sequence` =
  MAX(sequence)+1 over the plan's top-level long-term items, 1 when there are none, computed in
  that transaction. Not the global COUNT+1 the generic item create uses (charter default D19).
  Insert `plan_drawings` at version 1. The title
  is trimmed, 1–200 characters. The document is ≤ 2 MiB and the thumbnail passes R42, else
  `InvalidArgument`. Return the item and version.
- `GetDrawing` / `GetDrawingThumbnail` (R39, R41): `NotFound` unless the item exists, is in
  `plan_id`, is a drawing, and isn't archived.
- `SaveDrawing` (R40): the same `NotFound` rule, then one statement `UPDATE plan_drawings … WHERE
  item_id = $1 AND version = $expected`. No row → `Aborted` with ErrorInfo `VERSION_CONFLICT`.
  Identical document bytes at the current version → no-op (R13). In the same transaction, bump
  `checklist_items.updated_at` (G18).
- **Wiring:** construct the drawing handler in `config/services.go` and embed it in
  `checklistServer` beside items and comments.

## Acceptance Criteria

- [ ] The migration up and down apply on a database with no drawings. The type check accepts
      `drawing`, and the two checks refuse a nested or dated drawing at the database.
- [ ] `CreateDrawing` makes the item and its document atomically (a failure in the second insert
      leaves no item). The title rules, the 2 MiB rule and the thumbnail signature/100 KiB rule
      each give `InvalidArgument`.
- [ ] `CreateDrawing` places the drawing last in its plan: `sequence` = MAX(sequence)+1 over the
      plan's top-level long-term items (1 in an empty plan). A repository test where the plan's
      max sequence differs from the global item count (e.g. after hard deletes, or other plans'
      items) shows the copy after every existing top-level item of its plan (R38).
- [ ] `ListItems`/`GetItem` return the drawing with `type: "drawing"` and no document.
- [ ] `GetDrawing` returns the document bytes unchanged. Missing, archived, a task or note, or
      another plan's → `NotFound`.
- [ ] `SaveDrawing` from the current version → v+1 and a bumped item `updated_at`. Stale →
      `Aborted` + `VERSION_CONFLICT`. Two concurrent saves → one wins (repository test against
      Postgres).
- [ ] `GetDrawingThumbnail` returns the bytes, type and version.
- [ ] A 2 MiB document + 100 KiB thumbnail round-trips through the gRPC handler with default
      server options.
- [ ] Generic `CreateItem`/`UpdateItem` with `type: "drawing"` are still refused (no change in
      `checklistitem`).
- [ ] `make test` and `make proto-gen` are clean, and `go build ./...` passes for every service
      importing the proto.

## Blocked By

None. (The in-flight-files hold is lifted: the owner's item cache is parked, charter D18.)

## Expected files

- `services/plan-service/migrations/0000NN_add_drawing_items.{up,down}.sql` (new)
- `services/plan-service/internal/itemtype/itemtype.go`
- `services/plan-service/internal/drawing/*` (new, with tests)
- `common/api/proto/plan/checklist.proto`
- **Regenerated:** `common/api/proto/plan/checklist.pb.go`, `checklist_grpc.pb.go`
- `services/plan-service/config/services.go` (wiring)

Regenerates contract: **yes, proto** (plane 2). No openapi change.

## Spec Reference

FS-KP5R3 §Requirements R10–R13, R36–R42, R45 (R46 removed, D18); §API surface "gRPC: plan-service", "Storage";
§Acceptance Criteria "Plan drawings (plan-service and gateway)"; ADR-0022 Decision 2.
