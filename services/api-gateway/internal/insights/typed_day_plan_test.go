package insights

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type fakeDayPlans struct {
	plan    DayPlanResponse
	err     error
	calls   int
	gotPlan uuid.UUID
	gotUser uuid.UUID
	gotDate string
	// drew records that PlanMyDay, not GetDayPlan, was called.
	drew bool

	entry    DayPlanEntryResponse
	gotEntry uuid.UUID
	gotItem  *uuid.UUID
	unticked bool

	gotEnabled *bool

	settings    DayPlanSettingsResponse
	gotMinutes  *int
	setSettings bool

	gotHour  int
	gotKeep  bool
	setReset bool

	skipped  bool
	style    string
	gotStyle string

	removed bool
}

func (f *fakeDayPlans) SetItemRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error {
	f.calls++
	f.gotPlan, f.gotUser, f.gotItem, f.gotEnabled = planID, userID, &itemID, &enabled
	return f.err
}

func (f *fakeDayPlans) TickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID, itemID *uuid.UUID) (DayPlanEntryResponse, error) {
	f.calls++
	f.gotEntry, f.gotUser, f.gotItem = entryID, userID, itemID
	return f.entry, f.err
}

func (f *fakeDayPlans) UntickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.calls++
	f.unticked = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.err
}

func (f *fakeDayPlans) GetDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (DayPlanResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.plan, f.err
}

func (f *fakeDayPlans) PlanMyDay(ctx context.Context, planID, userID uuid.UUID, date string) (DayPlanResponse, error) {
	f.calls++
	f.drew = true
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.plan, f.err
}

func newDayPlanAPI(t *testing.T, d DayPlanService, userID uuid.UUID) humatest.TestAPI {
	return newDayPlanAPIWith(t, d, allowAccess{}, userID)
}

func newDayPlanAPIWith(t *testing.T, d DayPlanService, access PlanAccess, userID uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil // as in production: no injected $schema member
	_, api := humatest.New(t, cfg)
	RegisterDayPlanOperations(api, d, access, nil, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), userID)))
	}, nil)
	return api.(humatest.TestAPI)
}

const dayPlanPath = "/api/insights/day-plan"

func plannedDayPlan(planID uuid.UUID) (DayPlanResponse, uuid.UUID, uuid.UUID) {
	item, parent := uuid.New(), uuid.New()
	at := time.Date(2026, 10, 25, 9, 0, 0, 0, time.UTC)
	minutes := 45
	return DayPlanResponse{
		PlanID: planID, Date: "2026-10-25", Status: "planned", Source: "ai", GeneratedAt: &at, RefreshesRemaining: 3,
		Groups: []DayPlanGroupResponse{{Label: "Graphs", Entries: []DayPlanEntryResponse{
			{ID: uuid.New(), Kind: "existing_item", ItemID: &item, ParentItemID: &parent, Text: "Solve 3 BFS problems", Reason: "due", Minutes: &minutes},
			{ID: uuid.New(), Kind: "new_step", ParentItemID: &parent, Text: "Do the knapsack problem", Reason: "start"},
		}}},
	}, item, parent
}

func TestGetDayPlan_ForwardsIdentityAndPublishesThePlan(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	plan, item, parent := plannedDayPlan(planID)
	d := &fakeDayPlans{plan: plan}

	resp := newDayPlanAPI(t, d, caller).Get(dayPlanPath + "?planId=" + planID.String() + "&date=2026-10-25")

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if d.drew || d.gotUser != caller || d.gotPlan != planID || d.gotDate != "2026-10-25" {
		t.Fatalf("service drew %v with user %s plan %s date %q", d.drew, d.gotUser, d.gotPlan, d.gotDate)
	}
	var body map[string]any
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	for _, k := range []string{"planId", "date", "status", "source", "generatedAt", "refreshesRemaining", "groups", "settings"} {
		if _, ok := body[k]; !ok {
			t.Fatalf("body lacks %q: %s", k, resp.Body.String())
		}
	}
	if len(body) != 8 {
		t.Fatalf("body has %d members, want exactly 8: %s", len(body), resp.Body.String())
	}
	group := body["groups"].([]any)[0].(map[string]any)
	existing, fresh := group["entries"].([]any)[0].(map[string]any), group["entries"].([]any)[1].(map[string]any)
	if group["label"] != "Graphs" || existing["itemId"] != item.String() || existing["parentItemId"] != parent.String() ||
		existing["minutes"] != float64(45) || existing["ticked"] != false {
		t.Fatalf("existing entry = %v", existing)
	}
	for _, absent := range []string{"itemId", "minutes", "revision", "revisionsEnabled"} {
		if _, has := fresh[absent]; has {
			t.Fatalf("new step carries %q: %v", absent, fresh)
		}
	}
	if fresh["ticked"] != false {
		t.Fatalf("new step = %v, want ticked false", fresh)
	}
}

func TestGetDayPlan_NotPlannedHasNoSourceNoDrawTimeAndEmptyGroups(t *testing.T) {
	d := &fakeDayPlans{plan: DayPlanResponse{PlanID: uuid.New(), Date: "2026-10-25", Status: "not_planned", RefreshesRemaining: 3}}

	resp := newDayPlanAPI(t, d, uuid.New()).Get(dayPlanPath + "?planId=" + uuid.NewString() + "&date=2026-10-25")

	if resp.Code != http.StatusOK || !strings.Contains(resp.Body.String(), `"groups":[]`) {
		t.Fatalf("status %d body %s, want groups: []", resp.Code, resp.Body.String())
	}
	var body map[string]any
	json.Unmarshal(resp.Body.Bytes(), &body)
	if _, has := body["source"]; has {
		t.Fatalf("not_planned carries source: %s", resp.Body.String())
	}
	if _, has := body["generatedAt"]; has {
		t.Fatalf("not_planned carries generatedAt: %s", resp.Body.String())
	}
}

