package config

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/drawingboard"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// acceptingBoard answers every save as stored, so a request that reaches it
// got past the auth middleware and the body limit.
type acceptingBoard struct{}

func (acceptingBoard) Get(context.Context, uuid.UUID) (drawingboard.Board, error) {
	return drawingboard.Board{}, nil
}

func (acceptingBoard) Save(_ context.Context, _ uuid.UUID, doc []byte, from int64) (drawingboard.Board, error) {
	return drawingboard.Board{Document: doc, Version: from + 1}, nil
}

func (acceptingBoard) GetLink(context.Context, uuid.UUID) (*drawingboard.Link, error) {
	return nil, nil
}

func (acceptingBoard) Clear(context.Context, uuid.UUID) error { return nil }

// boardBody is a save body of exactly n bytes: an object document whose one
// string member is padded to fill the rest.
func boardBody(t *testing.T, n int) string {
	t.Helper()
	const head, tail = `{"version":0,"document":{"pad":"`, `"}}`
	body := head + strings.Repeat("x", n-len(head)-len(tail)) + tail
	if len(body) != n {
		t.Fatalf("built a %d byte body, want %d", len(body), n)
	}
	return body
}

// FS-KP5R3 R10, R16, R17, R63, R75, §API surface: the board operations,
// the link read and the copy operations are Secured behind the real auth
// middleware; a save body of exactly 2 MiB is read and one byte more is 413
// DRAWING_TOO_LARGE as problem+json, through the gateway's huma error hook, as
// is a copy body over its 1 MiB limit (before the copier, unwired here, is
// asked); a 413's detail states the real cap, not huma's cap+1; a shape failure
// carries VALIDATION_FAILED.
func TestMount_DrawingBoard(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	const path = "/api/board"
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	MountSerialized(engine, APIDeps{DrawingBoard: acceptingBoard{}, Entitlements: memberCheck()})

	cases := []struct {
		name       string
		method     string
		bearer     string
		body       string
		wantStatus int
		wantCode   errcode.Code // "" on success
		sub        string       // after /api/board
	}{
		{"get, no token", http.MethodGet, "", "", http.StatusUnauthorized, errcode.Unauthenticated, ""},
		{"put, no token", http.MethodPut, "", `{"document":{},"version":0}`, http.StatusUnauthorized, errcode.Unauthenticated, ""},
		{"delete, no token", http.MethodDelete, "", "", http.StatusUnauthorized, errcode.Unauthenticated, ""},
		{"link, no token", http.MethodGet, "", "", http.StatusUnauthorized, errcode.Unauthenticated, "/link"},
		{"copy, no token", http.MethodPost, "", "{}", http.StatusUnauthorized, errcode.Unauthenticated, "/copies"},
		{"update copy, no token", http.MethodPut, "", "{}", http.StatusUnauthorized, errcode.Unauthenticated, "/copy"},
		{"copy, over 1 MiB", http.MethodPost, token(t), boardBody(t, 1<<20+1), http.StatusRequestEntityTooLarge, errcode.DrawingTooLarge, "/copies"},
		{"update copy, over 1 MiB", http.MethodPut, token(t), boardBody(t, 1<<20+1), http.StatusRequestEntityTooLarge, errcode.DrawingTooLarge, "/copy"},
		{"link, signed in", http.MethodGet, token(t), "", http.StatusOK, "", "/link"},
		{"put, exactly 2 MiB", http.MethodPut, token(t), boardBody(t, drawingboard.MaxBodyBytes), http.StatusOK, "", ""},
		{"put, one byte over", http.MethodPut, token(t), boardBody(t, drawingboard.MaxBodyBytes+1), http.StatusRequestEntityTooLarge, errcode.DrawingTooLarge, ""},
		{"put, a document that isn't an object", http.MethodPut, token(t), `{"document":[],"version":0}`, http.StatusUnprocessableEntity, errcode.ValidationFailed, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, path+tc.sub, strings.NewReader(tc.body))
			if tc.bearer != "" {
				req.Header.Set("Authorization", "Bearer "+tc.bearer)
			}
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			engine.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d: %.300s", rec.Code, tc.wantStatus, rec.Body.String())
			}
			if tc.wantCode == "" {
				return
			}
			if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
				t.Errorf("content-type = %q, want application/problem+json", ct)
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v: %s", err, rec.Body.String())
			}
			if p.Code != string(tc.wantCode) || p.Status != tc.wantStatus {
				t.Errorf("problem = %d %q, want %d %s", p.Status, p.Code, tc.wantStatus, tc.wantCode)
			}
			// Every 413 row sends one byte over its cap.
			if want := fmt.Sprintf("request body is too large limit=%d bytes", len(tc.body)-1); tc.wantStatus == http.StatusRequestEntityTooLarge && p.Detail != want {
				t.Errorf("detail = %q, want %q", p.Detail, want)
			}
		})
	}
}

// planDrawingBody is a plan drawing save body of exactly n bytes, the
// thumbnail inside it: an object document padded to fill the rest.
func planDrawingBody(t *testing.T, n int) string {
	t.Helper()
	const head, tail = `{"version":1,"thumbnail":"iVBORw0KGgo=","document":{"pad":"`, `"}}`
	body := head + strings.Repeat("x", n-len(head)-len(tail)) + tail
	if len(body) != n {
		t.Fatalf("built a %d byte body, want %d", len(body), n)
	}
	return body
}

// FS-KP5R3 R10, R47, R63: putPlanDrawing is Secured behind the real auth
// middleware, and one byte over its 2 MiB body cap is 413 DRAWING_TOO_LARGE as
// problem+json through the gateway's huma error hook, before the access seam
// or plan-service is asked (neither is wired here).
func TestMount_PlanDrawing(t *testing.T) {
	t.Setenv("JWT_SECRET", testSecret)
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	MountSerialized(engine, APIDeps{Entitlements: memberCheck()})
	path := "/api/plans/" + uuid.NewString() + "/drawings/" + uuid.NewString()

	cases := []struct {
		name       string
		method     string
		path       string
		bearer     string
		body       string
		wantStatus int
		wantCode   errcode.Code
	}{
		{"get, no token", http.MethodGet, path, "", "", http.StatusUnauthorized, errcode.Unauthenticated},
		{"put, no token", http.MethodPut, path, "", planDrawingBody(t, 100), http.StatusUnauthorized, errcode.Unauthenticated},
		{"thumbnail, no token", http.MethodGet, path + "/thumbnail", "", "", http.StatusUnauthorized, errcode.Unauthenticated},
		{"put, one byte over 2 MiB", http.MethodPut, path, token(t), planDrawingBody(t, plangw.DrawingMaxBodyBytes+1), http.StatusRequestEntityTooLarge, errcode.DrawingTooLarge},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(tc.body))
			if tc.bearer != "" {
				req.Header.Set("Authorization", "Bearer "+tc.bearer)
			}
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			engine.ServeHTTP(rec, req)

			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d: %.300s", rec.Code, tc.wantStatus, rec.Body.String())
			}
			var p problemBody
			if err := json.Unmarshal(rec.Body.Bytes(), &p); err != nil {
				t.Fatalf("decode problem: %v: %s", err, rec.Body.String())
			}
			if p.Code != string(tc.wantCode) {
				t.Errorf("code = %q, want %s", p.Code, tc.wantCode)
			}
		})
	}
}
