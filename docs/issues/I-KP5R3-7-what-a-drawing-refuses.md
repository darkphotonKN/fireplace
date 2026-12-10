---
id: I-KP5R3-7
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-6]
labels: [feature]
title: "FS-KP5R3 slice 7: a drawing refuses done, nesting, conversion, dates and duplicate (ITEM_IS_A_DRAWING)"
---
Implements FS-KP5R3 §Requirements (R43, R44, R63 ITEM_IS_A_DRAWING), §API surface (Changed operations)

## What to Build

A drawing behaves as D12 says on the existing item operations: never done, never nested, never
converted, dated or duplicated. It can still be renamed, archived, deleted and reordered.

In `checklistitem/service.go`, each refusal is a `FailedPrecondition` carrying ErrorInfo
`ITEM_IS_A_DRAWING` (the way `NOTE_HAS_COMMENTS` is sent), and nothing is written:
- `Update`: `done: true` on a drawing; a `parent_id` on a drawing; any item whose new parent is a
  drawing (`validateParent`); a `type` change on a drawing.
- `UpdateDates`: any date on a drawing.
- `Duplicate`: a drawing.
- `Create` with a drawing parent → the same code.

Add `ItemIsADrawing Code = "ITEM_IS_A_DRAWING"` (400) to `common/errcode/errcode.go`. Check the
gateway's mapping of that ErrorInfo to `400 · ITEM_IS_A_DRAWING` (as `NOTE_HAS_COMMENTS` maps),
add it to the client's `ErrorCode` list, and declare it in the descriptions of
updateChecklist, updateChecklistDates and duplicateChecklist if the typed operations list their
codes there. Rename, archive, delete and reorder need no change. Pin them with tests.

## Acceptance Criteria

- [ ] Service tests: each refusal above → `FailedPrecondition` + `ITEM_IS_A_DRAWING`, with the
      stored row unchanged.
- [ ] Rename (description), archive, unarchive, reorder and delete work on a drawing. Delete removes
      its `plan_drawings` row (cascade).
- [ ] Gateway: PATCH `done: true` on a drawing → `400 · ITEM_IS_A_DRAWING` problem+json.
- [ ] If the operations' declared errors changed: `make openapi client` and `make gates` pass.
- [ ] `make test` passes in plan-service and api-gateway.

## Blocked By

- I-KP5R3-6 (the `drawing` type exists)

## Expected files

- `services/plan-service/internal/checklistitem/service.go`
- `services/plan-service/internal/checklistitem/service_drawing_test.go` (new)
- `services/plan-service/internal/checklistitem/handler.go` (if the ErrorInfo mapping lives there)
- `common/errcode/errcode.go`
- `services/api-gateway/internal/apierr/*` (only if the code needs an explicit mapping)
- `services/api-gateway/internal/gateway/plan/typed_checklists.go` (operation docs)
- `client/src/api/client.ts` (ErrorCode)
- **Possibly regenerated:** `services/api-gateway/openapi.yaml`, `client/src/api/generated/*`

Regenerates contract: **maybe**: openapi only if operation descriptions or declared errors change.
No proto change.

## Spec Reference

FS-KP5R3 §Requirements R43–R44, R63; §API surface "Changed operations"; §Acceptance Criteria
"Plan drawings" (refusals, rename/archive/delete); §Edge States refusal rows; charter default D12.