func TestGetDayPlan_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan := uuid.NewString()
	for name, query := range map[string]string{
		"missing planId":   "date=2026-10-25",
		"missing date":     "planId=" + plan,
		"malformed planId": "planId=nope&date=2026-10-25",
		"malformed date":   "planId=" + plan + "&date=25-10-2026",
		"snake_case param": "plan_id=" + plan + "&date=2026-10-25",
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Get(dayPlanPath + "?" + query)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

func TestPlanMyDay_ForwardsIdentityAndPublishesThePlan(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	plan, _, _ := plannedDayPlan(planID)
	d := &fakeDayPlans{plan: plan}

	resp := newDayPlanAPI(t, d, caller).Post(dayPlanPath, map[string]any{"planId": planID.String(), "date": "2026-10-25"})

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if !d.drew || d.gotUser != caller || d.gotPlan != planID || d.gotDate != "2026-10-25" {
		t.Fatalf("service drew %v with user %s plan %s date %q", d.drew, d.gotUser, d.gotPlan, d.gotDate)
	}
	var body map[string]any
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["status"] != "planned" || body["source"] != "ai" || len(body["groups"].([]any)) != 1 {
		t.Fatalf("body = %s", resp.Body.String())
	}
}

func TestPlanMyDay_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan := uuid.NewString()
	for name, body := range map[string]map[string]any{
		"missing planId":   {"date": "2026-10-25"},
		"missing date":     {"planId": plan},
		"malformed planId": {"planId": "nope", "date": "2026-10-25"},
		"malformed date":   {"planId": plan, "date": "25-10-2026"},
		"snake_case field": {"plan_id": plan, "date": "2026-10-25"},
		"identity in body": {"planId": plan, "date": "2026-10-25", "userId": uuid.NewString()},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Post(dayPlanPath, body)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

func TestDayPlan_DomainFailuresCarryTheirCode(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   errcode.Code
	}{
		{"refresh limit reached", commongrpc.WithCode(codes.ResourceExhausted, errcode.BriefRefreshLimitReached, "3 of 3 spent"), http.StatusTooManyRequests, errcode.BriefRefreshLimitReached},
		{"date out of range", commongrpc.WithCode(codes.InvalidArgument, errcode.BriefDateOutOfRange, "too far"), http.StatusBadRequest, errcode.BriefDateOutOfRange},
		{"generation failed", status.Error(codes.Unavailable, "model down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable},
		{"plan not found", status.Error(codes.NotFound, "no plan"), http.StatusNotFound, errcode.NotFound},
	}
	ops := map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"getDayPlan": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(dayPlanPath + "?planId=" + uuid.NewString() + "&date=2026-10-25")
		},
		"planMyDay": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(dayPlanPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})
		},
	}
	for _, tt := range tests {
		for op, call := range ops {
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				resp := call(newDayPlanAPI(t, &fakeDayPlans{err: tt.err}, uuid.New()))

				if resp.Code != tt.wantStatus {
					t.Fatalf("status = %d, want %d: %s", resp.Code, tt.wantStatus, resp.Body.String())
				}
				var p struct {
					Code errcode.Code `json:"code"`
				}
				json.Unmarshal(resp.Body.Bytes(), &p)
				if p.Code != tt.wantCode {
					t.Fatalf("code = %q, want %q", p.Code, tt.wantCode)
				}
			})
		}
	}
}

func tickPath(entryID string) string { return dayPlanPath + "/entries/" + entryID + "/tick" }

func TestTickDayPlanEntry_ForwardsIdentityAndItemAndPublishesTheEntry(t *testing.T) {
	caller, entryID, item, parent := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	d := &fakeDayPlans{entry: DayPlanEntryResponse{
		ID: entryID, Kind: "existing_item", ItemID: &item, ParentItemID: &parent, Text: "Solve the climbing stairs problem", Reason: "start", Ticked: true,
	}}

	resp := newDayPlanAPI(t, d, caller).Put(tickPath(entryID.String()), map[string]any{"itemId": item.String()})

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if d.gotEntry != entryID || d.gotUser != caller || d.gotItem == nil || *d.gotItem != item {
		t.Fatalf("service got entry %s user %s item %v", d.gotEntry, d.gotUser, d.gotItem)
	}
	var body map[string]any
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["id"] != entryID.String() || body["kind"] != "existing_item" || body["itemId"] != item.String() || body["ticked"] != true {
		t.Fatalf("body = %s, want the ticked entry", resp.Body.String())
	}
}

func TestTickDayPlanEntry_ItemIDIsOptional(t *testing.T) {
	for name, send := range map[string]func(api humatest.TestAPI, path string) *httptest.ResponseRecorder{
		"empty object": func(api humatest.TestAPI, path string) *httptest.ResponseRecorder {
			return api.Put(path, map[string]any{})
		},
		"no body": func(api humatest.TestAPI, path string) *httptest.ResponseRecorder { return api.Put(path) },
	} {
		t.Run(name, func(t *testing.T) {
			entryID := uuid.New()
			d := &fakeDayPlans{entry: DayPlanEntryResponse{ID: entryID, Kind: "existing_item", Ticked: true}}

			resp := send(newDayPlanAPI(t, d, uuid.New()), tickPath(entryID.String()))

			if resp.Code != http.StatusOK || d.gotEntry != entryID || d.gotItem != nil {
				t.Fatalf("status %d entry %s item %v: %s", resp.Code, d.gotEntry, d.gotItem, resp.Body.String())
			}
		})
	}
}

func TestUntickDayPlanEntry_ForwardsIdentityAndAnswers204(t *testing.T) {
	caller, entryID := uuid.New(), uuid.New()
	d := &fakeDayPlans{}

	resp := newDayPlanAPI(t, d, caller).Delete(tickPath(entryID.String()))

	if resp.Code != http.StatusNoContent || resp.Body.Len() != 0 {
		t.Fatalf("status = %d body %q, want 204 with no body", resp.Code, resp.Body.String())
	}
	if !d.unticked || d.gotEntry != entryID || d.gotUser != caller {
		t.Fatalf("service unticked %v entry %s user %s", d.unticked, d.gotEntry, d.gotUser)
	}
}

func TestDayPlanEntryOperations_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	entry := uuid.NewString()
	for name, call := range map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"tick malformed entry id": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(tickPath("nope"), map[string]any{})
		},
		"tick malformed itemId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(tickPath(entry), map[string]any{"itemId": "nope"})
		},
		"tick snake_case field": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(tickPath(entry), map[string]any{"item_id": uuid.NewString()})
		},
		"tick identity in body": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(tickPath(entry), map[string]any{"userId": uuid.NewString()})
		},
		"untick malformed entry id": func(api humatest.TestAPI) *httptest.ResponseRecorder { return api.Delete(tickPath("nope")) },
		"skip malformed entry id":   func(api humatest.TestAPI) *httptest.ResponseRecorder { return api.Put(skipPath("nope")) },
		"remove malformed entry id": func(api humatest.TestAPI) *httptest.ResponseRecorder { return api.Delete(entryPath("nope")) },
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := call(newDayPlanAPI(t, d, uuid.New()))

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

