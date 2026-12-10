package drawingboard

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

const path = "/api/board"

// memRepo is the repository's compare-and-set in memory. The SQL itself is
// proven in repository_test.go.
type memRepo struct {
	boards  map[uuid.UUID]Board
	writes  int
	linkErr error // a failing link write (R33), else the write happens
}

func newMemRepo() *memRepo { return &memRepo{boards: map[uuid.UUID]Board{}} }

func (m *memRepo) Get(_ context.Context, userID uuid.UUID) (*Board, bool, error) {
	b, ok := m.boards[userID]
	if !ok {
		return nil, false, nil
	}
	return &b, true, nil
}

func (m *memRepo) Save(_ context.Context, userID uuid.UUID, document []byte, from int64) (Board, error) {
	b, ok := m.boards[userID]
	if b.Version != from || (from == 0 && ok) {
		return Board{}, ErrVersionConflict
	}
	if ok && bytes.Equal(b.Document, document) {
		return b, nil
	}
	now := time.Now()
	b.Document, b.Version, b.UpdatedAt = document, b.Version+1, &now
	m.boards[userID] = b
	m.writes++
	return b, nil
}

func (m *memRepo) Delete(_ context.Context, userID uuid.UUID) error {
	delete(m.boards, userID)
	m.writes++
	return nil
}

func (m *memRepo) GetLink(_ context.Context, userID uuid.UUID) (*Link, error) {
	return m.boards[userID].Link, nil
}

func (m *memRepo) WriteLink(ctx context.Context, userID uuid.UUID, link Link, replacing *Link) error {
	if m.linkErr != nil {
		return m.linkErr
	}
	if err := ctx.Err(); err != nil { // as the database driver: a done ctx writes nothing
		return err
	}
	b, ok := m.boards[userID]
	if !ok || (replacing != nil && (b.Link == nil || *b.Link != *replacing)) {
		return ErrLinkNotWritten
	}
	b.Link = &link
	m.boards[userID] = b
	m.writes++
	return nil
}

// newBoardAPI registers the operations over repo as the signed-in user `as`.
// The auth middleware and the 413 code are proven in config, where the
// gateway's huma error hooks are installed.
func newBoardAPI(t *testing.T, repo *memRepo, as uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil // as config.RegisterAPI: no $schema member in bodies
	_, api := humatest.New(t, cfg)
	RegisterDrawingBoardOperations(api, NewService(repo), func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), as)))
	}, nil)
	return api
}

type wireBoard struct {
	Document  any        `json:"document"`
	Version   int64      `json:"version"`
	UpdatedAt *time.Time `json:"updatedAt"`
	Link      *struct {
		PlanID       uuid.UUID `json:"planId"`
		ItemID       uuid.UUID `json:"itemId"`
		CopyVersion  int64     `json:"copyVersion"`
		BoardVersion int64     `json:"boardVersion"`
	} `json:"link"`
}

func decode[T any](t *testing.T, body []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(body, &v); err != nil {
		t.Fatalf("decode %T: %v (%s)", v, err, body)
	}
	return v
}

// R15: with no board stored, GET answers every member null or zero, present,
// and writes nothing.
func TestDrawingBoard_GetEmpty(t *testing.T) {
	repo := newMemRepo()
	resp := newBoardAPI(t, repo, uuid.New()).Get(path)

	if resp.Code != http.StatusOK {
		t.Fatalf("GET status = %d, want 200: %s", resp.Code, resp.Body.String())
	}
	if got := decode[map[string]any](t, resp.Body.Bytes()); !reflect.DeepEqual(got,
		map[string]any{"document": nil, "version": float64(0), "updatedAt": nil, "link": nil}) {
		t.Fatalf("GET = %s, want the empty board", resp.Body.String())
	}
	if repo.writes != 0 {
		t.Fatal("GET wrote")
	}
}

// R9, R12, R13, R16: a save answers the stored board; the document read back
// is the same JSON value as sent; the same document at the current version is
// unchanged; a stale version is 409 VERSION_CONFLICT.
func TestDrawingBoard_PutThenGet(t *testing.T) {
	repo := newMemRepo()
	api := newBoardAPI(t, repo, uuid.New())
	doc := map[string]any{
		"version": float64(1),
		"shapes":  []any{map[string]any{"id": "a", "kind": "rect", "x": 1.5, "label": "ünï ☃"}},
		"nested":  map[string]any{"empty": map[string]any{}, "list": []any{}, "nil": nil, "flag": true},
	}

	put := api.Put(path, map[string]any{"document": doc, "version": 0})
	if put.Code != http.StatusOK {
		t.Fatalf("PUT status = %d, want 200: %s", put.Code, put.Body.String())
	}
	saved := decode[wireBoard](t, put.Body.Bytes())
	if saved.Version != 1 || saved.UpdatedAt == nil || saved.Link != nil || !reflect.DeepEqual(saved.Document, doc) {
		t.Fatalf("PUT = %s, want the document at version 1, unlinked", put.Body.String())
	}
	got := decode[wireBoard](t, api.Get(path).Body.Bytes())
	if !reflect.DeepEqual(got.Document, doc) || got.Version != 1 {
		t.Fatalf("GET after PUT = %+v, want the same document at version 1", got)
	}

	if again := decode[wireBoard](t, api.Put(path, map[string]any{"document": doc, "version": 1}).Body.Bytes()); again.Version != 1 {
		t.Fatalf("unchanged PUT answered version %d, want 1", again.Version)
	}
	if next := decode[wireBoard](t, api.Put(path, map[string]any{"document": map[string]any{}, "version": 1}).Body.Bytes()); next.Version != 2 {
		t.Fatalf("PUT from the current version answered version %d, want 2", next.Version)
	}

	stale := api.Put(path, map[string]any{"document": map[string]any{}, "version": 1})
	if stale.Code != http.StatusConflict {
		t.Fatalf("stale PUT status = %d, want 409: %s", stale.Code, stale.Body.String())
	}
	if p := decode[struct{ Code string }](t, stale.Body.Bytes()); p.Code != string(errcode.VersionConflict) {
		t.Fatalf("stale PUT code = %q, want %s", p.Code, errcode.VersionConflict)
	}
}

