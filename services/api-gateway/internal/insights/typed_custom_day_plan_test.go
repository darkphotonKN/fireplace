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

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type fakeCustomDayPlans struct {
	plan       CustomDayPlanResponse
	candidates []DayPlanCandidateResponse
	err        error

	calls   int
	gotPlan uuid.UUID
	gotUser uuid.UUID
	gotDate string
	gotItem uuid.UUID
	gotQ    *string
	removed uuid.UUID

	outcome string
	ordered bool
}

func (f *fakeCustomDayPlans) OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (OrderCustomDayPlanResponse, error) {
	f.calls++
	f.ordered = true
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return OrderCustomDayPlanResponse{Outcome: f.outcome, Plan: f.plan}, f.err
}

func (f *fakeCustomDayPlans) GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (CustomDayPlanResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.plan, f.err
}

func (f *fakeCustomDayPlans) AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (CustomDayPlanResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotDate, f.gotItem = planID, userID, date, itemID
	return f.plan, f.err
}

func (f *fakeCustomDayPlans) RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.calls++
	f.removed, f.gotUser = entryID, userID
	return f.err
}

func (f *fakeCustomDayPlans) ListDayPlanCandidates(ctx context.Context, planID, userID uuid.UUID, q *string) ([]DayPlanCandidateResponse, error) {
	f.calls++
	f.gotPlan, f.gotUser, f.gotQ = planID, userID, q
	return f.candidates, f.err
}

func newCustomDayPlanAPIWith(t *testing.T, c CustomDayPlanService, access PlanAccess, userID uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil // as in production: no injected $schema member
	_, api := humatest.New(t, cfg)
	RegisterCustomDayPlanOperations(api, c, access, nil, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), userID)))
	}, nil)
	return api.(humatest.TestAPI)
}

func newCustomDayPlanAPI(t *testing.T, c CustomDayPlanService, userID uuid.UUID) humatest.TestAPI {
	return newCustomDayPlanAPIWith(t, c, allowAccess{}, userID)
}

const (
	customDayPlanPath = "/api/insights/day-plan/custom"
	customEntriesPath = customDayPlanPath + "/entries"
	customOrderPath   = customDayPlanPath + "/order"
	candidatesPath    = "/api/insights/day-plan/candidates"
)

func plannedCustomDayPlan(planID uuid.UUID) (CustomDayPlanResponse, uuid.UUID) {
	item, parent := uuid.New(), uuid.New()
	return CustomDayPlanResponse{
		PlanID: planID, Date: "2026-10-25", Status: "planned", OrdersRemaining: 5,
		Entries: []DayPlanEntryResponse{
			{ID: uuid.New(), Kind: "existing_item", ItemID: &item, ParentItemID: &parent, Text: "Solve 3 BFS problems"},
		},
	}, item
}

func TestGetCustomDayPlan_ForwardsIdentityAndPublishesThePlan(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	plan, item := plannedCustomDayPlan(planID)
	c := &fakeCustomDayPlans{plan: plan}

	resp := newCustomDayPlanAPI(t, c, caller).Get(customDayPlanPath + "?planId=" + planID.String() + "&date=2026-10-25")

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if c.gotUser != caller || c.gotPlan != planID || c.gotDate != "2026-10-25" {
		t.Fatalf("service got user %s plan %s date %q", c.gotUser, c.gotPlan, c.gotDate)
	}
	var body map[string]any
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if len(body) != 5 || body["planId"] != planID.String() || body["date"] != "2026-10-25" || body["status"] != "planned" ||
		body["ordersRemaining"] != float64(5) {
		t.Fatalf("body = %s, want exactly planId, date, status, entries, ordersRemaining", resp.Body.String())
	}
	entry := body["entries"].([]any)[0].(map[string]any)
	if entry["itemId"] != item.String() || entry["reason"] != "" || entry["ticked"] != false {
		t.Fatalf("entry = %v", entry)
	}
	if _, has := entry["minutes"]; has {
		t.Fatalf("custom entry carries minutes: %v", entry)
	}
}