func TestDayPlanEntryOperations_DomainFailuresCarryTheirCode(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   errcode.Code
		tickOnly   bool
	}{
		{"not tickable", commongrpc.WithCode(codes.FailedPrecondition, errcode.DayPlanEntryNotTickable, "archived"), http.StatusBadRequest, errcode.DayPlanEntryNotTickable, true},
		{"date out of range", commongrpc.WithCode(codes.InvalidArgument, errcode.BriefDateOutOfRange, "too far"), http.StatusBadRequest, errcode.BriefDateOutOfRange, false},
		{"entry not found", status.Error(codes.NotFound, "no entry"), http.StatusNotFound, errcode.NotFound, false},
		{"insights down", status.Error(codes.Unavailable, "down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable, false},
	}
	ops := map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"tickDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(tickPath(uuid.NewString()), map[string]any{})
		},
		"untickDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Delete(tickPath(uuid.NewString()))
		},
		// FS-BQ6GA R18, R34: skip answers as tick and untick do.
		"skipDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(skipPath(uuid.NewString()))
		},
		// FS-9UZD3 R13: remove answers as skip does.
		"removeDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Delete(entryPath(uuid.NewString()))
		},
	}
	for _, tt := range tests {
		for op, call := range ops {
			if tt.tickOnly && op != "tickDayPlanEntry" {
				continue
			}
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				resp := call(newDayPlanAPI(t, &fakeDayPlans{err: tt.err}, uuid.New()))

				if resp.Code != tt.wantStatus {
					t.Fatalf("status = %d, want %d: %s", resp.Code, tt.wantStatus, resp.Body.String())
				}
				var p struct {
					Code errcode.Code `json:"code"`
				}
				json.Unmarshal(resp.Body.Bytes(), &p)
				if p.Code != tt.wantCode {
					t.Fatalf("code = %q, want %q", p.Code, tt.wantCode)
				}
			})
		}
	}
}

func revisionsPath(itemID string) string { return dayPlanPath + "/items/" + itemID + "/revisions" }

func TestSetItemRevisions_ForwardsIdentityPlanItemAndSwitchAndAnswers204(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		caller, planID, item := uuid.New(), uuid.New(), uuid.New()
		d := &fakeDayPlans{}

		resp := newDayPlanAPI(t, d, caller).Put(revisionsPath(item.String()), map[string]any{"planId": planID.String(), "enabled": enabled})

		if resp.Code != http.StatusNoContent || resp.Body.Len() != 0 {
			t.Fatalf("enabled %v: status = %d body %q, want 204 with no body", enabled, resp.Code, resp.Body.String())
		}
		if d.gotUser != caller || d.gotPlan != planID || d.gotItem == nil || *d.gotItem != item || d.gotEnabled == nil || *d.gotEnabled != enabled {
			t.Fatalf("service got user %s plan %s item %v enabled %v", d.gotUser, d.gotPlan, d.gotItem, d.gotEnabled)
		}
	}
}

func TestSetItemRevisions_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan, item := uuid.NewString(), uuid.NewString()
	for name, tc := range map[string]struct {
		item string
		body map[string]any
	}{
		"malformed item id": {"nope", map[string]any{"planId": plan, "enabled": true}},
		"missing planId":    {item, map[string]any{"enabled": true}},
		"missing enabled":   {item, map[string]any{"planId": plan}},
		"malformed planId":  {item, map[string]any{"planId": "nope", "enabled": true}},
		"enabled not bool":  {item, map[string]any{"planId": plan, "enabled": "yes"}},
		"identity in body":  {item, map[string]any{"planId": plan, "enabled": true, "userId": uuid.NewString()}},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Put(revisionsPath(tc.item), tc.body)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

func TestSetItemRevisions_ItemNotInThePlanIs404NotFound(t *testing.T) {
	d := &fakeDayPlans{err: status.Error(codes.NotFound, "plan item not found")}

	resp := newDayPlanAPI(t, d, uuid.New()).Put(revisionsPath(uuid.NewString()), map[string]any{"planId": uuid.NewString(), "enabled": false})

	if resp.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404: %s", resp.Code, resp.Body.String())
	}
	var p struct {
		Code errcode.Code `json:"code"`
	}
	json.Unmarshal(resp.Body.Bytes(), &p)
	if p.Code != errcode.NotFound {
		t.Fatalf("code = %q, want %q", p.Code, errcode.NotFound)
	}
}

func (f *fakeDayPlans) SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (DayPlanSettingsResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotMinutes, f.setSettings = planID, userID, dailyMinutes, true
	return f.settings, f.err
}

const settingsPath = dayPlanPath + "/settings"

