package scratchpad

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
)

// memRepo is the repository's compare-and-set in memory. The SQL itself,
// atomicity included, is proven against Postgres in repository_test.go.
type memRepo struct {
	pads   map[uuid.UUID]Scratchpad
	writes int
}

func newMemRepo() *memRepo { return &memRepo{pads: map[uuid.UUID]Scratchpad{}} }

func (m *memRepo) Get(_ context.Context, planID uuid.UUID) (*Scratchpad, bool, error) {
	p, ok := m.pads[planID]
	if !ok {
		return nil, false, nil
	}
	return &p, true, nil
}

func (m *memRepo) Save(_ context.Context, planID uuid.UUID, text string, from int64) (Scratchpad, error) {
	cur, ok := m.pads[planID]
	if cur.Version != from || (!ok && from != 0) {
		return Scratchpad{}, ErrVersionConflict
	}
	if ok && cur.Text == text {
		return cur, nil
	}
	now := time.Now().UTC()
	next := Scratchpad{Text: text, Version: from + 1, UpdatedAt: &now}
	m.pads[planID] = next
	m.writes++
	return next, nil
}

// relations plays plan-service's relation answer behind the gateway's real
// access seam, so these tests run under the policy the operations do.
type relations struct{ rel plangw.Relation }

func (r relations) GetPlanAccess(context.Context, uuid.UUID, uuid.UUID) (plangw.Relation, error) {
	return r.rel, nil
}

func asOwner() PlanAccess { return plangw.NewAccess(relations{plangw.RelationOwner}) }

// newAPI registers the operations over repo, as a signed-in caller whose
// relation to every plan is access's answer. The auth middleware itself is
// proven in config.
func newAPI(t *testing.T, repo Repository, access PlanAccess) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil // as config.RegisterAPI: no $schema member in bodies
	_, api := humatest.New(t, cfg)
	RegisterScratchpadOperations(api, NewService(repo), access, func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), uuid.New())))
	}, nil)
	return api.(humatest.TestAPI)
}

func padPath(planID uuid.UUID) string { return "/api/plans/" + planID.String() + "/scratchpad" }

type problem struct {
	Status int    `json:"status"`
	Code   string `json:"code"`
}

func decode[T any](t *testing.T, rec *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(rec.Body.Bytes(), &v); err != nil {
		t.Fatalf("decode %T: %v (%s)", v, err, rec.Body.String())
	}
	return v
}

// assertProblem checks status, problem+json and the code together.
func assertProblem(t *testing.T, rec *httptest.ResponseRecorder, status int, code errcode.Code) {
	t.Helper()
	if rec.Code != status {
		t.Fatalf("status = %d, want %d: %s", rec.Code, status, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
		t.Errorf("content-type = %q, want application/problem+json", ct)
	}
	if p := decode[problem](t, rec); p.Code != string(code) {
		t.Errorf("code = %q, want %s", p.Code, code)
	}
}

func put(api humatest.TestAPI, planID uuid.UUID, text string, version int64) *httptest.ResponseRecorder {
	return api.Put(padPath(planID), map[string]any{"text": text, "version": version})
}

// R22, R26: a save from a stale version, lower or higher than the stored one,
// or from 0 when a row exists, is 409 VERSION_CONFLICT as problem+json, and
// the stored text is unchanged.
func TestPutScratchpad_StaleVersion_Is409VersionConflict(t *testing.T) {
	for name, stale := range map[string]int64{"lower": 1, "higher": 3, "zero with a row": 0} {
		t.Run(name, func(t *testing.T) {
			repo, planID := newMemRepo(), uuid.New()
			repo.pads[planID] = Scratchpad{Text: "theirs", Version: 2}
			api := newAPI(t, repo, asOwner())

			assertProblem(t, put(api, planID, "mine", stale), http.StatusConflict, errcode.VersionConflict)
			if got := repo.pads[planID]; got.Text != "theirs" || got.Version != 2 {
				t.Fatalf("stored = %+v, want theirs at version 2", got)
			}
		})
	}
}

// R24: the bound is 10,000 code points, not bytes, so 10,000 multi-byte
// characters are stored; one more, or a NUL, is 400 VALIDATION_FAILED as
// problem+json and nothing is written. Empty text is stored.
func TestPutScratchpad_Length(t *testing.T) {
	cases := []struct {
		name   string
		text   string
		wantOK bool
	}{
		{"exactly 10,000 multi-byte", strings.Repeat("é", 9_998) + "🔥🔥", true},
		{"empty", "", true},
		{"10,001", strings.Repeat("a", 10_001), false},
		{"a NUL", "before\x00after", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, planID := newMemRepo(), uuid.New()
			rec := put(newAPI(t, repo, asOwner()), planID, tc.text, 0)

			if !tc.wantOK {
				assertProblem(t, rec, http.StatusBadRequest, errcode.ValidationFailed)
				if repo.writes != 0 {
					t.Fatal("a refused save wrote a row")
				}
				return
			}
			if rec.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200: %s", rec.Code, rec.Body.String())
			}
			if got := repo.pads[planID]; got.Text != tc.text || got.Version != 1 {
				t.Fatalf("stored %d code points at version %d, want the text as sent at 1", len([]rune(got.Text)), got.Version)
			}
		})
	}
}

