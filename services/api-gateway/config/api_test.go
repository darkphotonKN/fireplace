package config

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/auth"
	commonauth "github.com/darkphotonKN/fireplace/common/auth"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	authgw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/auth"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"golang.org/x/net/context"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// These exercise the REAL registration path (MountSerialized -> RegisterAPI),
// not a hand-built lookalike. That is what the SetupRouter/RegisterAPI split
// bought: the spike could only test a shape-equivalent engine because the real
// router needed Postgres, RabbitMQ and an API key. This does not.

const testSecret = "test-secret"

// legacyProbePath is a stand-in for "some route that is still enveloped".
// Not a real endpoint, so it never collides with a serialized one.
const legacyProbePath = "/__legacy_probe"

type fakeProfileClient struct {
	user *pb.User
	err  error
}

func (f fakeProfileClient) GetProfileProto(ctx context.Context, id uuid.UUID) (*pb.User, error) {
	if f.err != nil {
		return nil, f.err
	}
	return f.user, nil
}

func (f fakeProfileClient) UpdateProfileProto(ctx context.Context, id uuid.UUID, req authgw.UpdateProfileRequest) (*pb.User, error) {
	if f.err != nil {
		return nil, f.err
	}
	return f.user, nil
}

func sampleUser() *pb.User {
	dn, bio := "kn", "builds things"
	return &pb.User{
		Id:          uuid.New().String(),
		Email:       "a@b.com",
		Name:        "Kranti",
		DisplayName: &dn,
		Bio:         &bio,
		CreatedAt:   timestamppb.New(time.Unix(1700000000, 0)),
		UpdatedAt:   timestamppb.New(time.Unix(1800000000, 0)),
	}
}

// buildEngine mirrors SetupRouter's group structure and calls the same
// MountSerialized it does — but constructs no infrastructure.
func buildEngine(c authgw.ProfileClient) *gin.Engine {
	return buildEngineWithUsers(c, stubUsersClient{})
}

func buildEngineWithUsers(c authgw.ProfileClient, users authgw.UsersClient) *gin.Engine {
	gin.SetMode(gin.TestMode)
	engine := gin.New()

	api := engine.Group("/api")

	// signin used to be stubbed here as a fake legacy public route, to prove
	// serialized and legacy routes coexist. It is now genuinely serialized, and
	// the stub collided with the real registration — gin panics on a duplicate
	// path. The public-surface assertion below now exercises the REAL operation,
	// which is a stronger check than the stub ever was.

	protected := api.Group("")
	protected.Use(auth.AuthMiddleware())
	// A legacy protected route, sibling to the serialized ones, using the
	// untouched middleware and the legacy envelope. Its job is to prove the
	// problem+json fork does not leak into unserialized routes.
	//
	// The path is deliberately one that will NEVER be a real endpoint. It used to
	// be /api/plans, which collided the moment plans were serialized and broke a
	// test that has nothing to do with plans. Pinning a harness stub to a real
	// path makes it fail once per migrated group, for no signal.
	protected.GET(legacyProbePath, func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"statusCode": 200, "message": "ok", "result": []string{}})
	})

	MountSerialized(engine, APIDeps{Profile: c, Users: users, Entitlements: memberCheck()})
	return engine
}

// stubUsersClient satisfies the users seam without a gRPC connection. Every
// method fails: these tests assert on ROUTING and AUTH, never on downstream
// behaviour, so a call reaching the client at all means the request got past
// the middleware — which is exactly what the public/protected tests check.
type stubUsersClient struct{}

func (stubUsersClient) SignUpProto(context.Context, authgw.SignupRequest) (*pb.AuthResponse, error) {
	return nil, status.Error(codes.Unavailable, "stub")
}

func (stubUsersClient) SignInProto(context.Context, authgw.SigninRequest) (*pb.AuthResponse, error) {
	return nil, status.Error(codes.Unavailable, "stub")
}

func (stubUsersClient) RefreshProto(context.Context, authgw.RefreshRequest) (*pb.AuthResponse, error) {
	return nil, status.Error(codes.Unavailable, "stub")
}