// FS-02JBZ R101: settings are always on the day plan, dailyMinutes only when
// set. FS-KK5FT R28, R59: the reset fields always, a reset that is off and
// keep off included. FS-BQ6GA R25, R36: the focus style always.
func TestDayPlan_SettingsAreAlwaysPresentAndMinutesOnlyWhenSet(t *testing.T) {
	for name, tc := range map[string]struct {
		settings DayPlanSettingsResponse
		want     string
	}{
		"never asked": {DayPlanSettingsResponse{ResetEnabled: true, FocusStyle: "path"}, `"settings":{"asked":false,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"path"}`},
		"no budget":   {DayPlanSettingsResponse{Asked: true, ResetEnabled: true, FocusStyle: "path"}, `"settings":{"asked":true,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"path"}`},
		"2 hours":     {DayPlanSettingsResponse{Asked: true, DailyMinutes: ptrInt(120), ResetEnabled: true, FocusStyle: "path"}, `"settings":{"dailyMinutes":120,"asked":true,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"path"}`},
		"reset off":   {DayPlanSettingsResponse{ResetEnabled: false, ResetHour: 4, FocusStyle: "path"}, `"settings":{"asked":false,"resetEnabled":false,"resetHour":4,"resetKeepTodos":false,"focusStyle":"path"}`},
		"keep on":     {DayPlanSettingsResponse{ResetEnabled: true, ResetHour: 4, ResetKeepTodos: true, FocusStyle: "path"}, `"settings":{"asked":false,"resetEnabled":true,"resetHour":4,"resetKeepTodos":true,"focusStyle":"path"}`},
		"deck":        {DayPlanSettingsResponse{ResetEnabled: true, FocusStyle: "deck"}, `"settings":{"asked":false,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"deck"}`},
	} {
		plan := DayPlanResponse{PlanID: uuid.New(), Date: "2026-10-25", Status: "not_planned", RefreshesRemaining: 3, Settings: tc.settings}
		api := newDayPlanAPI(t, &fakeDayPlans{plan: plan}, uuid.New())

		for op, resp := range map[string]*httptest.ResponseRecorder{
			"getDayPlan": api.Get(dayPlanPath + "?planId=" + uuid.NewString() + "&date=2026-10-25"),
			"planMyDay":  api.Post(dayPlanPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"}),
		} {
			if resp.Code != http.StatusOK || !strings.Contains(resp.Body.String(), tc.want) {
				t.Fatalf("%s %s: status %d body %s, want %s", op, name, resp.Code, resp.Body.String(), tc.want)
			}
		}
	}
}

func TestSetDayPlanSettings_ForwardsIdentityPlanAndMinutesAndPublishesTheSetting(t *testing.T) {
	for name, tc := range map[string]struct {
		body     any
		want     *int
		settings DayPlanSettingsResponse
		wantBody string
	}{
		"120":  {120, ptrInt(120), DayPlanSettingsResponse{Asked: true, DailyMinutes: ptrInt(120), ResetEnabled: true, FocusStyle: "path"}, `{"dailyMinutes":120,"asked":true,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"path"}`},
		"null": {nil, nil, DayPlanSettingsResponse{Asked: true, ResetEnabled: true, FocusStyle: "path"}, `{"asked":true,"resetEnabled":true,"resetHour":0,"resetKeepTodos":false,"focusStyle":"path"}`},
	} {
		caller, planID := uuid.New(), uuid.New()
		d := &fakeDayPlans{settings: tc.settings}

		resp := newDayPlanAPI(t, d, caller).Put(settingsPath, map[string]any{"planId": planID.String(), "dailyMinutes": tc.body})

		if resp.Code != http.StatusOK || strings.TrimSpace(resp.Body.String()) != tc.wantBody {
			t.Fatalf("%s: status %d body %s, want 200 %s", name, resp.Code, resp.Body.String(), tc.wantBody)
		}
		if !d.setSettings || d.gotUser != caller || d.gotPlan != planID ||
			(d.gotMinutes == nil) != (tc.want == nil) || (tc.want != nil && *d.gotMinutes != *tc.want) {
			t.Fatalf("%s: service called %v with user %s plan %s minutes %v", name, d.setSettings, d.gotUser, d.gotPlan, d.gotMinutes)
		}
	}
}

// R104, R105: shape failures are 422 at the boundary and never forwarded.
// The table is shared with the mounted test in config.
func TestSetDayPlanSettings_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan := uuid.NewString()
	for name, body := range map[string]map[string]any{
		"0":                    {"planId": plan, "dailyMinutes": 0},
		"29":                   {"planId": plan, "dailyMinutes": 29},
		"45":                   {"planId": plan, "dailyMinutes": 45},
		"721":                  {"planId": plan, "dailyMinutes": 721},
		"750":                  {"planId": plan, "dailyMinutes": 750},
		"1.5":                  {"planId": plan, "dailyMinutes": 1.5},
		"a string":             {"planId": plan, "dailyMinutes": "120"},
		"missing dailyMinutes": {"planId": plan},
		"missing planId":       {"dailyMinutes": 120},
		"malformed planId":     {"planId": "nope", "dailyMinutes": 120},
		"unknown member":       {"planId": plan, "dailyMinutes": 120, "hours": 2},
		"identity in body":     {"planId": plan, "dailyMinutes": 120, "userId": uuid.NewString()},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Put(settingsPath, body)

			// The VALIDATION_FAILED code is the gateway-wide mapper's, installed
			// in config: TestMount_SetDayPlanSettingsShapeFailuresAreValidationFailed.
			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

// R106: a plan the caller can't access is 404, whether the gateway's plan
// access check refuses it (never forwarded) or insights-service does.
func TestSetDayPlanSettings_APlanTheCallerCannotAccessIs404NotFound(t *testing.T) {
	for name, tc := range map[string]struct {
		access  PlanAccess
		svcErr  error
		reached bool
	}{
		"stranger at the gateway": {plangw.NewAccess(relations{rel: plangw.RelationNone}), nil, false},
		"refused downstream":      {allowAccess{}, status.Error(codes.NotFound, "no plan"), true},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{err: tc.svcErr}
			cfg := huma.DefaultConfig("test", "1")
			cfg.CreateHooks = nil
			_, api := humatest.New(t, cfg)
			RegisterDayPlanOperations(api, d, tc.access, nil, func(ctx huma.Context, next func(huma.Context)) {
				next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), uuid.New())))
			}, nil)

			resp := api.(humatest.TestAPI).Put(settingsPath, map[string]any{"planId": uuid.NewString(), "dailyMinutes": 120})

			if resp.Code != http.StatusNotFound {
				t.Fatalf("status = %d, want 404: %s", resp.Code, resp.Body.String())
			}
			var p struct {
				Code errcode.Code `json:"code"`
			}
			json.Unmarshal(resp.Body.Bytes(), &p)
			if p.Code != errcode.NotFound {
				t.Fatalf("code = %q, want %q", p.Code, errcode.NotFound)
			}
			if d.setSettings != tc.reached {
				t.Fatalf("insights-service reached = %v, want %v", d.setSettings, tc.reached)
			}
		})
	}
}

func (f *fakeDayPlans) SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (DayPlanSettingsResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotEnabled, f.gotHour, f.gotKeep, f.setReset = planID, userID, &enabled, hour, keep, true
	return f.settings, f.err
}

const resetPath = dayPlanPath + "/reset"