func TestAddCustomDayPlanEntry_ForwardsIdentityPlanDateAndItemAndPublishesThePlan(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	plan, item := plannedCustomDayPlan(planID)
	c := &fakeCustomDayPlans{plan: plan}

	resp := newCustomDayPlanAPI(t, c, caller).Post(customEntriesPath,
		map[string]any{"planId": planID.String(), "date": "2026-10-25", "itemId": item.String()})

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if c.gotUser != caller || c.gotPlan != planID || c.gotDate != "2026-10-25" || c.gotItem != item {
		t.Fatalf("service got user %s plan %s date %q item %s", c.gotUser, c.gotPlan, c.gotDate, c.gotItem)
	}
	var body CustomDayPlanResponse
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	if body.Status != "planned" || len(body.Entries) != 1 || *body.Entries[0].ItemID != item {
		t.Fatalf("body = %s, want the plan with the item", resp.Body.String())
	}
}

// R19 and the date rule: insights-service's refusals reach the client as 400
// with their own code; a plan it can't find is 404 and an outage is 503.
func TestCustomDayPlan_DomainFailuresCarryTheirCode(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   errcode.Code
		only       string // the one operation that can answer it; "" for all
	}{
		{"full", commongrpc.WithCode(codes.FailedPrecondition, errcode.CustomDayPlanFull, "20 of 20"), http.StatusBadRequest, errcode.CustomDayPlanFull, "addCustomDayPlanEntry"},
		{"not pickable", commongrpc.WithCode(codes.FailedPrecondition, errcode.DayPlanItemNotPickable, "done"), http.StatusBadRequest, errcode.DayPlanItemNotPickable, "addCustomDayPlanEntry"},
		// FS-BQ6GA R13: the 6th order passes through as problem+json with its code.
		{"order limit", commongrpc.WithCode(codes.ResourceExhausted, errcode.DayPlanOrderLimit, "5 of 5 spent"), http.StatusTooManyRequests, errcode.DayPlanOrderLimit, "orderCustomDayPlan"},
		{"date out of range", commongrpc.WithCode(codes.InvalidArgument, errcode.BriefDateOutOfRange, "too far"), http.StatusBadRequest, errcode.BriefDateOutOfRange, ""},
		{"not found", status.Error(codes.NotFound, "no plan"), http.StatusNotFound, errcode.NotFound, ""},
		{"insights down", status.Error(codes.Unavailable, "down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable, ""},
	}
	ops := map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"getCustomDayPlan": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(customDayPlanPath + "?planId=" + uuid.NewString() + "&date=2026-10-25")
		},
		"addCustomDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25", "itemId": uuid.NewString()})
		},
		"orderCustomDayPlan": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})
		},
	}
	for _, tt := range tests {
		for op, call := range ops {
			if tt.only != "" && op != tt.only {
				continue
			}
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				resp := call(newCustomDayPlanAPI(t, &fakeCustomDayPlans{err: tt.err}, uuid.New()))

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

// R18, S6: remove is entry-scoped like untick, with no plan access check at
// the gateway; insights-service answers 404 for an entry that is not in a
// custom day plan of the caller, and the date rule for a stale one.
func TestRemoveCustomDayPlanEntry_ForwardsIdentityAndAnswers204(t *testing.T) {
	caller, entryID := uuid.New(), uuid.New()
	c := &fakeCustomDayPlans{}

	resp := newCustomDayPlanAPIWith(t, c, nil, caller).Delete(customEntriesPath + "/" + entryID.String())

	if resp.Code != http.StatusNoContent || resp.Body.Len() != 0 {
		t.Fatalf("status = %d body %q, want 204 with no body", resp.Code, resp.Body.String())
	}
	if c.removed != entryID || c.gotUser != caller {
		t.Fatalf("service removed %s for user %s", c.removed, c.gotUser)
	}
}

func TestRemoveCustomDayPlanEntry_DomainFailuresCarryTheirCode(t *testing.T) {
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
			resp := newCustomDayPlanAPI(t, &fakeCustomDayPlans{err: tc.err}, uuid.New()).Delete(customEntriesPath + "/" + uuid.NewString())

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

func TestListDayPlanCandidates_ForwardsIdentityPlanAndQueryAndPublishesTheCandidates(t *testing.T) {
	caller, planID, item, child, parent := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	parentText := "Graphs"
	c := &fakeCustomDayPlans{candidates: []DayPlanCandidateResponse{
		{ItemID: item, Text: "Read the chapter"},
		{ItemID: child, Text: "Solve 3 BFS problems", ParentItemID: &parent, ParentText: &parentText},
	}}

	resp := newCustomDayPlanAPI(t, c, caller).Get(candidatesPath + "?planId=" + planID.String() + "&q=bfs")

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, body %s", resp.Code, resp.Body.String())
	}
	if c.gotUser != caller || c.gotPlan != planID || c.gotQ == nil || *c.gotQ != "bfs" {
		t.Fatalf("service got user %s plan %s q %v", c.gotUser, c.gotPlan, c.gotQ)
	}
	var body struct {
		Candidates []map[string]any `json:"candidates"`
	}
	if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
		t.Fatal(err)
	}
	top, kid := body.Candidates[0], body.Candidates[1]
	if len(top) != 2 || top["itemId"] != item.String() {
		t.Fatalf("top-level candidate = %v, want itemId and text only", top)
	}
	if kid["parentItemId"] != parent.String() || kid["parentText"] != "Graphs" {
		t.Fatalf("child candidate = %v", kid)
	}
}

// S12: q is optional; absent, nothing is forwarded, and an empty list is
// never null.
func TestListDayPlanCandidates_NoQueryForwardsNoneAndAnEmptyListIsNotNull(t *testing.T) {
	c := &fakeCustomDayPlans{}

	resp := newCustomDayPlanAPI(t, c, uuid.New()).Get(candidatesPath + "?planId=" + uuid.NewString())

	if resp.Code != http.StatusOK || strings.TrimSpace(resp.Body.String()) != `{"candidates":[]}` {
		t.Fatalf("status %d body %s, want {\"candidates\":[]}", resp.Code, resp.Body.String())
	}
	if c.gotQ != nil {
		t.Fatalf("q forwarded as %q, want none", *c.gotQ)
	}
}

// ADR-0005: every shape failure is 422 at the boundary and never reaches
// insights-service. The VALIDATION_FAILED code is the gateway-wide mapper's,
// installed in config and pinned there.
func TestCustomDayPlan_ShapeFailuresAre422AtTheBoundary(t *testing.T) {
	plan, item := uuid.NewString(), uuid.NewString()
	for name, call := range map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"get missing date": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(customDayPlanPath + "?planId=" + plan)
		},
		"get malformed planId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(customDayPlanPath + "?planId=nope&date=2026-10-25")
		},
		"get malformed date": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(customDayPlanPath + "?planId=" + plan + "&date=25-10-2026")
		},
		"add missing itemId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": plan, "date": "2026-10-25"})
		},
		"add malformed itemId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": plan, "date": "2026-10-25", "itemId": "nope"})
		},
		"add malformed date": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": plan, "date": "25-10-2026", "itemId": item})
		},
		"add unknown member": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": plan, "date": "2026-10-25", "itemId": item, "reason": "x"})
		},
		"add identity in body": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": plan, "date": "2026-10-25", "itemId": item, "userId": uuid.NewString()})
		},
		"order missing date": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": plan})
		},
		"order malformed planId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": "nope", "date": "2026-10-25"})
		},
		"order malformed date": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": plan, "date": "25-10-2026"})
		},
		"order unknown member": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": plan, "date": "2026-10-25", "entryIds": []string{item}})
		},
		"order identity in body": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": plan, "date": "2026-10-25", "userId": uuid.NewString()})
		},
		"remove malformed id": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Delete(customEntriesPath + "/nope")
		},
		"candidates missing planId": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(candidatesPath)
		},
		"candidates q over 200": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(candidatesPath + "?planId=" + plan + "&q=" + strings.Repeat("a", 201))
		},
	} {
		t.Run(name, func(t *testing.T) {
			c := &fakeCustomDayPlans{}
			resp := call(newCustomDayPlanAPI(t, c, uuid.New()))

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if c.calls != 0 {
				t.Fatal("a malformed request reached insights-service")
			}
		})
	}
}

