---
id: I-KP5R3-10
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 10: drawings never reach a prompt, so plan-context prompts carry only tasks and notes"
---
Implements FS-KP5R3 §Requirements (R61, R62)

## What to Build

D11 is not automatic. `insights/service.go promptLine` writes every item that isn't a note as
"A <scope> task: …", so a drawing's title would enter getChecklistSuggestion and getSuggestedVideos
prompts as a task. Fix that, and pin the paths that are already task-only.

- `services/insights-service/internal/insights/service.go`: `formatChecklist` (or the mapping in
  `plan_client.go toChecklistItem`) keeps only `task` and `note` items. Any other type, `drawing`
  or a future one, is dropped, not written as a task. Notes keep FS-PGG2N R45's summary rule.
  Update the `ChecklistItem.Type` comment in `model.go`.
- Pin with tests that `drawing` is excluded from: the guided plan tree and `StateHash`
  (`guided/tree.go`), the day plan hash, pickable items (`dayplan/pickable_items.go`, `custom.go`),
  and day ticks (`dayplan/tick.go`). No code change is expected there.

No dependency on the drawing type existing in plan-service: it is a string compare.

## Acceptance Criteria

- [ ] A plan context with a task, a note and a drawing yields prompt text with the task and note
      lines and no trace of the drawing's title.
- [ ] An unknown type is dropped too.
- [ ] Tests pin `drawing` out of the plan tree, the state hash, pickable items and day ticks.
- [ ] `make test` passes in insights-service.

## Blocked By

None

## Expected files

- `services/insights-service/internal/insights/service.go` (+ `service_test.go` or a prompt test)
- `services/insights-service/internal/insights/model.go` (comment)
- `services/insights-service/internal/guided/tree_test.go`
- `services/insights-service/internal/dayplan/*_test.go` (pickable, tick, hash)

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R61–R62; §User Stories 31; §Acceptance Criteria "AI"; §Edge States
suggestions / day plan rows; ADR-0019; charter default D11.
