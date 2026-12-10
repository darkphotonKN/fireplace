package insights

import (
	"context"
	"net/http"
	"slices"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// relations plays plan-service's relation answer behind the gateway's real
// access seam.
type relations struct {
	rel plangw.Relation
	err error
}

func (r relations) GetPlanAccess(ctx context.Context, planID, userID uuid.UUID) (plangw.Relation, error) {
	return r.rel, r.err
}

var insightsRoutes = []struct{ method, path string }{
	{http.MethodGet, "/api/insights/checklist-suggestion"},
	{http.MethodGet, "/api/insights/suggest-videos"},
	{http.MethodPost, "/api/insights/suggest-videos"},
}

// R4, R7, R5, R8: the ?plan_id= routes were open to any signed-in caller.
// They are now owner-or-member, a stranger gets 404, and a refused request
// never reaches insights-service.
func TestInsightsOperations_Access(t *testing.T) {
	cases := []struct {
		name       string
		access     PlanAccess
		wantStatus int
	}{
		{"owner", plangw.NewAccess(relations{rel: plangw.RelationOwner}), http.StatusOK},
		{"member", plangw.NewAccess(relations{rel: plangw.RelationMember}), http.StatusOK},
		{"stranger", plangw.NewAccess(relations{rel: plangw.RelationNone}), http.StatusNotFound},
		{"plan-service down", plangw.NewAccess(relations{err: status.Error(codes.Unavailable, "down")}), http.StatusServiceUnavailable},
		{"no checker", nil, http.StatusForbidden},
	}
	for _, tc := range cases {
		for _, r := range insightsRoutes {
			t.Run(tc.name+" "+r.method+" "+r.path, func(t *testing.T) {
				s, v := &recordingSuggestions{}, &recordingVideos{}
				_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
				RegisterInsightsOperations(api, s, v, tc.access, func(ctx huma.Context, next func(huma.Context)) {
					next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), uuid.New())))
				}, nil)

				resp := api.(humatest.TestAPI).Do(r.method, r.path+"?plan_id="+uuid.New().String())

				if resp.Code != tc.wantStatus {
					t.Fatalf("status = %d, want %d: %s", resp.Code, tc.wantStatus, resp.Body.String())
				}
				reached := s.gotPlanID != uuid.Nil || v.gotPlanID != uuid.Nil
				if allowed := tc.wantStatus == http.StatusOK; reached != allowed {
					t.Errorf("insights-service reached = %v, want %v", reached, allowed)
				}
			})
		}
	}
}

// The operations declare the 404 they now produce.
func TestInsightsOperations_Declare404(t *testing.T) {
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	RegisterInsightsOperations(api, nil, nil, nil, func(ctx huma.Context, next func(huma.Context)) {}, nil)

	for _, r := range insightsRoutes {
		path := r.method + " " + r.path
		op := api.OpenAPI().Paths[r.path].Get
		if r.method == http.MethodPost {
			op = api.OpenAPI().Paths[r.path].Post
		}
		if op == nil {
			t.Fatalf("%s: no operation", path)
		}
		if _, ok := op.Responses["404"]; !ok {
			keys := make([]string, 0, len(op.Responses))
			for k := range op.Responses {
				keys = append(keys, k)
			}
			slices.Sort(keys)
			t.Errorf("%s declares %v, want 404 among them", path, keys)
		}
	}
}