// S12: 200 characters is still a valid filter.
func TestListDayPlanCandidates_AQueryOf200IsAccepted(t *testing.T) {
	c := &fakeCustomDayPlans{}
	q := strings.Repeat("a", 200)

	resp := newCustomDayPlanAPI(t, c, uuid.New()).Get(candidatesPath + "?planId=" + uuid.NewString() + "&q=" + q)

	if resp.Code != http.StatusOK || c.gotQ == nil || *c.gotQ != q {
		t.Fatalf("status %d q %v: %s", resp.Code, c.gotQ, resp.Body.String())
	}
}

// R18, D9: the plan-addressed operations ask the gateway's access seam first;
// a stranger gets 404 and the request never reaches insights-service.
func TestCustomDayPlan_PlanAddressedOperationsRefuseAStrangerWith404(t *testing.T) {
	for op, call := range map[string]func(api humatest.TestAPI) *httptest.ResponseRecorder{
		"getCustomDayPlan": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(customDayPlanPath + "?planId=" + uuid.NewString() + "&date=2026-10-25")
		},
		"addCustomDayPlanEntry": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customEntriesPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25", "itemId": uuid.NewString()})
		},
		"listDayPlanCandidates": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Get(candidatesPath + "?planId=" + uuid.NewString())
		},
		// FS-BQ6GA R33: authorize(planId) before any model call is reached.
		"orderCustomDayPlan": func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(customOrderPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})
		},
	} {
		for name, tc := range map[string]struct {
			access     PlanAccess
			wantStatus int
		}{
			"member":     {plangw.NewAccess(relations{rel: plangw.RelationMember}), http.StatusOK},
			"stranger":   {plangw.NewAccess(relations{rel: plangw.RelationNone}), http.StatusNotFound},
			"no checker": {nil, http.StatusForbidden},
		} {
			t.Run(op+"/"+name, func(t *testing.T) {
				c := &fakeCustomDayPlans{}
				resp := call(newCustomDayPlanAPIWith(t, c, tc.access, uuid.New()))

				if resp.Code != tc.wantStatus {
					t.Fatalf("status = %d, want %d: %s", resp.Code, tc.wantStatus, resp.Body.String())
				}
				if reached, allowed := c.calls > 0, tc.wantStatus == http.StatusOK; reached != allowed {
					t.Fatalf("insights-service reached = %v, want %v", reached, allowed)
				}
			})
		}
	}
}