// §API surface: a stored link is answered whole.
func TestDrawingBoard_GetAnswersTheLink(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	link := Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 4, BoardVersion: 2}
	repo.boards[userID] = Board{Document: []byte(`{}`), Version: 2, UpdatedAt: new(time.Time), Link: &link}

	got := decode[wireBoard](t, newBoardAPI(t, repo, userID).Get(path).Body.Bytes())
	if got.Link == nil || got.Link.PlanID != link.PlanID || got.Link.ItemID != link.ItemID ||
		got.Link.CopyVersion != 4 || got.Link.BoardVersion != 2 {
		t.Fatalf("link = %+v, want %+v", got.Link, link)
	}
}

// R9, §API surface: a document that isn't an object, a missing or negative
// version, or an unknown member is a shape failure, 422, and nothing is
// written. (The code, VALIDATION_FAILED, comes from the gateway's huma error
// hook, proven in config.)
func TestDrawingBoard_PutShape(t *testing.T) {
	cases := map[string]string{
		"document an array": `{"document":[],"version":0}`,
		"document a string": `{"document":"x","version":0}`,
		"document null":     `{"document":null,"version":0}`,
		"document missing":  `{"version":0}`,
		"version missing":   `{"document":{}}`,
		"version negative":  `{"document":{},"version":-1}`,
		"an unknown member": `{"document":{},"version":0,"userId":"x"}`,
	}
	for name, body := range cases {
		t.Run(name, func(t *testing.T) {
			repo := newMemRepo()
			resp := newBoardAPI(t, repo, uuid.New()).Put(path, strings.NewReader(body))
			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if repo.writes != 0 {
				t.Fatal("a refused PUT wrote")
			}
		})
	}
}

// R17: DELETE answers 204 whether a board was stored or not, and the next GET
// is the empty board.
func TestDrawingBoard_Delete(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	api := newBoardAPI(t, repo, userID)
	api.Put(path, map[string]any{"document": map[string]any{}, "version": 0})

	for _, when := range []string{"with a board", "without one"} {
		if resp := api.Delete(path); resp.Code != http.StatusNoContent {
			t.Fatalf("DELETE %s = %d, want 204: %s", when, resp.Code, resp.Body.String())
		}
	}
	if got := decode[wireBoard](t, api.Get(path).Body.Bytes()); got.Version != 0 || got.Document != nil {
		t.Fatalf("GET after DELETE = %+v, want the empty board", got)
	}
}

// R75, D19: the link-only read answers {link: null} with no board or no link,
// and the board read's link once linked. Its body has no document, version or
// updatedAt member, and nothing is written.
func TestDrawingBoard_GetLink(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	api := newBoardAPI(t, repo, userID)
	linkPath := path + "/link"

	answer := func(when string) map[string]any {
		t.Helper()
		resp := api.Get(linkPath)
		if resp.Code != http.StatusOK {
			t.Fatalf("GET link %s = %d, want 200: %s", when, resp.Code, resp.Body.String())
		}
		return decode[map[string]any](t, resp.Body.Bytes())
	}

	if got := answer("with no board"); !reflect.DeepEqual(got, map[string]any{"link": nil}) {
		t.Fatalf("GET link with no board = %v, want {link: null}", got)
	}
	repo.boards[userID] = Board{Document: []byte(`{}`), Version: 2, UpdatedAt: new(time.Time)}
	if got := answer("unlinked"); !reflect.DeepEqual(got, map[string]any{"link": nil}) {
		t.Fatalf("GET link unlinked = %v, want {link: null}", got)
	}

	link := Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 3, BoardVersion: 2}
	repo.boards[userID] = Board{Document: []byte(`{}`), Version: 2, UpdatedAt: new(time.Time), Link: &link}
	got := answer("linked")
	if len(got) != 1 {
		t.Fatalf("GET link = %v, want only the link member", got)
	}
	board := decode[map[string]any](t, api.Get(path).Body.Bytes())
	if !reflect.DeepEqual(got["link"], board["link"]) {
		t.Fatalf("link = %v, want the board read's %v", got["link"], board["link"])
	}
	if repo.writes != 0 {
		t.Fatal("GET link wrote")
	}
}
