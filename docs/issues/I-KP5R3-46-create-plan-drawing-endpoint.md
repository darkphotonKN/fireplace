---
id: I-KP5R3-46
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 46: createPlanDrawing, POST /api/plans/{id}/drawings over plan-service's existing CreateDrawing, gated like Save to plan, with the contract regenerated"
---
Implements FS-KP5R3 §Change: Create a drawing from a card (§Requirements R224, R225, §API surface, §Acceptance Criteria)

## What to Build

One additive gateway operation. No proto, plan-service or migration change.

- **Operation** in `services/api-gateway/internal/gateway/plan/typed_drawings.go`, registered in
  `RegisterDrawingOperations` beside getPlanDrawing / putPlanDrawing: `createPlanDrawing`, POST
  `/api/plans/{id}/drawings`, `DefaultStatus` 201, body `CreatePlanDrawingReq {title, document,
  thumbnail}` (writable only; `document` published as a required object with
  `drawingDocumentSchema`, `thumbnail` as format byte, no `maxLength` on title), wrapped in
  `apierr.LimitBody(..., DrawingMaxBodyBytes, errcode.DrawingTooLarge)` (2 MiB). Response
  `PlanDrawingCreatedResp {item: ChecklistItemResponse, version}`.
- **Order:** the existing `authorize` (identity, then `access.RequireMember`: none → 404), then
  `CreateDrawing(planID, userID, NewDrawing{Title, Document, Thumbnail, ThumbnailType:
  ThumbnailType(thumbnail)})`; errors through `apierr.ProblemFor` (InvalidArgument → 400
  `VALIDATION_FAILED`, NotFound → 404, unavailable → 503). Add `CreateDrawing` to the
  `PlanDrawingsClient` interface (`*Client` already has it). No board or link read.
- **Role** (R225): add `createPlanDrawing` to `DrawingSaveToPlan` in
  `internal/entitlements/catalog.go`, so the feature check answers `403 · FEATURE_NOT_IN_ROLE`
  for a guest before the body is read and R11's classification test passes; the 403 joins the
  documented errors from the catalog (`config/api.go`, FS-Y3QMN R15) with no per-op edit.
- Description text on the op states owner-or-member, placed last at version 1, 400 / 404 / 413
  as above, not idempotent.
- **Contract (generated, never hand-edited):** run `make openapi client` in
  `services/api-gateway` to regenerate `services/api-gateway/openapi.yaml` and
  `client/src/api/generated/schema.d.ts`, then `make gates` (openapi-diff, lint-contract,
  client-diff, openapi-breaking) must pass with no breaking change. Keep the regenerated files
  with the handler change. Contract hotspot: serial with any other slice that regenerates.

## Acceptance Criteria

- [ ] Owner and member: 201, `item.type` `drawing`, version 1, placed last in the plan's top-level
      order.
- [ ] Stranger or unknown plan: 404, nothing created. Guest: 403 `FEATURE_NOT_IN_ROLE` before the
      body is validated.
- [ ] Empty or 201-character title (after trimming), or a thumbnail that isn't WebP/PNG ≤ 100 KiB:
      400 `VALIDATION_FAILED`.
- [ ] Non-object document, missing field, unknown member, bad uuid: 422 `VALIDATION_FAILED`.
- [ ] Body over 2 MiB: 413 `DRAWING_TOO_LARGE`. plan-service down: 503 `SERVICE_UNAVAILABLE`.
- [ ] The board row and its link are untouched.
- [ ] `catalog_test.go` passes with the new op classified.
- [ ] `make openapi client` output is in the change; `make gates` passes; `go test ./...` in
      services/api-gateway passes.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Create a drawing from a card: R224, R225, §API surface (createPlanDrawing,
`CreatePlanDrawingReq`, `PlanDrawingCreatedResp`); R38 and R47 as referenced.

Files expected: `services/api-gateway/internal/gateway/plan/typed_drawings.go`,
`services/api-gateway/internal/gateway/plan/typed_drawings_test.go`,
`services/api-gateway/internal/entitlements/catalog.go`,
`services/api-gateway/internal/entitlements/catalog_test.go`, `services/api-gateway/config/api.go`
(only if the wiring needs it; the deps already carry `PlanDrawings`),
generated: `services/api-gateway/openapi.yaml`, `client/src/api/generated/schema.d.ts`.

## TDD Approach

- RED: `typed_drawings_test.go`: POST with a fake `PlanDrawingsClient` whose `CreateDrawing`
  returns an item → expect 201 `{item, version: 1}`; a stranger → 404 and `CreateDrawing` not
  called.
- GREEN: register the op; then the error-mapping and 413 cases; then the catalog test.