func (stubUsersClient) GetUserProto(context.Context, uuid.UUID) (*pb.User, error) {
	return nil, status.Error(codes.Unavailable, "stub")
}

func (stubUsersClient) ListUsersProto(context.Context) ([]*pb.User, error) {
	return nil, status.Error(codes.Unavailable, "stub")
}

func token(t *testing.T) string {
	t.Helper()
	tok, err := commonauth.GenerateJWT(uuid.New(), commonauth.TokenTypeAccess, testSecret, time.Hour)
	if err != nil {
		t.Fatalf("mint token: %v", err)
	}
	return tok
}

func do(t *testing.T, e *gin.Engine, method, path, bearer string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, path, nil)
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	rec := httptest.NewRecorder()
	e.ServeHTTP(rec, req)
	return rec
}

type problemBody struct {
	Type   string `json:"type"`
	Title  string `json:"title"`
	Status int    `json:"status"`
	Detail string `json:"detail"`
	Code   string `json:"code"`
	Errors []any  `json:"errors"`
}

// --- I-0002: mount, identity bridge, doc surface -------------------------

func TestMount_SerializedRouteInheritsAuth(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	e := buildEngine(fakeProfileClient{user: sampleUser()})

	rec := do(t, e, http.MethodGet, "/api/users/profile", "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("want 401, got %d: %s", rec.Code, rec.Body.String())
	}
	// I-0003: the 401 fork must have replaced the legacy envelope.
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
		t.Errorf("401 content-type: want application/problem+json, got %q", ct)
	}
	var p problemBody
	if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
		t.Fatalf("decode problem: %v — %s", err, rec.Body.String())
	}
	if p.Code != string(errcode.Unauthenticated) {
		t.Errorf("code: want UNAUTHENTICATED, got %q", p.Code)
	}
	if p.Status != http.StatusUnauthorized {
		t.Errorf("status member: want 401, got %d", p.Status)
	}
}

func TestMount_LegacyProtectedRouteIsByteIdentical(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	e := buildEngine(fakeProfileClient{user: sampleUser()})

	// The fork must NOT leak: legacy 401 keeps the old envelope exactly.
	rec := do(t, e, http.MethodGet, "/api"+legacyProbePath, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("want 401, got %d", rec.Code)
	}
	if got := strings.TrimSpace(rec.Body.String()); got != `{"message":"unauthorized","statusCode":401}` {
		t.Errorf("legacy 401 body changed — the fork leaked.\ngot: %s", got)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("legacy 401 content-type changed: %q", ct)
	}

	if rec := do(t, e, http.MethodGet, "/api"+legacyProbePath, token(t)); rec.Code != http.StatusOK {
		t.Errorf("legacy route with token: want 200, got %d", rec.Code)
	}
}

func TestMount_PublicSurfacesUnaffected(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	e := buildEngine(fakeProfileClient{user: sampleUser()})

	// signup, signin and refresh are the public operations on the serialized
	// surface. The users group was retrofitted first because it is the only
	// group that exercises the public/protected split at all.
	//
	// The assertion is "not 401", not "200": the stub client fails every call,
	// so reaching it at all proves the request was never challenged for a token.
	// Asserting 200 would require a working downstream and would test
	// auth-service rather than this registration path.
	for _, op := range []struct{ name, path string }{
		{"signin is public", "/api/users/signin"},
		{"signup is public", "/api/users/signup"},
		{"refresh is public", "/api/users/refresh"},
	} {
		t.Run(op.name, func(t *testing.T) {
			rec := do(t, e, http.MethodPost, op.path, "")
			if rec.Code == http.StatusUnauthorized {
				t.Fatalf("%s challenged for a token; it must be callable without one", op.path)
			}
		})
	}

	t.Run("protected users operations still require a token", func(t *testing.T) {
		if rec := do(t, e, http.MethodGet, "/api/users", ""); rec.Code != http.StatusUnauthorized {
			t.Errorf("GET /api/users without a token: want 401, got %d", rec.Code)
		}
	})
	t.Run("openapi document reachable WITHOUT a token", func(t *testing.T) {
		rec := do(t, e, http.MethodGet, "/api/openapi.yaml", "")
		if rec.Code != http.StatusOK {
			t.Fatalf("want 200, got %d", rec.Code)
		}
		if !strings.Contains(rec.Body.String(), "openapi: 3") {
			t.Errorf("not an OpenAPI 3 document:\n%s", rec.Body.String()[:200])
		}
	})
	t.Run("docs UI reachable WITHOUT a token", func(t *testing.T) {
		if rec := do(t, e, http.MethodGet, "/api/docs", ""); rec.Code != http.StatusOK {
			t.Fatalf("want 200, got %d", rec.Code)
		}
	})
}