// FS-KK5FT R25, R28, R58, R59: the caller's reset is forwarded with their
// identity and the whole DayPlanSettings comes back, the reset fields always
// present. keepTodos is optional: absent saves keep off (Edge States "Old
// client PUTs without keepTodos").
func TestSetDayPlanReset_ForwardsIdentityPlanAndResetAndPublishesTheSetting(t *testing.T) {
	for name, tc := range map[string]struct {
		body     map[string]any
		settings DayPlanSettingsResponse
		wantKeep bool
		want     string
	}{
		"reset off, no keepTodos": {
			map[string]any{"enabled": false, "hour": 4},
			DayPlanSettingsResponse{Asked: true, DailyMinutes: ptrInt(120), ResetEnabled: false, ResetHour: 4, FocusStyle: "path"},
			false, `{"dailyMinutes":120,"asked":true,"resetEnabled":false,"resetHour":4,"resetKeepTodos":false,"focusStyle":"path"}`,
		},
		"keep on": {
			map[string]any{"enabled": true, "hour": 4, "keepTodos": true},
			DayPlanSettingsResponse{ResetEnabled: true, ResetHour: 4, ResetKeepTodos: true, FocusStyle: "path"},
			true, `{"asked":false,"resetEnabled":true,"resetHour":4,"resetKeepTodos":true,"focusStyle":"path"}`,
		},
		"keep sent off": {
			map[string]any{"enabled": true, "hour": 4, "keepTodos": false},
			DayPlanSettingsResponse{ResetEnabled: true, ResetHour: 4, FocusStyle: "path"},
			false, `{"asked":false,"resetEnabled":true,"resetHour":4,"resetKeepTodos":false,"focusStyle":"path"}`,
		},
	} {
		t.Run(name, func(t *testing.T) {
			caller, planID := uuid.New(), uuid.New()
			d := &fakeDayPlans{settings: tc.settings}
			tc.body["planId"] = planID.String()

			resp := newDayPlanAPI(t, d, caller).Put(resetPath, tc.body)

			if resp.Code != http.StatusOK || strings.TrimSpace(resp.Body.String()) != tc.want {
				t.Fatalf("status %d body %s, want 200 %s", resp.Code, resp.Body.String(), tc.want)
			}
			wantEnabled := tc.body["enabled"].(bool)
			if !d.setReset || d.gotUser != caller || d.gotPlan != planID || d.gotEnabled == nil ||
				*d.gotEnabled != wantEnabled || d.gotHour != 4 || d.gotKeep != tc.wantKeep {
				t.Fatalf("service called %v with user %s plan %s enabled %v hour %d keep %v, want keep %v",
					d.setReset, d.gotUser, d.gotPlan, d.gotEnabled, d.gotHour, d.gotKeep, tc.wantKeep)
			}
		})
	}
}

// R27: shape failures are 422 at the boundary and never forwarded. The
// VALIDATION_FAILED code is the mounted gateway's:
// TestMount_SetDayPlanResetShapeFailuresAreValidationFailed.
func TestSetDayPlanReset_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan := uuid.NewString()
	for name, body := range map[string]map[string]any{
		"hour -1":            {"planId": plan, "enabled": true, "hour": -1},
		"hour 13":            {"planId": plan, "enabled": true, "hour": 13},
		"hour 24":            {"planId": plan, "enabled": true, "hour": 24},
		"hour 4.5":           {"planId": plan, "enabled": true, "hour": 4.5},
		"hour a string":      {"planId": plan, "enabled": true, "hour": "4"},
		"enabled a string":   {"planId": plan, "enabled": "false", "hour": 4},
		"keepTodos a string": {"planId": plan, "enabled": true, "hour": 4, "keepTodos": "yes"},
		"missing enabled":    {"planId": plan, "hour": 4},
		"missing hour":       {"planId": plan, "enabled": true},
		"missing planId":     {"enabled": true, "hour": 4},
		"malformed planId":   {"planId": "nope", "enabled": true, "hour": 4},
		"unknown member":     {"planId": plan, "enabled": true, "hour": 4, "minute": 30},
		"identity in body":   {"planId": plan, "enabled": true, "hour": 4, "userId": uuid.NewString()},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Put(resetPath, body)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

// R25, R32, Edge States "Plan not accessible": a plan the caller can't access
// is 404 whether the gateway refuses it or insights-service does; insights
// unreachable is 503.
func TestSetDayPlanReset_RefusalsCarryTheirCode(t *testing.T) {
	for name, tc := range map[string]struct {
		access     PlanAccess
		svcErr     error
		wantStatus int
		wantCode   errcode.Code
		reached    bool
	}{
		"stranger at the gateway": {plangw.NewAccess(relations{rel: plangw.RelationNone}), nil, http.StatusNotFound, errcode.NotFound, false},
		"refused downstream":      {allowAccess{}, status.Error(codes.NotFound, "no plan"), http.StatusNotFound, errcode.NotFound, true},
		"insights down":           {allowAccess{}, status.Error(codes.Unavailable, "down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable, true},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{err: tc.svcErr}
			cfg := huma.DefaultConfig("test", "1")
			cfg.CreateHooks = nil
			_, api := humatest.New(t, cfg)
			RegisterDayPlanOperations(api, d, tc.access, nil, func(ctx huma.Context, next func(huma.Context)) {
				next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), uuid.New())))
			}, nil)

			resp := api.(humatest.TestAPI).Put(resetPath, map[string]any{"planId": uuid.NewString(), "enabled": true, "hour": 0})

			var p struct {
				Code errcode.Code `json:"code"`
			}
			json.Unmarshal(resp.Body.Bytes(), &p)
			if resp.Code != tc.wantStatus || p.Code != tc.wantCode {
				t.Fatalf("status %d code %q, want %d %q: %s", resp.Code, p.Code, tc.wantStatus, tc.wantCode, resp.Body.String())
			}
			if d.setReset != tc.reached {
				t.Fatalf("insights-service reached = %v, want %v", d.setReset, tc.reached)
			}
		})
	}
}

func ptrInt(v int) *int { return &v }

func (f *fakeDayPlans) SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (DayPlanEntryResponse, error) {
	f.calls++
	f.skipped = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.entry, f.err
}

func (f *fakeDayPlans) SetFocusStyle(ctx context.Context, userID uuid.UUID, style string) (string, error) {
	f.calls++
	f.gotUser, f.gotStyle = userID, style
	return f.style, f.err
}

const focusStylePath = dayPlanPath + "/focus-style"

