package insights

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
)

type recordingSuggestions struct {
	gotPlanID uuid.UUID
	gotUserID uuid.UUID
	single    string
}

func (r *recordingSuggestions) GenerateSuggestions(ctx context.Context, planID, userID uuid.UUID) (string, error) {
	r.gotPlanID, r.gotUserID = planID, userID
	return r.single, nil
}

type recordingVideos struct {
	gotPlanID uuid.UUID
	gotUserID uuid.UUID
	videos    []VideoSuggestionResponse
	reads     int
	refreshes int
}

func (r *recordingVideos) GetSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]VideoSuggestionResponse, error) {
	r.gotPlanID, r.gotUserID = planID, userID
	r.reads++
	return r.videos, nil
}

func (r *recordingVideos) RefreshSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]VideoSuggestionResponse, error) {
	r.gotPlanID, r.gotUserID = planID, userID
	r.refreshes++
	return r.videos, nil
}

type allowAccess struct{}

func (allowAccess) RequireMember(ctx context.Context, planID, userID uuid.UUID) error {
	return nil
}

func newInsightsAPI(t *testing.T, s SuggestionsService, v VideoSuggestionsService) humatest.TestAPI {
	return newInsightsAPIAs(t, s, v, uuid.New())
}

func newInsightsAPIAs(t *testing.T, s SuggestionsService, v VideoSuggestionsService, userID uuid.UUID) humatest.TestAPI {
	t.Helper()
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	RegisterInsightsOperations(api, s, v, allowAccess{}, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), userID)))
	}, nil)
	return api.(humatest.TestAPI)
}

// The in-process implementation took a plan id and NOTHING else — no user id,
// no ownership assertion, so any authenticated caller could read suggestions
// for any plan. insights-service fetches plan context through plan-service,
// which enforces ownership, so the caller's identity has to reach it. This is
// the behaviour change the strangler repoint carries.
func TestInsights_CallerIdentityReachesTheService(t *testing.T) {
	caller := uuid.MustParse("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
	planID := uuid.New()

	t.Run("suggestion", func(t *testing.T) {
		s := &recordingSuggestions{}
		api := newInsightsAPIAs(t, s, &recordingVideos{}, caller)
		api.Get("/api/insights/checklist-suggestion?plan_id=" + planID.String())
		if s.gotUserID != caller {
			t.Fatalf("userID = %s, want %s", s.gotUserID, caller)
		}
	})
	t.Run("videos", func(t *testing.T) {
		v := &recordingVideos{}
		api := newInsightsAPIAs(t, &recordingSuggestions{}, v, caller)
		api.Get("/api/insights/suggest-videos?plan_id=" + planID.String())
		if v.gotUserID != caller {
			t.Fatalf("userID = %s, want %s", v.gotUserID, caller)
		}
	})
	t.Run("refresh videos", func(t *testing.T) {
		v := &recordingVideos{}
		api := newInsightsAPIAs(t, &recordingSuggestions{}, v, caller)
		api.Post("/api/insights/suggest-videos?plan_id=" + planID.String())
		if v.gotUserID != caller {
			t.Fatalf("userID = %s, want %s", v.gotUserID, caller)
		}
	})
}

// plan_id is snake_case here while notes uses camelCase. Both are transcribed
// as they ship (R6) — normalizing is a later feature's job.
func TestInsights_PlanIDIsSnakeCaseQueryParam(t *testing.T) {
	planID := uuid.New()
	s := &recordingSuggestions{single: "Do the thing"}
	v := &recordingVideos{}
	api := newInsightsAPI(t, s, v)

	resp := api.Get("/api/insights/checklist-suggestion?plan_id=" + planID.String())
	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", resp.Code, resp.Body.String())
	}
	if s.gotPlanID != planID {
		t.Fatalf("planID = %s, want %s", s.gotPlanID, planID)
	}
}

