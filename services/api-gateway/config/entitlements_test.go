package config

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	commonbroker "github.com/darkphotonKN/fireplace/common/broker"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	authgw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// fixedRole answers one role for every user.
type fixedRole entitlements.Role

func (r fixedRole) Role(context.Context, uuid.UUID) (entitlements.Role, error) {
	return entitlements.Role(r), nil
}

// memberCheck is the feature check as production wires it, for a caller who is
// a member under the shipped policy: every feature on. The harnesses here use
// it so a gated operation reaches what the test is about.
func memberCheck() *entitlements.Check {
	policy, err := entitlements.LoadPolicy()
	if err != nil {
		panic("load the role policy: " + err.Error())
	}
	return entitlements.NewCheck(policy, fixedRole(entitlements.Member))
}

// onlyOff is a policy with every feature on except one, for every role.
type onlyOff entitlements.Feature

func (o onlyOff) FeatureOn(_ entitlements.Role, f entitlements.Feature) bool {
	return f != entitlements.Feature(o)
}
func (onlyOff) Limit(entitlements.Role, entitlements.Allowance) entitlements.Limit {
	return entitlements.Limit{Unlimited: true}
}
func (onlyOff) GuestBounds() entitlements.GuestBounds { return entitlements.GuestBounds{} }

// FS-Y3QMN R11: every registered operation is either gated by the catalog or
// listed ungated, and the catalog names no operation that isn't registered.
// A new operation can't ship unclassified.
func TestRegisterAPI_EveryOperationIsClassified(t *testing.T) {
	gin.SetMode(gin.TestMode)
	api := RegisterAPI(gin.New(), APIDeps{}, Protected(nil))

	registered := map[string]bool{}
	for _, item := range api.OpenAPI().Paths {
		for _, op := range []string{opID(item.Get), opID(item.Post), opID(item.Put), opID(item.Patch), opID(item.Delete)} {
			if op != "" {
				registered[op] = true
			}
		}
	}

	ungated := entitlements.UngatedOperations()
	for op := range registered {
		if _, gated := entitlements.FeatureFor(op); !gated && !slices.Contains(ungated, op) {
			t.Errorf("operation %s is neither in the catalog nor ungated", op)
		}
	}
	for _, op := range append(entitlements.GatedOperations(), ungated...) {
		if !registered[op] {
			t.Errorf("the catalog names %s, which isn't registered", op)
		}
	}
}

// recordingPlans records whether createPlan reached plan-service.
type recordingPlans struct {
	plangw.PlansClient
	created int
}

func (r *recordingPlans) CreatePlan(context.Context, uuid.UUID, plangw.CreatePlanReq) (*plangw.PlanResp, error) {
	r.created++
	return &plangw.PlanResp{ID: uuid.New(), Name: "p"}, nil
}

// FS-Y3QMN R12: the mounted gateway runs the feature check after
// authentication and before the handler: with plan_create off for the
// caller's role, createPlan is 403 FEATURE_NOT_IN_ROLE whatever the body, and
// plan-service is never called; with it on, the plan is made.
func TestMount_FeatureCheckGuardsCreatePlan(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	const valid = `{"name":"p","focus":"f","planType":"project"}`

	tests := []struct {
		name       string
		policy     entitlements.Policy
		body       string
		wantStatus int
		wantCode   errcode.Code
		wantCalls  int
	}{
		{"off", onlyOff(entitlements.PlanCreate), valid, http.StatusForbidden, errcode.FeatureNotInRole, 0},
		{"off, invalid body", onlyOff(entitlements.PlanCreate), `{}`, http.StatusForbidden, errcode.FeatureNotInRole, 0},
		{"on", onlyOff(entitlements.VideoRecommendations), valid, http.StatusCreated, "", 1},
		{"on, invalid body", onlyOff(entitlements.VideoRecommendations), `{}`, http.StatusUnprocessableEntity, errcode.ValidationFailed, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			gin.SetMode(gin.TestMode)
			engine := gin.New()
			plans := &recordingPlans{}
			MountSerialized(engine, APIDeps{
				Plans:        plans,
				Entitlements: entitlements.NewCheck(tt.policy, fixedRole(entitlements.Member)),
			})

			req := httptest.NewRequest(http.MethodPost, "/api/plans", strings.NewReader(tt.body))
			req.Header.Set("Authorization", "Bearer "+token(t))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			engine.ServeHTTP(rec, req)

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d: %s", rec.Code, tt.wantStatus, rec.Body.String())
			}
			if tt.wantCode != "" {
				var p problemBody
				if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil || p.Code != string(tt.wantCode) {
					t.Errorf("code = %q (%v), want %s", p.Code, err, tt.wantCode)
				}
			}
			if plans.created != tt.wantCalls {
				t.Errorf("plan-service called %d times, want %d", plans.created, tt.wantCalls)
			}
		})
	}

	t.Run("no token is still 401 first", func(t *testing.T) {
		engine := gin.New()
		MountSerialized(engine, APIDeps{Entitlements: entitlements.NewCheck(onlyOff(entitlements.PlanCreate), fixedRole(entitlements.Member))})
		if rec := do(t, engine, http.MethodPost, "/api/plans", ""); rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
	})
}