// R25, ADR-0005: a malformed body is refused at the boundary with 422, before
// the service, so nothing is written. The VALIDATION_FAILED code on huma's own
// errors is config's NewError hook, asserted on the mounted gateway.
func TestPutScratchpad_ShapeFailures_Are422(t *testing.T) {
	for name, body := range map[string]map[string]any{
		"missing text":       {"version": 0},
		"missing version":    {"text": "x"},
		"string version":     {"text": "x", "version": "0"},
		"non-string text":    {"text": 7, "version": 0},
		"negative version":   {"text": "x", "version": -1},
		"an unknown member":  {"text": "x", "version": 0, "planId": uuid.NewString()},
		"a fractional value": {"text": "x", "version": 1.5},
	} {
		t.Run(name, func(t *testing.T) {
			repo := newMemRepo()
			rec := newAPI(t, repo, asOwner()).Put(padPath(uuid.New()), body)

			if rec.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", rec.Code, rec.Body.String())
			}
			if repo.writes != 0 {
				t.Fatal("a malformed save wrote a row")
			}
		})
	}
}

// R21: owner and member are served on both operations and share one row; a
// stranger (or no such plan: plan-service answers the same none) gets 404
// NOT_FOUND, and a missing checker refuses. A refused request never reaches
// the table.
func TestScratchpadOperations_Access(t *testing.T) {
	cases := []struct {
		name       string
		access     PlanAccess
		wantStatus int
		wantCode   errcode.Code
	}{
		{"stranger or no plan", plangw.NewAccess(relations{plangw.RelationNone}), http.StatusNotFound, errcode.NotFound},
		{"no checker", nil, http.StatusForbidden, errcode.Forbidden},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, planID := newMemRepo(), uuid.New()
			repo.pads[planID] = Scratchpad{Text: "private", Version: 1}
			api := newAPI(t, repo, tc.access)

			assertProblem(t, api.Get(padPath(planID)), tc.wantStatus, tc.wantCode)
			assertProblem(t, put(api, planID, "overwrite", 1), tc.wantStatus, tc.wantCode)
			if got := repo.pads[planID]; got.Text != "private" || got.Version != 1 {
				t.Fatalf("stored = %+v after a refused save", got)
			}
		})
	}

	t.Run("owner and member share one row", func(t *testing.T) {
		repo, planID := newMemRepo(), uuid.New()
		owner := newAPI(t, repo, asOwner())
		member := newAPI(t, repo, plangw.NewAccess(relations{plangw.RelationMember}))

		if rec := put(owner, planID, "from the owner", 0); rec.Code != http.StatusOK {
			t.Fatalf("owner PUT = %d: %s", rec.Code, rec.Body.String())
		}
		if got := decode[ScratchpadResp](t, member.Get(padPath(planID))); got.Text != "from the owner" {
			t.Fatalf("member reads %q, want the owner's text", got.Text)
		}
		if rec := put(member, planID, "from the member", 1); rec.Code != http.StatusOK {
			t.Fatalf("member PUT = %d: %s", rec.Code, rec.Body.String())
		}
		if got := decode[ScratchpadResp](t, owner.Get(padPath(planID))); got.Text != "from the member" || got.Version != 2 {
			t.Fatalf("owner reads %+v, want the member's text at version 2", got)
		}
	})
}

// R20, R22, R23: GET with no row answers the empty state and writes nothing;
// PUT from 0 creates version 1; PUT from the current version bumps it; the
// same text at the current version answers 200 with the version unchanged and
// writes nothing; a GET then answers what was saved.
func TestScratchpad_EmptyThenSaveBumpAndNoOp(t *testing.T) {
	repo, planID := newMemRepo(), uuid.New()
	api := newAPI(t, repo, asOwner())

	got := api.Get(padPath(planID))
	if got.Code != http.StatusOK || strings.TrimSpace(got.Body.String()) != `{"text":"","version":0,"updatedAt":null}` {
		t.Fatalf("GET with no row = %d %s, want 200 with the empty state", got.Code, got.Body.String())
	}
	if repo.writes != 0 {
		t.Fatal("GET wrote a row")
	}

	steps := []struct {
		name        string
		text        string
		from, wantV int64
	}{
		{"first save", "  first\n", 0, 1},
		{"from the current version", "second", 1, 2},
		{"same text, current version", "second", 2, 2},
	}
	for _, s := range steps {
		rec := put(api, planID, s.text, s.from)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: status = %d: %s", s.name, rec.Code, rec.Body.String())
		}
		resp := decode[ScratchpadResp](t, rec)
		if resp.Text != s.text || resp.Version != s.wantV || resp.UpdatedAt == nil {
			t.Fatalf("%s: answered %+v, want %q at version %d with updatedAt", s.name, resp, s.text, s.wantV)
		}
	}
	if repo.writes != 2 {
		t.Fatalf("%d writes, want 2: the unchanged save writes nothing", repo.writes)
	}

	again := decode[ScratchpadResp](t, api.Get(padPath(planID)))
	if again.Text != "second" || again.Version != 2 {
		t.Fatalf("GET after saves = %+v, want second at version 2", again)
	}
}