// FS-BQ6GA R35, ADR-0005: the style is an enum decided here; anything else is
// 422 at the boundary and never forwarded.
func TestSetFocusStyle_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	for name, body := range map[string]map[string]any{
		"outside the enum":  {"focusStyle": "grid"},
		"wrong case":        {"focusStyle": "Path"},
		"missing":           {},
		"not a string":      {"focusStyle": 1},
		"unknown member":    {"focusStyle": "path", "planId": uuid.NewString()},
		"identity in body":  {"focusStyle": "path", "userId": uuid.NewString()},
		"snake_case member": {"focus_style": "path"},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			resp := newDayPlanAPI(t, d, uuid.New()).Put(focusStylePath, body)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if d.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

// R24, R35: the style is the caller's, for every plan, so the gateway asks no
// plan access (a nil checker would answer 403) and forwards the verified
// identity with the style.
func TestSetFocusStyle_ForwardsIdentityAndStyleWithNoPlanCheckAndPublishesTheStyle(t *testing.T) {
	for _, style := range []string{"spotlight", "up_next", "path", "deck"} {
		caller := uuid.New()
		d := &fakeDayPlans{style: style}

		resp := newDayPlanAPIWith(t, d, nil, caller).Put(focusStylePath, map[string]any{"focusStyle": style})

		if want := `{"focusStyle":"` + style + `"}`; resp.Code != http.StatusOK || strings.TrimSpace(resp.Body.String()) != want {
			t.Fatalf("%s: status %d body %s, want 200 %s", style, resp.Code, resp.Body.String(), want)
		}
		if d.gotUser != caller || d.gotStyle != style {
			t.Fatalf("%s: service got user %s style %q", style, d.gotUser, d.gotStyle)
		}
	}
}

func TestSetFocusStyle_InsightsDownIs503(t *testing.T) {
	d := &fakeDayPlans{err: status.Error(codes.Unavailable, "down")}

	resp := newDayPlanAPIWith(t, d, nil, uuid.New()).Put(focusStylePath, map[string]any{"focusStyle": "deck"})

	var p struct {
		Code errcode.Code `json:"code"`
	}
	json.Unmarshal(resp.Body.Bytes(), &p)
	if resp.Code != http.StatusServiceUnavailable || p.Code != errcode.ServiceUnavailable {
		t.Fatalf("status %d code %q, want 503 %s: %s", resp.Code, p.Code, errcode.ServiceUnavailable, resp.Body.String())
	}
}

func skipPath(entryID string) string { return dayPlanPath + "/entries/" + entryID + "/skip" }

// R16, R17, R34: entry-scoped like the tick (no plan check here), no body,
// and the entry comes back with skippedAt.
func TestSkipDayPlanEntry_ForwardsIdentityAndPublishesTheSkippedEntry(t *testing.T) {
	caller, entryID, item := uuid.New(), uuid.New(), uuid.New()
	at := time.Date(2026, 10, 25, 9, 30, 0, 0, time.UTC)
	d := &fakeDayPlans{entry: DayPlanEntryResponse{ID: entryID, Kind: "existing_item", ItemID: &item, Text: "Cook", SkippedAt: &at}}

	resp := newDayPlanAPIWith(t, d, nil, caller).Put(skipPath(entryID.String()))

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if !d.skipped || d.gotEntry != entryID || d.gotUser != caller {
		t.Fatalf("service skipped %v entry %s user %s", d.skipped, d.gotEntry, d.gotUser)
	}
	var body map[string]any
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body["id"] != entryID.String() || body["skippedAt"] != "2026-10-25T09:30:00Z" || body["ticked"] != false {
		t.Fatalf("body = %s, want the entry with skippedAt", resp.Body.String())
	}
}

// R17: skippedAt is present iff the entry was skipped.
func TestDayPlanEntry_SkippedAtIsAbsentWhenNotSkipped(t *testing.T) {
	entryID := uuid.New()
	d := &fakeDayPlans{entry: DayPlanEntryResponse{ID: entryID, Kind: "existing_item", Ticked: true}}

	resp := newDayPlanAPI(t, d, uuid.New()).Put(tickPath(entryID.String()))

	if resp.Code != http.StatusOK || strings.Contains(resp.Body.String(), "skippedAt") {
		t.Fatalf("status %d body %s, want no skippedAt", resp.Code, resp.Body.String())
	}
}

// --- allowances (FS-Y3QMN R17, R18) -----------------------------------------

// fakeAllowances counts like the ledger: up to limit, minus each give-back.
type fakeAllowances struct {
	limit       int
	count       int
	at          time.Time
	err         error
	giveBackErr error

	reserves  int
	gaveBack  int
	gotOp     string
	gotUser   uuid.UUID
	gotReturn entitlements.Reservation
	// giveBackDeadline is the give-back context's deadline; zero if none.
	giveBackDeadline time.Time
}

func (f *fakeAllowances) Reserve(_ context.Context, userID uuid.UUID, operationID string) (entitlements.Reservation, bool, error) {
	f.reserves++
	f.gotOp, f.gotUser = operationID, userID
	if f.err != nil {
		return entitlements.Reservation{}, false, f.err
	}
	if f.count >= f.limit {
		return entitlements.Reservation{}, false, nil
	}
	f.count++
	return entitlements.Reservation{At: f.at}, true, nil
}

func (f *fakeAllowances) GiveBack(ctx context.Context, r entitlements.Reservation) error {
	f.gaveBack++
	f.giveBackDeadline, _ = ctx.Deadline()
	f.gotReturn = r
	if f.giveBackErr != nil {
		return f.giveBackErr
	}
	f.count--
	return nil
}

func newBoundedDayPlanAPI(t *testing.T, d DayPlanService, access PlanAccess, a Allowances, userID uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil
	_, api := humatest.New(t, cfg)
	RegisterDayPlanOperations(api, d, access, a, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), userID)))
	}, nil)
	return api.(humatest.TestAPI)
}

func problemCode(t *testing.T, resp *httptest.ResponseRecorder) errcode.Code {
	t.Helper()
	var p struct {
		Code errcode.Code `json:"code"`
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &p); err != nil {
		t.Fatalf("body is not a problem: %s", resp.Body.String())
	}
	return p.Code
}

