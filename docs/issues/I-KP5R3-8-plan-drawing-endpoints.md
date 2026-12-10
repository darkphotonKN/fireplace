---
id: I-KP5R3-8
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-4, I-KP5R3-6]
labels: [feature]
title: "FS-KP5R3 slice 8: plan drawing endpoints in the gateway (GET/PUT drawing, GET thumbnail) and the item type gains drawing"
---
Implements FS-KP5R3 §Requirements (R9–R12, R37, R47, R48), §API surface (HTTP: plan drawings; Changed operations: item `type`)

## What to Build

An owner or member can read and save a plan drawing and fetch its thumbnail over HTTP. Every item
response may now say `type: "drawing"`.

- **Operations** (Huma, typed, strict bodies) in `internal/gateway/plan/typed_drawings.go`:
  `getPlanDrawing`, `putPlanDrawing`, `getPlanDrawingThumbnail`, per §API surface. All ask the
  access seam (`RequireMember`) first, so a stranger or a missing plan gets `404 · NOT_FOUND`.
- **putPlanDrawing**: `MaxBodyBytes = 2 MiB`, with the 413 → `DRAWING_TOO_LARGE` seam from slice
  4. `document` is raw JSON, schema object. `thumbnail` is `format: byte` (base64). The thumbnail
  type comes from its leading bytes. plan-service decides validity (R42 → 400). `Aborted` →
  `409 · VERSION_CONFLICT`. The response doesn't echo the document.
- **getPlanDrawingThumbnail**: the raw image with its content type, `ETag: "<version>"` and
  `Cache-Control: private, no-cache`. A matching `If-None-Match` → 304 with no body (R48).
- **plan client** (`internal/gateway/plan/client.go` / `adapter.go`): the four RPCs as methods,
  identity injected as on every call (ADR-0001). Keep the default call options (R11).
- **Item `type`** in `ChecklistItemResponse` (`internal/gateway/plan/model.go`): enum gains
  `drawing`. The create/update request enums and the list `?type=` filter stay `task,note`.
- `make openapi client`, `make gates` (an enum value added to a response is non-breaking).

## Acceptance Criteria

- [ ] Owner and member GET/PUT/thumbnail succeed. Stranger and missing plan → 404. Unauthenticated
      → 401. Bad uuid → 422.
- [ ] Missing, archived, non-drawing or other-plan item → 404 on all three.
- [ ] PUT stale → `409 · VERSION_CONFLICT`. Over 2 MiB → `413 · DRAWING_TOO_LARGE`. Bad thumbnail
      → `400 · VALIDATION_FAILED`. Non-object document → 422.
- [ ] Thumbnail: 200 with the right `Content-Type`, `ETag`, `Cache-Control`. `If-None-Match`
      matching → 304.
- [ ] A 2 MiB document + 100 KiB thumbnail succeeds end to end against plan-service with default
      gRPC options (one test with a real-size payload).
- [ ] Item responses accept `type: "drawing"` (typed transport test). Create with `type:
      "drawing"` is still refused.
- [ ] `make openapi client`, `make gates`, `make test` pass.

## Blocked By

- I-KP5R3-4 (the `DRAWING_TOO_LARGE` code and 413 seam; serializes the openapi regeneration)
- I-KP5R3-6 (the RPCs)

## Expected files

- `services/api-gateway/internal/gateway/plan/typed_drawings.go` + test (new)
- `services/api-gateway/internal/gateway/plan/client.go`, `adapter.go`
- `services/api-gateway/internal/gateway/plan/model.go` (item `type` enum)
- `services/api-gateway/config/api.go` (registration)
- **Regenerated:** `services/api-gateway/openapi.yaml`, `client/src/api/generated/*`

Regenerates contract: **yes** (openapi + client). Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R9–R12, R37, R47–R48; §API surface "HTTP: plan drawings", "Changed
operations"; §Acceptance Criteria "Plan drawings (plan-service and gateway)".