// The single suggestion ships as a bare string inside `result` today, so with
// the envelope gone the body IS the string. No wrapper object is invented (R6).
func TestGetChecklistSuggestion_BodyIsBareString(t *testing.T) {
	s := &recordingSuggestions{single: "Review your current project priorities"}
	api := newInsightsAPI(t, s, &recordingVideos{})

	resp := api.Get("/api/insights/checklist-suggestion?plan_id=" + uuid.New().String())
	if got := strings.TrimSpace(resp.Body.String()); got != `"Review your current project priorities"` {
		t.Fatalf("body = %s, want a bare JSON string", got)
	}
}

// The legacy daily set is gone (FS-DF4ZB R55, L14): Today's moves replaced it,
// so the route is unregistered and absent from the contract.
func TestGetDailyChecklistSuggestion_Removed_Is404AndUnpublished(t *testing.T) {
	api := newInsightsAPI(t, &recordingSuggestions{}, &recordingVideos{})
	const path = "/api/insights/checklist-suggestion-daily"

	resp := api.Get(path + "?plan_id=" + uuid.New().String())
	if resp.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404: %s", resp.Code, resp.Body.String())
	}
	if _, ok := api.OpenAPI().Paths[path]; ok {
		t.Fatalf("%s is still published in the contract", path)
	}
}

// Empty results marshal to [] and never null (FS-0004 §Edge States).
func TestInsights_EmptyCollectionsAreArraysNotNull(t *testing.T) {
	api := newInsightsAPI(t, &recordingSuggestions{}, &recordingVideos{})
	planID := uuid.New().String()

	path := "/api/insights/suggest-videos?plan_id=" + planID
	if got := strings.TrimSpace(api.Get(path).Body.String()); got != "[]" {
		t.Fatalf("GET %s body = %s, want []", path, got)
	}
	if got := strings.TrimSpace(api.Post(path).Body.String()); got != "[]" {
		t.Fatalf("POST %s body = %s, want []", path, got)
	}
}

// ADR-0019 clauses 1-2: the plan page's GET reads the stored videos and never
// refreshes them; only the POST, the user's Refresh videos press, generates.
// Both answer the same bare array.
func TestSuggestedVideos_GetReadsAndOnlyPostRefreshes(t *testing.T) {
	stored := []VideoSuggestionResponse{{Title: "Go channels", URL: "https://youtu.be/abc"}}
	path := "/api/insights/suggest-videos?plan_id=" + uuid.NewString()

	t.Run("GET", func(t *testing.T) {
		v := &recordingVideos{videos: stored}
		resp := newInsightsAPI(t, &recordingSuggestions{}, v).Get(path)

		if resp.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200: %s", resp.Code, resp.Body.String())
		}
		if v.reads != 1 || v.refreshes != 0 {
			t.Fatalf("reads = %d, refreshes = %d; want 1 read and no refresh", v.reads, v.refreshes)
		}
		assertVideosBody(t, resp.Body.Bytes(), stored)
	})
	t.Run("POST", func(t *testing.T) {
		v := &recordingVideos{videos: stored}
		resp := newInsightsAPI(t, &recordingSuggestions{}, v).Post(path)

		if resp.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200: %s", resp.Code, resp.Body.String())
		}
		if v.refreshes != 1 || v.reads != 0 {
			t.Fatalf("refreshes = %d, reads = %d; want 1 refresh and no read", v.refreshes, v.reads)
		}
		assertVideosBody(t, resp.Body.Bytes(), stored)
	})
}

func assertVideosBody(t *testing.T, body []byte, want []VideoSuggestionResponse) {
	t.Helper()
	var got []VideoSuggestionResponse
	if err := json.Unmarshal(body, &got); err != nil {
		t.Fatalf("body is not a bare array of videos: %v: %s", err, body)
	}
	if len(got) != len(want) || got[0] != want[0] {
		t.Fatalf("videos = %+v, want %+v", got, want)
	}
}