// R17: with the allowance used, planMyDay is 429 ALLOWANCE_EXHAUSTED and
// insights is never called.
func TestPlanMyDay_AllowanceUsedIs429AndInsightsIsNotCalled(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	plan, _, _ := plannedDayPlan(planID) // source ai, drawn at 09:00
	d := &fakeDayPlans{plan: plan}
	a := &fakeAllowances{limit: 2, at: plan.GeneratedAt.Add(-time.Second)}
	api := newBoundedDayPlanAPI(t, d, allowAccess{}, a, caller)
	body := map[string]any{"planId": planID.String(), "date": "2026-10-25"}

	for i := 1; i <= 2; i++ {
		if resp := api.Post(dayPlanPath, body); resp.Code != http.StatusOK {
			t.Fatalf("draw %d: status = %d, %s", i, resp.Code, resp.Body.String())
		}
	}
	resp := api.Post(dayPlanPath, body)

	if resp.Code != http.StatusTooManyRequests || problemCode(t, resp) != errcode.AllowanceExhausted {
		t.Fatalf("third draw: status = %d, body %s; want 429 ALLOWANCE_EXHAUSTED", resp.Code, resp.Body.String())
	}
	if d.calls != 2 {
		t.Fatalf("insights called %d times, want 2", d.calls)
	}
	if a.gotOp != "planMyDay" || a.gotUser != caller || a.gaveBack != 0 {
		t.Fatalf("reserved %q for %s, gave back %d", a.gotOp, a.gotUser, a.gaveBack)
	}
}

// R18: planMyDay keeps the allowance only for source ai drawn at or after the
// reservation with at least one unticked entry; a rules plan, a stored plan, a
// plan with no unticked entry (nothing to plan, or only pinned ticked entries,
// D17) or any insights error gives it back, and
// insights' own refusal passes through unchanged.
func TestPlanMyDay_GivesTheAllowanceBackWhenNothingWasDrawn(t *testing.T) {
	reservedAt := time.Date(2026, 10, 25, 9, 0, 0, 0, time.UTC)
	tests := []struct {
		name       string
		source     string
		drawnAt    time.Time
		err        error
		wantStatus int
		wantCode   errcode.Code
		wantKept   bool
		// groups, when set, replaces the planned plan's two entries.
		groups []DayPlanGroupResponse
	}{
		{"ai drawn after the reservation", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", true, nil},
		{"ai drawn at the reservation", "ai", reservedAt, nil, http.StatusOK, "", true, nil},
		{"ai drawn, one entry", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", true,
			[]DayPlanGroupResponse{{Label: "Graphs", Entries: []DayPlanEntryResponse{
				{ID: uuid.New(), Kind: "new_step", Text: "Do the knapsack problem", Reason: "start"},
			}}}},
		{"ai drawn, ticked + one unticked", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", true,
			[]DayPlanGroupResponse{{Label: "Graphs", Entries: []DayPlanEntryResponse{
				{ID: uuid.New(), Kind: "new_step", Text: "Solve 3 BFS problems", Reason: "pinned", Ticked: true},
				{ID: uuid.New(), Kind: "new_step", Text: "Do the knapsack problem", Reason: "start"},
			}}}},
		{"ai drawn, nothing to plan", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", false,
			[]DayPlanGroupResponse{}},
		{"ai drawn, only ticked entries", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", false,
			[]DayPlanGroupResponse{{Label: "Graphs", Entries: []DayPlanEntryResponse{
				{ID: uuid.New(), Kind: "new_step", Text: "Solve 3 BFS problems", Reason: "pinned", Ticked: true},
				{ID: uuid.New(), Kind: "new_step", Text: "Do the knapsack problem", Reason: "pinned", Ticked: true},
			}}}},
		// A redraw after a tick: the pinned all-ticked group first, the
		// model's groups after. Any group's unticked entry keeps it.
		{"ai drawn, ticked group then an unticked one", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", true,
			[]DayPlanGroupResponse{
				{Label: "Graphs", Entries: []DayPlanEntryResponse{
					{ID: uuid.New(), Kind: "new_step", Text: "Solve 3 BFS problems", Reason: "pinned", Ticked: true},
				}},
				{Label: "DP", Entries: []DayPlanEntryResponse{
					{ID: uuid.New(), Kind: "new_step", Text: "Do the knapsack problem", Reason: "start"},
				}},
			}},
		{"ai drawn, unticked group then a ticked one", "ai", reservedAt.Add(time.Second), nil, http.StatusOK, "", true,
			[]DayPlanGroupResponse{
				{Label: "DP", Entries: []DayPlanEntryResponse{
					{ID: uuid.New(), Kind: "new_step", Text: "Do the knapsack problem", Reason: "start"},
				}},
				{Label: "Graphs", Entries: []DayPlanEntryResponse{
					{ID: uuid.New(), Kind: "new_step", Text: "Solve 3 BFS problems", Reason: "pinned", Ticked: true},
				}},
			}},
		{"rules plan", "rules", reservedAt.Add(time.Second), nil, http.StatusOK, "", false, nil},
		{"stored plan served", "ai", reservedAt.Add(-time.Minute), nil, http.StatusOK, "", false, nil},
		// The error rows carry a fresh ai plan with unticked entries, so only
		// the error decides the give-back.
		{"insights' own redraw cap",
			"ai", reservedAt.Add(time.Second), commongrpc.WithCode(codes.ResourceExhausted, errcode.BriefRefreshLimitReached, "3 of 3 spent"),
			http.StatusTooManyRequests, errcode.BriefRefreshLimitReached, false, nil},
		{"insights unreachable", "ai", reservedAt.Add(time.Second), status.Error(codes.Unavailable, "down"),
			http.StatusServiceUnavailable, errcode.ServiceUnavailable, false, nil},
		{"plan not found downstream", "ai", reservedAt.Add(time.Second), status.Error(codes.NotFound, "no plan"),
			http.StatusNotFound, errcode.NotFound, false, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			planID := uuid.New()
			plan, _, _ := plannedDayPlan(planID)
			plan.Source, plan.GeneratedAt = tt.source, &tt.drawnAt
			if tt.groups != nil {
				plan.Groups = tt.groups
			}
			a := &fakeAllowances{limit: 2, at: reservedAt}
			api := newBoundedDayPlanAPI(t, &fakeDayPlans{plan: plan, err: tt.err}, allowAccess{}, a, uuid.New())

			resp := api.Post(dayPlanPath, map[string]any{"planId": planID.String(), "date": "2026-10-25"})

			if resp.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tt.wantStatus, resp.Body.String())
			}
			if tt.wantCode != "" && problemCode(t, resp) != tt.wantCode {
				t.Fatalf("code = %q, want %q", problemCode(t, resp), tt.wantCode)
			}
			if kept := a.count == 1; kept != tt.wantKept {
				t.Fatalf("count = %d after one draw, gave back %d; want kept %v", a.count, a.gaveBack, tt.wantKept)
			}
			if !tt.wantKept && a.gotReturn.At != reservedAt {
				t.Fatalf("gave back a reservation taken at %v, want the one taken at %v", a.gotReturn.At, reservedAt)
			}
		})
	}
}

