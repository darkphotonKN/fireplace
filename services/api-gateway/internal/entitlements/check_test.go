package entitlements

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
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// fakePolicy turns on exactly the features it lists, for every role.
type fakePolicy map[Feature]bool

func (p fakePolicy) FeatureOn(_ Role, f Feature) bool { return p[f] }
func (fakePolicy) Limit(Role, Allowance) Limit        { return Limit{} }
func (fakePolicy) GuestBounds() GuestBounds           { return GuestBounds{} }

// countingRoles answers one role (or error) and counts the reads.
type countingRoles struct {
	role  Role
	err   error
	reads int
}

func (r *countingRoles) Role(context.Context, uuid.UUID) (Role, error) {
	r.reads++
	return r.role, r.err
}

// checkedAPI registers a gated operation (createPlan, POST /gated) and an
// ungated one (listPlans, GET /ungated) behind the check, with the caller's
// identity on the context when user isn't uuid.Nil. served counts handler
// runs.
func checkedAPI(t *testing.T, check *Check, user uuid.UUID, served *int) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil
	_, api := humatest.New(t, cfg)
	identify := func(ctx huma.Context, next func(huma.Context)) {
		if user != uuid.Nil {
			ctx = huma.WithContext(ctx, auth.WithUserID(ctx.Context(), user))
		}
		next(ctx)
	}
	handler := func(context.Context, *struct{}) (*struct{}, error) { *served++; return nil, nil }
	for _, op := range []huma.Operation{
		{OperationID: "createPlan", Method: http.MethodPost, Path: "/gated"},
		{OperationID: "listPlans", Method: http.MethodGet, Path: "/ungated"},
	} {
		op.Middlewares = huma.Middlewares{identify, check.Middleware}
		huma.Register(api, op, handler)
	}
	return api
}

func problemOf(t *testing.T, body []byte) (code errcode.Code, detail string) {
	t.Helper()
	var p struct {
		Code   errcode.Code `json:"code"`
		Detail string       `json:"detail"`
	}
	if err := json.Unmarshal(body, &p); err != nil {
		t.Fatalf("decode problem: %v: %s", err, body)
	}
	return p.Code, p.Detail
}

// FS-Y3QMN R12, R13, R16: a gated operation reads the role once and is served
// only when its feature is on; refused, the handler never runs and the
// problem names the feature in words. A missing user is 401, a failed read 503
// (fail closed). An ungated operation reads no role.
func TestCheck_Middleware(t *testing.T) {
	notFound := fmt.Errorf("read role: %w", commonconstants.ErrNotFound)
	tests := []struct {
		name       string
		policy     fakePolicy
		roles      *countingRoles
		user       uuid.UUID
		path       string
		wantStatus int
		wantCode   errcode.Code
		wantReads  int
	}{
		{"feature on", fakePolicy{PlanCreate: true}, &countingRoles{role: Member}, uuid.New(), "/gated", http.StatusNoContent, "", 1},
		{"feature off", fakePolicy{}, &countingRoles{role: Member}, uuid.New(), "/gated", http.StatusForbidden, errcode.FeatureNotInRole, 1},
		{"user row gone", fakePolicy{PlanCreate: true}, &countingRoles{err: notFound}, uuid.New(), "/gated", http.StatusUnauthorized, errcode.Unauthenticated, 1},
		{"role read fails", fakePolicy{PlanCreate: true}, &countingRoles{err: errors.New("db down")}, uuid.New(), "/gated", http.StatusServiceUnavailable, errcode.ServiceUnavailable, 1},
		{"no identity", fakePolicy{PlanCreate: true}, &countingRoles{role: Member}, uuid.Nil, "/gated", http.StatusUnauthorized, errcode.Unauthenticated, 0},
		{"ungated reads no role", fakePolicy{}, &countingRoles{role: Guest}, uuid.New(), "/ungated", http.StatusNoContent, "", 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			served := 0
			api := checkedAPI(t, NewCheck(tt.policy, tt.roles), tt.user, &served)

			var resp *httptest.ResponseRecorder
			if tt.path == "/gated" {
				resp = api.Post(tt.path, map[string]any{})
			} else {
				resp = api.Get(tt.path)
			}
			if resp.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tt.wantStatus, resp.Body.String())
			}
			if tt.wantCode != "" {
				if ct := resp.Header().Get("Content-Type"); ct != "application/problem+json" {
					t.Errorf("content-type = %q, want application/problem+json", ct)
				}
				code, detail := problemOf(t, resp.Body.Bytes())
				if code != tt.wantCode {
					t.Errorf("code = %q, want %q", code, tt.wantCode)
				}
				if tt.wantCode == errcode.FeatureNotInRole && (!strings.Contains(detail, "Creating plans") || !strings.Contains(detail, "member")) {
					t.Errorf("detail = %q, want it to name the feature and say members have it", detail)
				}
			}
			if tt.roles.reads != tt.wantReads {
				t.Errorf("role reads = %d, want %d", tt.roles.reads, tt.wantReads)
			}
			if wantServed := tt.wantCode == ""; (served == 1) != wantServed {
				t.Errorf("handler ran %d times, want served=%v", served, wantServed)
			}
		})
	}
}

// FS-Y3QMN R12: the check fails closed when it can't decide, with no branch
// that serves: a nil Check and a context with no operation are both 503.
func TestCheck_Middleware_CantDecide_Is503(t *testing.T) {
	t.Run("nil check", func(t *testing.T) {
		served := 0
		resp := checkedAPI(t, nil, uuid.New(), &served).Post("/gated", map[string]any{})
		if resp.Code != http.StatusServiceUnavailable || served != 0 {
			t.Fatalf("status = %d, served = %d; want 503, 0", resp.Code, served)
		}
		if code, _ := problemOf(t, resp.Body.Bytes()); code != errcode.ServiceUnavailable {
			t.Errorf("code = %q, want %q", code, errcode.ServiceUnavailable)
		}
	})
	t.Run("no operation", func(t *testing.T) {
		roles := &countingRoles{role: Member}
		rec := httptest.NewRecorder()
		ctx := humatest.NewContext(nil, httptest.NewRequest(http.MethodPost, "/gated", nil), rec)
		served := 0
		NewCheck(fakePolicy{PlanCreate: true}, roles).Middleware(ctx, func(huma.Context) { served++ })
		if rec.Code != http.StatusServiceUnavailable || served != 0 {
			t.Fatalf("status = %d, served = %d; want 503, 0", rec.Code, served)
		}
		if code, _ := problemOf(t, rec.Body.Bytes()); code != errcode.ServiceUnavailable {
			t.Errorf("code = %q, want %q", code, errcode.ServiceUnavailable)
		}
		if roles.reads != 0 {
			t.Errorf("role reads = %d, want 0", roles.reads)
		}
	})
}