// FS-Y3QMN R15: the contract documents 403 on every gated operation and 429 on
// every counted one, from the catalog.
func TestRegisterAPI_DocumentsRoleRefusals(t *testing.T) {
	gin.SetMode(gin.TestMode)
	api := RegisterAPI(gin.New(), APIDeps{}, Protected(nil))

	ops := map[string]*huma.Operation{}
	for _, item := range api.OpenAPI().Paths {
		for _, op := range []*huma.Operation{item.Get, item.Post, item.Put, item.Patch, item.Delete} {
			if op != nil {
				ops[op.OperationID] = op
			}
		}
	}
	for _, id := range entitlements.GatedOperations() {
		if r := ops[id].Responses["403"]; r == nil || r.Content["application/problem+json"] == nil {
			t.Errorf("%s documents no problem+json 403", id)
		}
	}
	for _, id := range []string{"planMyDay", "orderCustomDayPlan"} {
		if ops[id].Responses["429"] == nil {
			t.Errorf("%s documents no 429", id)
		}
	}
	if ops["listPlans"].Responses["403"] != nil {
		t.Error("ungated listPlans documents a role 403")
	}
}

// memUsers is the users table in memory: the auth repository's guest paths
// and the role read, so a guest made over HTTP is the one the feature check
// reads.
type memUsers struct {
	authgw.Repository
	mu    sync.Mutex
	users map[uuid.UUID]*authgw.User
	roles map[uuid.UUID]entitlements.Role
}

func (m *memUsers) CreateGuest(_ context.Context, u *authgw.User) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	u.ID = uuid.New()
	m.users[u.ID], m.roles[u.ID] = u, entitlements.Guest
	return nil
}

func (m *memUsers) CountGuestsSince(context.Context, time.Time) (int, error) { return 0, nil }

func (m *memUsers) Delete(_ context.Context, id uuid.UUID) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.users, id)
	delete(m.roles, id)
	return nil
}

func (m *memUsers) IsGuest(_ context.Context, id uuid.UUID) (bool, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.roles[id] == entitlements.Guest, nil
}

func (m *memUsers) ClaimGuest(_ context.Context, in *authgw.ClaimParams) (*authgw.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.roles[in.ID] != entitlements.Guest {
		return nil, commonconstants.ErrForbidden
	}
	u := m.users[in.ID]
	u.Name, u.Email, u.HashedPassword = in.Name, in.Email, in.HashedPassword
	m.roles[in.ID] = entitlements.Member
	return u, nil
}

func (m *memUsers) Role(_ context.Context, id uuid.UUID) (entitlements.Role, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	r, ok := m.roles[id]
	if !ok {
		return "", commonconstants.ErrNotFound
	}
	return r, nil
}

func (m *memUsers) UsageToday(context.Context, uuid.UUID) (map[entitlements.Allowance]int, error) {
	return map[entitlements.Allowance]int{}, nil
}

type nopPublisher struct{}

func (nopPublisher) PublishWithContext(context.Context, string, string, commonbroker.Message) error {
	return nil
}

// guestGateway mounts the gateway as SetupRouter wires it, on memUsers and
// the shipped policy, with plans as plan-service (and its plan access, when
// plans answers relations).
func guestGateway(t *testing.T, plans plangw.PlansClient) (*gin.Engine, *memUsers) {
	t.Helper()
	t.Setenv("JWT_SECRET", testSecret)
	gin.SetMode(gin.TestMode)
	policy, err := entitlements.LoadPolicy()
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	users := &memUsers{users: map[uuid.UUID]*authgw.User{}, roles: map[uuid.UUID]entitlements.Role{}}
	svc := authgw.NewService(users, nopPublisher{}, testSecret, time.Hour, 720*time.Hour)
	var access *plangw.Access
	if src, ok := plans.(plangw.RelationSource); ok {
		access = plangw.NewAccess(src)
	}
	engine := gin.New()
	MountSerialized(engine, APIDeps{
		Plans:          plans,
		PlanAccess:     access,
		Entitlements:   entitlements.NewCheck(policy, users),
		MyEntitlements: entitlements.NewLookup(policy, users, users, nil),
		Guests:         authgw.NewGuests(svc, guestPlans{plans: plans}, policy, authgw.NewGuestLimiter(nil), nil),
	})
	return engine, users
}

