---
id: I-BQ6GA-3
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-1]
labels: [feature]
title: "FS-BQ6GA slice 3: the account-level focus style in insights-service (SetFocusStyle, focusStyle on every DayPlanSettings)"
---
Implements FS-BQ6GA §Requirements R23–R26, §API surface (gRPC SetFocusStyle)

## What to Build

One focus style per user, for every plan. Nothing reaches HTTP yet.

- **Store** (`internal/dayplan/focus_style.go`, `focus_style_repository.go`, new): a
  `FocusStyleStore` with `FocusStyle(userID)` (the default `path` when no row) and
  `SaveFocusStyle(userID, style)` (upsert on `day_plan_focus_styles`). Production's `Repository`
  implements it; `Stores` gains `FocusStyles`.
- **Operation:** `Service.SetFocusStyle(userID, style)` refuses a value outside the four with
  `ErrFocusStyleInvalid` (an `ErrInvalidInput`), makes no plan-service call, writes only the style,
  returns the stored one (R24).
- **Served everywhere** (R25): `dayPlanSettings` (used by `present`), `SetDayPlanSettings` and
  `SetDayPlanReset` fill `Settings.FocusStyle`, so `getDayPlan`, `planMyDay` and both setters carry
  it. One value per user whatever the plan (R26).
- **Handler**: `SetFocusStyle` RPC; `toPBSettings` fills `focus_style`; `ErrFocusStyleInvalid` →
  InvalidArgument through the shared mapper. Wire the store in `cmd/server` / service setup.

Expected files:
- `services/insights-service/internal/dayplan/focus_style.go`, `focus_style_repository.go`,
  `focus_style_test.go`, `focus_style_repository_test.go` (new), `settings.go`, `service.go`
  (`Stores`), `settings_test.go`, `fakes_test.go`
- `services/insights-service/internal/insights/handler.go`, `handler_day_plan_test.go`
- the insights service wiring that builds `dayplan.Stores` (find with `grep -rn 'dayplan.Stores{'`)

Hotspot: shares `handler.go`, `fakes_test.go`, `service.go` with I-BQ6GA-2 and -4.

## Acceptance Criteria
- [ ] With no row, every `DayPlanSettings` carries `path`; after a save, every plan of that user
      carries the saved style; another user is unaffected.
- [ ] An unknown style is InvalidArgument and nothing is written.
- [ ] `SetFocusStyle` makes no plan-service call and writes nothing but the style.
- [ ] Tests pass.

## Blocked By
I-BQ6GA-1

## Spec Reference
FS-BQ6GA §Requirements R23–R26; User Stories 17–19, 28.

## TDD Approach
- RED: `GetDayPlan` on a user with no style returns `Settings.FocusStyle == path`.
- GREEN: the store default and `dayPlanSettings` filling it.