// FS-BQ6GA R10, R33: the caller's plan and date are forwarded with their
// identity, and the outcome comes back with the plan as the key serves it.
func TestOrderCustomDayPlan_ForwardsIdentityPlanAndDateAndPublishesTheOutcomeAndPlan(t *testing.T) {
	for _, outcome := range []string{"ordered", "kept"} {
		caller, planID := uuid.New(), uuid.New()
		plan, item := plannedCustomDayPlan(planID)
		plan.OrdersRemaining = 4
		plan.Entries[0].Reason = "Shop before you cook"
		c := &fakeCustomDayPlans{plan: plan, outcome: outcome}

		resp := newCustomDayPlanAPI(t, c, caller).Post(customOrderPath, map[string]any{"planId": planID.String(), "date": "2026-10-25"})

		if resp.Code != http.StatusOK {
			t.Fatalf("%s: status = %d, body %s", outcome, resp.Code, resp.Body.String())
		}
		if !c.ordered || c.gotUser != caller || c.gotPlan != planID || c.gotDate != "2026-10-25" {
			t.Fatalf("%s: service ordered %v with user %s plan %s date %q", outcome, c.ordered, c.gotUser, c.gotPlan, c.gotDate)
		}
		var body struct {
			Outcome string         `json:"outcome"`
			Plan    map[string]any `json:"plan"`
		}
		if err := json.Unmarshal(resp.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		entry := body.Plan["entries"].([]any)[0].(map[string]any)
		if body.Outcome != outcome || body.Plan["ordersRemaining"] != float64(4) || entry["itemId"] != item.String() ||
			entry["reason"] != "Shop before you cook" {
			t.Fatalf("%s: body = %s", outcome, resp.Body.String())
		}
	}
}

// An empty plan's entries are never null inside the order's answer either.
func TestOrderCustomDayPlan_NotPlannedEntriesAreNotNull(t *testing.T) {
	c := &fakeCustomDayPlans{outcome: "kept", plan: CustomDayPlanResponse{PlanID: uuid.New(), Date: "2026-10-25", Status: "not_planned", OrdersRemaining: 5}}

	resp := newCustomDayPlanAPI(t, c, uuid.New()).Post(customOrderPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})

	if resp.Code != http.StatusOK || !strings.Contains(resp.Body.String(), `"entries":[]`) {
		t.Fatalf("status %d body %s, want entries: []", resp.Code, resp.Body.String())
	}
}

// --- allowances (FS-Y3QMN R17, R18) -----------------------------------------

func newBoundedCustomDayPlanAPI(t *testing.T, c CustomDayPlanService, a Allowances, userID uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil
	_, api := humatest.New(t, cfg)
	RegisterCustomDayPlanOperations(api, c, allowAccess{}, a, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), userID)))
	}, nil)
	return api.(humatest.TestAPI)
}