// --- I-0004: GET /users/profile ------------------------------------------

func TestGetProfile_BareResourceNoEnvelope(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	u := sampleUser()
	e := buildEngine(fakeProfileClient{user: u})

	rec := do(t, e, http.MethodGet, "/api/users/profile", token(t))
	if rec.Code != http.StatusOK {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}

	var raw map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatalf("decode: %v", err)
	}
	for _, banned := range []string{"statusCode", "message", "result", "password", "$schema"} {
		if _, present := raw[banned]; present {
			t.Errorf("response must not contain %q — got %v", banned, raw)
		}
	}
	want := map[string]any{
		"id": u.Id, "email": "a@b.com", "name": "Kranti",
		"displayName": "kn", "bio": "builds things",
	}
	for k, v := range want {
		if raw[k] != v {
			t.Errorf("%s: want %v, got %v", k, v, raw[k])
		}
	}
	// camelCase, not the entity's snake_case created_at/updated_at.
	if _, ok := raw["createdAt"]; !ok {
		t.Error("missing createdAt (entity used created_at — the contract renames it)")
	}
	if len(raw) != 7 {
		t.Errorf("FS-0002 R6 says exactly 7 published fields, got %d: %v", len(raw), raw)
	}
}

func TestGetProfile_IdentityComesFromRequestContext(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	var seen uuid.UUID
	spy := profileClientFunc(func(ctx context.Context, id uuid.UUID) (*pb.User, error) {
		seen = id
		return sampleUser(), nil
	})
	e := buildEngine(spy)

	userID := uuid.New()
	tok, err := commonauth.GenerateJWT(userID, commonauth.TokenTypeAccess, testSecret, time.Hour)
	if err != nil {
		t.Fatalf("mint: %v", err)
	}
	if rec := do(t, e, http.MethodGet, "/api/users/profile", tok); rec.Code != http.StatusOK {
		t.Fatalf("want 200, got %d: %s", rec.Code, rec.Body.String())
	}
	if seen != userID {
		t.Fatalf("identity bridge failed: handler saw %v, token carried %v", seen, userID)
	}
}

func TestGetProfile_DownstreamErrorsBecomeProblems(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	cases := []struct {
		name        string
		err         error
		wantStatus  int
		wantCode    errcode.Code
		mustNotLeak string
	}{
		{"deleted user", status.Error(codes.NotFound, "user 123 gone"), http.StatusNotFound, errcode.NotFound, "user 123 gone"},
		// Changed by FS-0004 R13. This case previously expected 500
		// INTERNAL_ERROR, because StatusFor had no codes.Unavailable arm and
		// everything unrecognised fell through to "internal error". That told a
		// caller the gateway was broken when the truth was that a downstream was
		// unreachable — a different fault, with a different remedy (retry).
		{"auth-service down", status.Error(codes.Unavailable, "dial tcp refused"), http.StatusServiceUnavailable, errcode.ServiceUnavailable, "dial tcp refused"},
		{"internal", status.Error(codes.Internal, "boom"), http.StatusInternalServerError, errcode.Internal, "boom"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := buildEngine(fakeProfileClient{err: tc.err})
			rec := do(t, e, http.MethodGet, "/api/users/profile", token(t))

			if rec.Code != tc.wantStatus {
				t.Errorf("status: want %d, got %d", tc.wantStatus, rec.Code)
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
				t.Errorf("content-type: want problem+json, got %q", ct)
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode: %v — %s", err, rec.Body.String())
			}
			if p.Code != string(tc.wantCode) {
				t.Errorf("code: want %s, got %s", tc.wantCode, p.Code)
			}
			if p.Title == "" {
				t.Error("title empty")
			}
			if strings.Contains(rec.Body.String(), tc.mustNotLeak) {
				t.Errorf("leaked downstream detail %q: %s", tc.mustNotLeak, rec.Body.String())
			}
		})
	}
}