func send(t *testing.T, e *gin.Engine, method, path, bearer, body string) *httptest.ResponseRecorder {
	t.Helper()
	var r io.Reader
	if body != "" {
		r = strings.NewReader(body)
	}
	req := httptest.NewRequest(method, path, r)
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, req)
	return rec
}

func wantProblem(t *testing.T, rec *httptest.ResponseRecorder, status int, code errcode.Code) {
	t.Helper()
	var p problemBody
	if rec.Code != status || json.Unmarshal(rec.Body.Bytes(), &p) != nil || p.Code != string(code) {
		t.Errorf("got %d %s, want %d %s", rec.Code, rec.Body.String(), status, code)
	}
}

// FS-Y3QMN R12, R14, R20–R27, end to end with a real guest token: the guest
// is made with its plan, is refused member features with no downstream call,
// sees its role, claims, and its OLD token is then a member's.
func TestMount_GuestTrial(t *testing.T) {
	plans := &recordingPlans{}
	engine, users := guestGateway(t, plans)
	const validPlan = `{"name":"p","focus":"f","planType":"project"}`

	rec := send(t, engine, http.MethodPost, "/api/guest", "", "")
	if rec.Code != http.StatusCreated {
		t.Fatalf("createGuest = %d %s, want 201", rec.Code, rec.Body.String())
	}
	var session struct {
		AccessToken  string    `json:"accessToken"`
		RefreshToken string    `json:"refreshToken"`
		PlanID       uuid.UUID `json:"planId"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &session); err != nil || session.AccessToken == "" || session.RefreshToken == "" || session.PlanID == uuid.Nil {
		t.Fatalf("session = %s (%v), want tokens and a plan id", rec.Body.String(), err)
	}
	if plans.created != 1 {
		t.Fatalf("plan-service made %d plans, want the guest's one", plans.created)
	}
	guest := session.AccessToken

	rec = send(t, engine, http.MethodGet, "/api/me/entitlements", guest, "")
	var ents struct {
		Role     string          `json:"role"`
		Features map[string]bool `json:"features"`
	}
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &ents) != nil || ents.Role != "guest" || ents.Features["plan_create"] {
		t.Fatalf("getEntitlements = %d %s, want role guest, plan_create off", rec.Code, rec.Body.String())
	}

	// Refused before the handler: the downstreams here are nil or recording,
	// so a handler that ran would panic or count.
	planID := session.PlanID.String()
	for _, c := range []struct{ method, path, body string }{
		{http.MethodPost, "/api/plans", validPlan},
		{http.MethodPut, "/api/board", `{}`},
		{http.MethodGet, "/api/insights/suggest-videos?plan_id=" + planID, ""},
		{http.MethodPost, "/api/insights/note-summary", `{}`},
	} {
		wantProblem(t, send(t, engine, c.method, c.path, guest, c.body), http.StatusForbidden, errcode.FeatureNotInRole)
	}
	if plans.created != 1 {
		t.Errorf("a refused createPlan reached plan-service")
	}

	rec = send(t, engine, http.MethodPost, "/api/guest/claim", guest, `{"name":"Ana","email":"ana@x.test","password":"pw"}`)
	var claimed struct {
		AccessToken string `json:"accessToken"`
		UserInfo    struct {
			ID    uuid.UUID `json:"id"`
			Email string    `json:"email"`
		} `json:"userInfo"`
	}
	if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &claimed) != nil || claimed.AccessToken == "" || claimed.UserInfo.Email != "ana@x.test" {
		t.Fatalf("claimGuest = %d %s, want 200 with tokens for ana@x.test", rec.Code, rec.Body.String())
	}
	if users.roles[claimed.UserInfo.ID] != entitlements.Member {
		t.Errorf("claimed row is %s, want the same id as a member", users.roles[claimed.UserInfo.ID])
	}

	if rec := send(t, engine, http.MethodPost, "/api/plans", guest, validPlan); rec.Code != http.StatusCreated {
		t.Errorf("old guest token's createPlan after the claim = %d %s, want 201", rec.Code, rec.Body.String())
	}
	wantProblem(t, send(t, engine, http.MethodPost, "/api/guest/claim", guest, `{"name":"B","email":"b@x.test","password":"pw"}`),
		http.StatusForbidden, errcode.Forbidden)
}

// FS-Y3QMN R21, R22 over HTTP: a fourth guest from one IP in the hour is 429
// GUEST_LIMIT_REACHED; a failed plan create answers as plan-service failed and
// leaves no guest.
func TestMount_CreateGuestRefusals(t *testing.T) {
	t.Run("per IP", func(t *testing.T) {
		engine, users := guestGateway(t, &recordingPlans{})
		for i := 0; i < 3; i++ {
			if rec := send(t, engine, http.MethodPost, "/api/guest", "", ""); rec.Code != http.StatusCreated {
				t.Fatalf("guest %d = %d, want 201", i+1, rec.Code)
			}
		}
		wantProblem(t, send(t, engine, http.MethodPost, "/api/guest", "", ""), http.StatusTooManyRequests, errcode.GuestLimitReached)
		if len(users.users) != 3 {
			t.Errorf("%d guests, want 3", len(users.users))
		}
	})
	t.Run("plan-service down", func(t *testing.T) {
		engine, users := guestGateway(t, failingPlans{})
		wantProblem(t, send(t, engine, http.MethodPost, "/api/guest", "", ""), http.StatusServiceUnavailable, errcode.ServiceUnavailable)
		if len(users.users) != 0 {
			t.Errorf("%d guests left behind, want none", len(users.users))
		}
	})
}

type failingPlans struct{ plangw.PlansClient }

func (failingPlans) CreatePlan(context.Context, uuid.UUID, plangw.CreatePlanReq) (*plangw.PlanResp, error) {
	return nil, status.Error(codes.Unavailable, "plan-service down")
}

// ownedPlans is plan-service for a caller who owns every plan: it records
// each access check and each delete.
type ownedPlans struct {
	recordingPlans
	accessChecks, deleted int
}

func (o *ownedPlans) GetPlanAccess(context.Context, uuid.UUID, uuid.UUID) (plangw.Relation, error) {
	o.accessChecks++
	return plangw.RelationOwner, nil
}

func (o *ownedPlans) DeletePlan(context.Context, uuid.UUID, uuid.UUID) error {
	o.deleted++
	return nil
}

// FS-Y3QMN D16, R9 (plan_delete): a guest's deletePlan on its own plan is 403
// FEATURE_NOT_IN_ROLE before plan access is asked, and nothing is deleted;
// once claimed, the same owner's delete is served under owner-only access.
func TestMount_GuestCantDeleteItsPlan(t *testing.T) {
	plans := &ownedPlans{}
	engine, _ := guestGateway(t, plans)

	rec := send(t, engine, http.MethodPost, "/api/guest", "", "")
	var session struct {
		AccessToken string    `json:"accessToken"`
		PlanID      uuid.UUID `json:"planId"`
	}
	if rec.Code != http.StatusCreated || json.Unmarshal(rec.Body.Bytes(), &session) != nil {
		t.Fatalf("createGuest = %d %s, want 201", rec.Code, rec.Body.String())
	}
	planPath := "/api/plans/" + session.PlanID.String()

	rec = send(t, engine, http.MethodGet, "/api/me/entitlements", session.AccessToken, "")
	var ents struct {
		Features map[string]bool `json:"features"`
	}
	if json.Unmarshal(rec.Body.Bytes(), &ents) != nil || ents.Features["plan_delete"] {
		t.Errorf("guest entitlements = %s, want plan_delete off", rec.Body.String())
	}

	wantProblem(t, send(t, engine, http.MethodDelete, planPath, session.AccessToken, ""), http.StatusForbidden, errcode.FeatureNotInRole)
	if plans.accessChecks != 0 || plans.deleted != 0 {
		t.Fatalf("refused delete reached plan-service: %d access checks, %d deletes", plans.accessChecks, plans.deleted)
	}

	if rec := send(t, engine, http.MethodPost, "/api/guest/claim", session.AccessToken, `{"name":"Ana","email":"ana@x.test","password":"pw"}`); rec.Code != http.StatusOK {
		t.Fatalf("claimGuest = %d %s, want 200", rec.Code, rec.Body.String())
	}
	if rec := send(t, engine, http.MethodDelete, planPath, session.AccessToken, ""); rec.Code != http.StatusNoContent {
		t.Fatalf("member owner's deletePlan = %d %s, want 204", rec.Code, rec.Body.String())
	}
	if plans.accessChecks != 1 || plans.deleted != 1 {
		t.Errorf("member delete: %d access checks, %d deletes, want 1 and 1", plans.accessChecks, plans.deleted)
	}
}