// R17: the reservation comes after the plan-access check, so a stranger spends
// nothing, and a ledger that can't answer serves nothing uncounted (503). A
// caller with no users row is 401 UNAUTHENTICATED (R13).
func TestPlanMyDay_NothingReachesInsightsWithoutAReservation(t *testing.T) {
	for name, tc := range map[string]struct {
		access       PlanAccess
		ledgerErr    error
		wantStatus   int
		wantCode     errcode.Code
		wantReserves int
	}{
		"stranger": {plangw.NewAccess(relations{rel: plangw.RelationNone}), nil, http.StatusNotFound, errcode.NotFound, 0},
		"ledger down": {allowAccess{}, errors.New("db down"),
			http.StatusServiceUnavailable, errcode.ServiceUnavailable, 1},
		"no user row": {allowAccess{}, fmt.Errorf("role: %w", commonconstants.ErrNotFound),
			http.StatusUnauthorized, errcode.Unauthenticated, 1},
	} {
		t.Run(name, func(t *testing.T) {
			d := &fakeDayPlans{}
			a := &fakeAllowances{limit: 2, err: tc.ledgerErr}
			resp := newBoundedDayPlanAPI(t, d, tc.access, a, uuid.New()).
				Post(dayPlanPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})

			if resp.Code != tc.wantStatus || a.reserves != tc.wantReserves || d.calls != 0 {
				t.Fatalf("status %d (want %d), reserves %d (want %d), insights calls %d: %s",
					resp.Code, tc.wantStatus, a.reserves, tc.wantReserves, d.calls, resp.Body.String())
			}
			if got := problemCode(t, resp); got != tc.wantCode {
				t.Fatalf("code = %q, want %q", got, tc.wantCode)
			}
		})
	}
}

// R18: a failed give-back is logged, never returned to the caller.
func TestPlanMyDay_AFailedGiveBackStillAnswers(t *testing.T) {
	planID := uuid.New()
	plan, _, _ := plannedDayPlan(planID)
	plan.Source = "rules"
	a := &fakeAllowances{limit: 2, at: *plan.GeneratedAt, giveBackErr: errors.New("db down")}

	resp := newBoundedDayPlanAPI(t, &fakeDayPlans{plan: plan}, allowAccess{}, a, uuid.New()).
		Post(dayPlanPath, map[string]any{"planId": planID.String(), "date": "2026-10-25"})

	if resp.Code != http.StatusOK || a.gaveBack != 1 {
		t.Fatalf("status = %d, gave back %d: %s", resp.Code, a.gaveBack, resp.Body.String())
	}
}

// R18: the give-back outlives the request's cancellation but not by much: it
// runs under its own short deadline, so a hung ledger can't hold the response
// open.
func TestPlanMyDay_TheGiveBackIsBounded(t *testing.T) {
	planID := uuid.New()
	plan, _, _ := plannedDayPlan(planID)
	plan.Source = "rules"
	a := &fakeAllowances{limit: 2, at: *plan.GeneratedAt}

	start := time.Now()
	resp := newBoundedDayPlanAPI(t, &fakeDayPlans{plan: plan}, allowAccess{}, a, uuid.New()).
		Post(dayPlanPath, map[string]any{"planId": planID.String(), "date": "2026-10-25"})

	if resp.Code != http.StatusOK || a.gaveBack != 1 {
		t.Fatalf("status = %d, gave back %d: %s", resp.Code, a.gaveBack, resp.Body.String())
	}
	if a.giveBackDeadline.IsZero() {
		t.Fatal("give-back ran with no deadline")
	}
	if left := a.giveBackDeadline.Sub(start); left > 5*time.Second {
		t.Fatalf("give-back deadline is %v away, want a short bound", left)
	}
}

func (f *fakeDayPlans) RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.calls++
	f.removed = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.err
}

func entryPath(entryID string) string { return dayPlanPath + "/entries/" + entryID }

// FS-9UZD3 R13, R14: remove is entry-scoped like skip, with no plan access
// check at the gateway; insights-service answers 404 for an entry that is not
// in the caller's current generated plan, and the date rule for a stale one.
func TestRemoveDayPlanEntry_ForwardsIdentityAndAnswers204(t *testing.T) {
	caller, entryID := uuid.New(), uuid.New()
	d := &fakeDayPlans{}

	resp := newDayPlanAPIWith(t, d, nil, caller).Delete(entryPath(entryID.String()))

	if resp.Code != http.StatusNoContent || resp.Body.Len() != 0 {
		t.Fatalf("status = %d body %q, want 204 with no body", resp.Code, resp.Body.String())
	}
	if !d.removed || d.gotEntry != entryID || d.gotUser != caller {
		t.Fatalf("service removed %v entry %s user %s", d.removed, d.gotEntry, d.gotUser)
	}
}

func TestRemoveDayPlanEntry_DomainFailuresCarryTheirCode(t *testing.T) {
	for name, tc := range map[string]struct {
		err        error
		wantStatus int
		wantCode   errcode.Code
	}{
		"not the caller's":  {status.Error(codes.NotFound, "no entry"), http.StatusNotFound, errcode.NotFound},
		"date out of range": {commongrpc.WithCode(codes.InvalidArgument, errcode.BriefDateOutOfRange, "too far"), http.StatusBadRequest, errcode.BriefDateOutOfRange},
		"insights down":     {status.Error(codes.Unavailable, "down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable},
	} {
		t.Run(name, func(t *testing.T) {
			resp := newDayPlanAPIWith(t, &fakeDayPlans{err: tc.err}, nil, uuid.New()).Delete(entryPath(uuid.NewString()))

			var p struct {
				Code errcode.Code `json:"code"`
			}
			json.Unmarshal(resp.Body.Bytes(), &p)
			if resp.Code != tc.wantStatus || p.Code != tc.wantCode {
				t.Fatalf("status %d code %q, want %d %q: %s", resp.Code, p.Code, tc.wantStatus, tc.wantCode, resp.Body.String())
			}
		})
	}
}