// profileClientFunc adapts a func to ProfileClient for the identity spy.
type profileClientFunc func(ctx context.Context, id uuid.UUID) (*pb.User, error)

func (f profileClientFunc) GetProfileProto(ctx context.Context, id uuid.UUID) (*pb.User, error) {
	return f(ctx, id)
}
func (f profileClientFunc) UpdateProfileProto(ctx context.Context, id uuid.UUID, _ authgw.UpdateProfileRequest) (*pb.User, error) {
	return f(ctx, id)
}

// FS-F6AEE R11: the duplicate operation sits behind the same edge auth as every
// serialized route, and a malformed path uuid is refused at the boundary with
// the contract's VALIDATION_FAILED — neither reaches plan-service (the engine
// carries no checklist client, so reaching it would panic).
func TestMount_DuplicateChecklistRefusesAtTheEdge(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	path := "/api/plans/" + uuid.NewString() + "/checklists/"

	cases := []struct {
		name       string
		path       string
		bearer     string
		wantStatus int
		wantCode   errcode.Code
	}{
		{"no token", path + uuid.NewString() + "/duplicate", "", http.StatusUnauthorized, errcode.Unauthenticated},
		{"malformed item uuid", path + "not-a-uuid/duplicate", token(t), http.StatusUnprocessableEntity, errcode.ValidationFailed},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			e := buildEngine(fakeProfileClient{user: sampleUser()})
			rec := do(t, e, http.MethodPost, tc.path, tc.bearer)

			if rec.Code != tc.wantStatus {
				t.Fatalf("status: want %d, got %d: %s", tc.wantStatus, rec.Code, rec.Body.String())
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v — %s", err, rec.Body.String())
			}
			if p.Code != string(tc.wantCode) {
				t.Errorf("code: want %s, got %q", tc.wantCode, p.Code)
			}
		})
	}
}

// FS-KK5FT R27, R58: every shape failure of setDayPlanReset is 422
// VALIDATION_FAILED from the mounted gateway, decided before the handler. The
// full table is TestSetDayPlanReset_ShapeFailuresAre422AtTheBoundary; this
// proves the code on a representative of each kind.
func TestMount_SetDayPlanResetShapeFailuresAreValidationFailed(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	plan := uuid.NewString()
	for name, body := range map[string]string{
		"hour 13":            `{"planId":"` + plan + `","enabled":true,"hour":13}`,
		"hour 4.5":           `{"planId":"` + plan + `","enabled":true,"hour":4.5}`,
		"missing enabled":    `{"planId":"` + plan + `","hour":4}`,
		"malformed planId":   `{"planId":"nope","enabled":true,"hour":4}`,
		"unknown member":     `{"planId":"` + plan + `","enabled":true,"hour":4,"minute":30}`,
		"keepTodos a string": `{"planId":"` + plan + `","enabled":true,"hour":4,"keepTodos":"yes"}`,
	} {
		t.Run(name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPut, "/api/insights/day-plan/reset", strings.NewReader(body))
			req.Header.Set("Authorization", "Bearer "+token(t))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			buildEngine(fakeProfileClient{user: sampleUser()}).ServeHTTP(rec, req)

			if rec.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", rec.Code, rec.Body.String())
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v — %s", err, rec.Body.String())
			}
			if p.Code != string(errcode.ValidationFailed) {
				t.Errorf("code = %q, want %s", p.Code, errcode.ValidationFailed)
			}
		})
	}
}