// failingGenerators answers every insights call with err.
type failingGenerators struct{ err error }

func (f failingGenerators) GenerateSuggestions(context.Context, uuid.UUID, uuid.UUID) (string, error) {
	return "", f.err
}
func (f failingGenerators) GetSuggestedVideos(context.Context, uuid.UUID, uuid.UUID) ([]VideoSuggestionResponse, error) {
	return nil, f.err
}
func (f failingGenerators) RefreshSuggestedVideos(context.Context, uuid.UUID, uuid.UUID) ([]VideoSuggestionResponse, error) {
	return nil, f.err
}

// Over the global token budget insights-service answers ResourceExhausted with
// LLM_BUDGET_EXHAUSTED; the two generating operations publish it as 429 with
// that code, and declare the 429 in the contract (FS-02JBZ R33, R60). The
// videos GET is a read that never generates, so it declares no 429.
func TestInsights_BudgetExhaustedIs429WithItsCode(t *testing.T) {
	f := failingGenerators{err: commongrpc.WithCode(codes.ResourceExhausted, errcode.LLMBudgetExhausted, "budget spent")}
	api := newInsightsAPI(t, f, f)

	for _, r := range []struct{ method, path string }{
		{http.MethodGet, "/api/insights/checklist-suggestion"},
		{http.MethodPost, "/api/insights/suggest-videos"},
	} {
		t.Run(r.method+" "+r.path, func(t *testing.T) {
			resp := api.Do(r.method, r.path+"?plan_id="+uuid.NewString())

			if resp.Code != http.StatusTooManyRequests {
				t.Fatalf("status = %d, want 429: %s", resp.Code, resp.Body.String())
			}
			var p struct {
				Code errcode.Code `json:"code"`
			}
			json.Unmarshal(resp.Body.Bytes(), &p)
			if p.Code != errcode.LLMBudgetExhausted {
				t.Fatalf("code = %q, want LLM_BUDGET_EXHAUSTED", p.Code)
			}
			op := api.OpenAPI().Paths[r.path].Get
			if r.method == http.MethodPost {
				op = api.OpenAPI().Paths[r.path].Post
			}
			if _, ok := op.Responses["429"]; !ok {
				t.Fatalf("%s %s does not declare 429", r.method, r.path)
			}
		})
	}

	if _, ok := api.OpenAPI().Paths["/api/insights/suggest-videos"].Get.Responses["429"]; ok {
		t.Fatal("GET /api/insights/suggest-videos declares 429, but a read never generates")
	}
}

// Over a person's daily video refreshes insights-service answers
// ResourceExhausted with VIDEO_REFRESH_LIMIT_REACHED; the refresh publishes it
// as 429 with that code, and its contract says so.
func TestInsights_VideoRefreshLimitIs429WithItsCode(t *testing.T) {
	f := failingGenerators{err: commongrpc.WithCode(codes.ResourceExhausted, errcode.VideoRefreshLimitReached, "5 of 5 spent")}
	api := newInsightsAPI(t, f, f)

	resp := api.Do(http.MethodPost, "/api/insights/suggest-videos?plan_id="+uuid.NewString())

	if resp.Code != http.StatusTooManyRequests {
		t.Fatalf("status = %d, want 429: %s", resp.Code, resp.Body.String())
	}
	var p struct {
		Code errcode.Code `json:"code"`
	}
	json.Unmarshal(resp.Body.Bytes(), &p)
	if p.Code != errcode.VideoRefreshLimitReached {
		t.Fatalf("code = %q, want VIDEO_REFRESH_LIMIT_REACHED", p.Code)
	}
	if d := api.OpenAPI().Paths["/api/insights/suggest-videos"].Post.Description; !strings.Contains(d, "VIDEO_REFRESH_LIMIT_REACHED") {
		t.Fatalf("POST description does not name VIDEO_REFRESH_LIMIT_REACHED: %q", d)
	}
}