// R17: each ordered call spends one; with the allowance used the order is 429
// ALLOWANCE_EXHAUSTED and insights is never called.
func TestOrderCustomDayPlan_AllowanceUsedIs429AndInsightsIsNotCalled(t *testing.T) {
	caller, planID := uuid.New(), uuid.New()
	c := &fakeCustomDayPlans{outcome: "ordered"}
	a := &fakeAllowances{limit: 2}
	api := newBoundedCustomDayPlanAPI(t, c, a, caller)
	body := map[string]any{"planId": planID.String(), "date": "2026-10-25"}

	for i := 1; i <= 2; i++ {
		if resp := api.Post(customOrderPath, body); resp.Code != http.StatusOK {
			t.Fatalf("order %d: status = %d, %s", i, resp.Code, resp.Body.String())
		}
	}
	resp := api.Post(customOrderPath, body)

	if resp.Code != http.StatusTooManyRequests || problemCode(t, resp) != errcode.AllowanceExhausted {
		t.Fatalf("third order: status = %d, body %s; want 429 ALLOWANCE_EXHAUSTED", resp.Code, resp.Body.String())
	}
	if c.calls != 2 || a.gotOp != "orderCustomDayPlan" || a.gotUser != caller || a.gaveBack != 0 {
		t.Fatalf("insights called %d times; reserved %q for %s, gave back %d", c.calls, a.gotOp, a.gotUser, a.gaveBack)
	}
}

// R18: outcome kept or any insights error gives the order back; insights' own
// cap passes through unchanged.
func TestOrderCustomDayPlan_GivesTheAllowanceBackWhenNothingWasOrdered(t *testing.T) {
	tests := []struct {
		name       string
		outcome    string
		err        error
		wantStatus int
		wantCode   errcode.Code
		wantKept   bool
	}{
		{"ordered", "ordered", nil, http.StatusOK, "", true},
		{"kept", "kept", nil, http.StatusOK, "", false},
		{"insights' own order cap", "ordered", commongrpc.WithCode(codes.ResourceExhausted, errcode.DayPlanOrderLimit, "5 of 5"),
			http.StatusTooManyRequests, errcode.DayPlanOrderLimit, false},
		{"insights unreachable", "ordered", status.Error(codes.Unavailable, "down"),
			http.StatusServiceUnavailable, errcode.ServiceUnavailable, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a := &fakeAllowances{limit: 2}
			api := newBoundedCustomDayPlanAPI(t, &fakeCustomDayPlans{outcome: tt.outcome, err: tt.err}, a, uuid.New())

			resp := api.Post(customOrderPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})

			if resp.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tt.wantStatus, resp.Body.String())
			}
			if tt.wantCode != "" && problemCode(t, resp) != tt.wantCode {
				t.Fatalf("code = %q, want %q", problemCode(t, resp), tt.wantCode)
			}
			if kept := a.count == 1; kept != tt.wantKept {
				t.Fatalf("count = %d after one order, gave back %d; want kept %v", a.count, a.gaveBack, tt.wantKept)
			}
		})
	}
}

// R17, R13: a ledger that can't answer serves no order uncounted (503), and a
// caller with no users row is 401 UNAUTHENTICATED; insights is never called.
func TestOrderCustomDayPlan_NothingReachesInsightsWithoutAReservation(t *testing.T) {
	for name, tc := range map[string]struct {
		ledgerErr  error
		wantStatus int
		wantCode   errcode.Code
	}{
		"ledger down": {errors.New("db down"), http.StatusServiceUnavailable, errcode.ServiceUnavailable},
		"no user row": {fmt.Errorf("role: %w", commonconstants.ErrNotFound), http.StatusUnauthorized, errcode.Unauthenticated},
	} {
		t.Run(name, func(t *testing.T) {
			c := &fakeCustomDayPlans{outcome: "ordered"}
			a := &fakeAllowances{limit: 2, err: tc.ledgerErr}
			resp := newBoundedCustomDayPlanAPI(t, c, a, uuid.New()).
				Post(customOrderPath, map[string]any{"planId": uuid.NewString(), "date": "2026-10-25"})

			if resp.Code != tc.wantStatus || c.calls != 0 {
				t.Fatalf("status %d (want %d), insights calls %d: %s", resp.Code, tc.wantStatus, c.calls, resp.Body.String())
			}
			if got := problemCode(t, resp); got != tc.wantCode {
				t.Fatalf("code = %q, want %q", got, tc.wantCode)
			}
		})
	}
}