// FS-02JBZ §Change: Hours a day, R104, R105: every shape failure of
// setDayPlanSettings is 422 VALIDATION_FAILED from the mounted gateway, decided
// before the handler (which, with no plan-access seam here, would answer 403).
func TestMount_SetDayPlanSettingsShapeFailuresAreValidationFailed(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	plan := uuid.NewString()
	for name, body := range map[string]string{
		"0":                    `{"planId":"` + plan + `","dailyMinutes":0}`,
		"29":                   `{"planId":"` + plan + `","dailyMinutes":29}`,
		"45":                   `{"planId":"` + plan + `","dailyMinutes":45}`,
		"721":                  `{"planId":"` + plan + `","dailyMinutes":721}`,
		"750":                  `{"planId":"` + plan + `","dailyMinutes":750}`,
		"1.5":                  `{"planId":"` + plan + `","dailyMinutes":1.5}`,
		"a string":             `{"planId":"` + plan + `","dailyMinutes":"120"}`,
		"missing dailyMinutes": `{"planId":"` + plan + `"}`,
		"malformed planId":     `{"planId":"nope","dailyMinutes":120}`,
		"unknown member":       `{"planId":"` + plan + `","dailyMinutes":120,"hours":2}`,
	} {
		t.Run(name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPut, "/api/insights/day-plan/settings", strings.NewReader(body))
			req.Header.Set("Authorization", "Bearer "+token(t))
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			buildEngine(fakeProfileClient{user: sampleUser()}).ServeHTTP(rec, req)

			if rec.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", rec.Code, rec.Body.String())
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v — %s", err, rec.Body.String())
			}
			if p.Code != string(errcode.ValidationFailed) {
				t.Errorf("code = %q, want %s", p.Code, errcode.ValidationFailed)
			}
		})
	}
}

// FS-QMRB1 and FS-7VZMC §API surface: the layout and scratchpad operations are
// Secured behind the real auth middleware (no token → 401 UNAUTHENTICATED),
// and a shape failure from the mounted gateway carries VALIDATION_FAILED (each
// package's own table proves each kind is 422).
func TestMount_PlanLayoutAndScratchpadAuthAndShape(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	const layout = "/api/preferences/plan-layout"
	pad := "/api/plans/" + uuid.NewString() + "/scratchpad"

	cases := []struct {
		name       string
		method     string
		path       string
		bearer     string
		body       string
		wantStatus int
		wantCode   errcode.Code
	}{
		{"layout get, no token", http.MethodGet, layout, "", "", http.StatusUnauthorized, errcode.Unauthenticated},
		{"layout put, no token", http.MethodPut, layout, "", `{"rows":[],"hidden":[]}`, http.StatusUnauthorized, errcode.Unauthenticated},
		{"layout put, a user id in the body", http.MethodPut, layout, token(t), `{"rows":[],"hidden":[],"userId":"x"}`, http.StatusUnprocessableEntity, errcode.ValidationFailed},
		{"scratchpad get, no token", http.MethodGet, pad, "", "", http.StatusUnauthorized, errcode.Unauthenticated},
		{"scratchpad put, no token", http.MethodPut, pad, "", `{"text":"","version":0}`, http.StatusUnauthorized, errcode.Unauthenticated},
		{"scratchpad put, a negative version", http.MethodPut, pad, token(t), `{"text":"","version":-1}`, http.StatusUnprocessableEntity, errcode.ValidationFailed},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
			if tc.bearer != "" {
				req.Header.Set("Authorization", "Bearer "+tc.bearer)
			}
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			buildEngine(fakeProfileClient{user: sampleUser()}).ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d: %s", rec.Code, tc.wantStatus, rec.Body.String())
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
				t.Errorf("content-type = %q, want application/problem+json", ct)
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v — %s", err, rec.Body.String())
			}
			if p.Code != string(tc.wantCode) {
				t.Errorf("code = %q, want %s", p.Code, tc.wantCode)
			}
		})
	}
}
