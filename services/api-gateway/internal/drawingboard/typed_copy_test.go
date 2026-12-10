package drawingboard

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

const (
	copiesPath = "/api/board/copies"
	copyPath   = "/api/board/copy"
)

// webp is the leading bytes of a WebP image: RIFF, a size, WEBP.
var webp = []byte("RIFF\x00\x00\x00\x00WEBPVP8 ")

// fakePlans is plan-service's drawing half: it records what reached it and
// answers with its item, or the error it is given. afterWrite runs once a
// copy is created or saved: what happens elsewhere in that window.
type fakePlans struct {
	item       plangw.ChecklistResp
	createErr  error
	saveErr    error
	getErr     error
	afterWrite func()
	created    *plangw.NewDrawing
	createdIn  uuid.UUID
	createdID  uuid.UUID
	saved      *plangw.DrawingSave
	savedAt    [2]uuid.UUID
	savedTime  time.Time
}

func (f *fakePlans) wrote() {
	if f.afterWrite != nil {
		f.afterWrite()
	}
}

func (f *fakePlans) CreateDrawing(_ context.Context, planID, _ uuid.UUID, in plangw.NewDrawing) (*plangw.CreatedDrawing, error) {
	if f.createErr != nil {
		return nil, f.createErr
	}
	f.created, f.createdIn = &in, planID
	item := f.item
	item.ID, item.PlanID, item.Description = uuid.New(), planID, in.Title
	f.createdID = item.ID
	f.wrote()
	return &plangw.CreatedDrawing{Item: &item, Version: 1}, nil
}

func (f *fakePlans) SaveDrawing(_ context.Context, planID, itemID, _ uuid.UUID, in plangw.DrawingSave) (*plangw.SavedDrawing, error) {
	f.saved, f.savedAt = &in, [2]uuid.UUID{planID, itemID}
	if f.saveErr != nil {
		return nil, f.saveErr
	}
	f.savedTime = time.Now().UTC().Truncate(time.Millisecond)
	f.wrote()
	return &plangw.SavedDrawing{Version: in.ExpectedVersion + 1, UpdatedAt: f.savedTime}, nil
}

func (f *fakePlans) GetChecklist(_ context.Context, planID, id, _ uuid.UUID) (*plangw.ChecklistResp, error) {
	if f.getErr != nil {
		return nil, f.getErr
	}
	item := f.item
	item.ID, item.PlanID = id, planID
	return &item, nil
}

// fakeAccess is the plan-access seam: err for every plan, else allowed.
type fakeAccess struct {
	err   error
	asked []uuid.UUID
}

func (a *fakeAccess) RequireMember(_ context.Context, planID, _ uuid.UUID) error {
	a.asked = append(a.asked, planID)
	return a.err
}

var errStranger = fmt.Errorf("plan access: %w: plan", commonconstants.ErrNotFound)

// newCopyAPI registers the copy operations and the board's own over repo, as
// the signed-in user `as`.
func newCopyAPI(t *testing.T, repo *memRepo, plans *fakePlans, access *fakeAccess, as uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil
	_, api := humatest.New(t, cfg)
	protect := func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), as)))
	}
	RegisterDrawingBoardOperations(api, NewService(repo), protect, nil)
	RegisterBoardCopyOperations(api, NewCopier(repo, plans, access), protect, nil)
	return api
}

type wireCopy struct {
	Item struct {
		ID          uuid.UUID `json:"id"`
		PlanID      uuid.UUID `json:"planId"`
		Description string    `json:"description"`
		Type        string    `json:"type"`
	} `json:"item"`
	Link Link `json:"link"`
}

func problemCode(t *testing.T, body []byte) string {
	t.Helper()
	return decode[struct{ Code string }](t, body).Code
}

// unlinked asserts resp is R33's 503 DRAWING_COPY_UNLINKED, as problem+json
// with errors present and empty, and answers the copy it names.
func unlinked(t *testing.T, resp *httptest.ResponseRecorder) Link {
	t.Helper()
	if resp.Code != http.StatusServiceUnavailable || problemCode(t, resp.Body.Bytes()) != string(errcode.DrawingCopyUnlinked) {
		t.Fatalf("answer = %d %s, want 503 DRAWING_COPY_UNLINKED", resp.Code, resp.Body.String())
	}
	if ct := resp.Header().Get("Content-Type"); ct != "application/problem+json" {
		t.Fatalf("Content-Type = %q, want application/problem+json", ct)
	}
	p := decode[struct {
		Errors []json.RawMessage `json:"errors"`
		Copy   *struct {
			PlanID uuid.UUID `json:"planId"`
			ItemID uuid.UUID `json:"itemId"`
		} `json:"copy"`
	}](t, resp.Body.Bytes())
	if p.Errors == nil || len(p.Errors) != 0 || p.Copy == nil {
		t.Fatalf("problem = %s, want errors [] and a copy", resp.Body.String())
	}
	return Link{PlanID: p.Copy.PlanID, ItemID: p.Copy.ItemID}
}

func boardAt(version int64, link *Link) Board {
	return Board{Document: []byte(`{"shapes":[{"id":"a"}]}`), Version: version, UpdatedAt: new(time.Time), Link: link}
}

// R27, R28, R29, D19 Q1: a new copy creates a drawing in the chosen plan from
// the stored board's document, titled with the name and carrying the sent
// thumbnail; the board is then linked to it at copyVersion 1 and the copied
// board version, as the board read shows. A second copy, into another plan,
// moves the link; the earlier copy is never written again.
func TestBoardCopy_Create_CopiesTheBoardAndMovesTheLink(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	repo.boards[userID] = boardAt(3, nil)
	plans, access := &fakePlans{item: plangw.ChecklistResp{Type: "drawing"}}, &fakeAccess{}
	api := newCopyAPI(t, repo, plans, access, userID)
	planID := uuid.New()

	resp := api.Post(copiesPath, map[string]any{"planId": planID, "title": "Flow", "boardVersion": 3, "thumbnail": webp})

	if resp.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201: %s", resp.Code, resp.Body.String())
	}
	if plans.createdIn != planID || plans.created.Title != "Flow" ||
		string(plans.created.Document) != `{"shapes":[{"id":"a"}]}` ||
		string(plans.created.Thumbnail) != string(webp) || plans.created.ThumbnailType != "image/webp" {
		t.Fatalf("plan-service got %+v in %s", plans.created, plans.createdIn)
	}
	if !reflect.DeepEqual(access.asked, []uuid.UUID{planID}) {
		t.Fatalf("access asked about %v, want the target plan", access.asked)
	}
	got := decode[wireCopy](t, resp.Body.Bytes())
	want := Link{PlanID: planID, ItemID: got.Item.ID, CopyVersion: 1, BoardVersion: 3}
	if got.Link != want || got.Item.Type != "drawing" || got.Item.Description != "Flow" {
		t.Fatalf("answer = %+v, want the item and link %+v", got, want)
	}
	if board := decode[wireBoard](t, api.Get(path).Body.Bytes()); board.Link == nil ||
		board.Link.ItemID != want.ItemID || board.Link.CopyVersion != 1 || board.Link.BoardVersion != 3 {
		t.Fatalf("board read link = %+v, want %+v", board.Link, want)
	}

	other := uuid.New()
	second := decode[wireCopy](t, api.Post(copiesPath, map[string]any{
		"planId": other, "title": "Flow again", "boardVersion": 3, "thumbnail": webp,
	}).Body.Bytes())
	if second.Link.PlanID != other || second.Link.ItemID == want.ItemID || *repo.boards[userID].Link != second.Link {
		t.Fatalf("second copy link = %+v, board %+v; want the link moved to it", second.Link, repo.boards[userID].Link)
	}
	if plans.saved != nil {
		t.Fatal("a new copy wrote the earlier one")
	}
}

// R27, R34: a stale board version or no board is 409 VERSION_CONFLICT, and a
// plan the caller has no relation to is 404 NOT_FOUND. Nothing is created and
// the link is kept.
func TestBoardCopy_Create_Refusals(t *testing.T) {
	old := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 1, BoardVersion: 1}
	cases := []struct {
		name     string
		board    *Board
		access   error
		want     int
		wantCode errcode.Code
	}{
		{"stale board version", &Board{Version: 4, Link: old}, nil, http.StatusConflict, errcode.VersionConflict},
		{"no board", nil, nil, http.StatusConflict, errcode.VersionConflict},
		{"a stranger's plan", &Board{Version: 3, Link: old}, errStranger, http.StatusNotFound, errcode.NotFound},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, userID := newMemRepo(), uuid.New()
			if tc.board != nil {
				repo.boards[userID] = boardAt(tc.board.Version, tc.board.Link)
			}
			plans := &fakePlans{}
			api := newCopyAPI(t, repo, plans, &fakeAccess{err: tc.access}, userID)

			resp := api.Post(copiesPath, map[string]any{"planId": uuid.New(), "title": "Flow", "boardVersion": 3, "thumbnail": webp})

			if resp.Code != tc.want || problemCode(t, resp.Body.Bytes()) != string(tc.wantCode) {
				t.Fatalf("answer = %d %s, want %d %s", resp.Code, resp.Body.String(), tc.want, tc.wantCode)
			}
			if plans.created != nil || repo.writes != 0 {
				t.Fatal("a refused copy created or wrote")
			}
			if tc.board != nil && repo.boards[userID].Link != old {
				t.Fatal("a refused copy moved the link")
			}
		})
	}
}

// R33, R76 (D21): the copy is written first, then the link. When the link
// write fails, the answer is 503 DRAWING_COPY_UNLINKED naming the created
// copy, the copy stands and the board keeps its previous link.
func TestBoardCopy_Create_LinkWriteFails(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	old := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 1}
	repo.boards[userID] = boardAt(3, old)
	repo.linkErr = errors.New("connection reset")
	plans := &fakePlans{}
	api := newCopyAPI(t, repo, plans, &fakeAccess{}, userID)

	planID := uuid.New()

	resp := api.Post(copiesPath, map[string]any{"planId": planID, "title": "Flow", "boardVersion": 3, "thumbnail": webp})

	if plans.created == nil {
		t.Fatal("the copy was not created")
	}
	if got := unlinked(t, resp); got.PlanID != planID || got.ItemID != plans.createdID {
		t.Fatalf("copy = %+v, want the created item %s in %s", got, plans.createdID, planID)
	}
	if repo.boards[userID].Link != old {
		t.Fatalf("link = %+v, want the old one kept", repo.boards[userID].Link)
	}
}

// R29, R33, R76 (D21): an update saves the copy, then advances the link only
// while it is still the one the update started from. When a new copy moved
// the link in between, or the link write fails, the answer is 503
// DRAWING_COPY_UNLINKED naming the updated copy: it holds the new document,
// and the link is left as it is, the newer one included.
func TestBoardCopy_Update_LinkNotAdvanced(t *testing.T) {
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	newer := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 1, BoardVersion: 5}
	cases := []struct {
		name     string
		linkErr  error
		movedTo  *Link // the link a concurrent new copy wrote after the save
		wantLink *Link
	}{
		{"a new copy moved the link", nil, newer, newer},
		{"the link write fails", errors.New("connection reset"), nil, link},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, userID := newMemRepo(), uuid.New()
			repo.boards[userID] = boardAt(5, link)
			repo.linkErr = tc.linkErr
			plans := &fakePlans{item: plangw.ChecklistResp{Type: "drawing"}}
			if tc.movedTo != nil {
				plans.afterWrite = func() {
					b := repo.boards[userID]
					b.Link = tc.movedTo
					repo.boards[userID] = b
				}
			}
			api := newCopyAPI(t, repo, plans, &fakeAccess{}, userID)

			resp := api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})

			if got := unlinked(t, resp); got.PlanID != link.PlanID || got.ItemID != link.ItemID {
				t.Fatalf("copy = %+v, want the linked copy %+v", got, link)
			}
			if plans.saved == nil || plans.saved.ExpectedVersion != 2 || string(plans.saved.Document) != `{"shapes":[{"id":"a"}]}` {
				t.Fatalf("the copy was not saved with the board: %+v", plans.saved)
			}
			if got := repo.boards[userID].Link; got != tc.wantLink {
				t.Fatalf("link = %+v, want %+v left as it is", got, tc.wantLink)
			}
		})
	}
}

// R33 (D21): a plain 503 SERVICE_UNAVAILABLE from a copy operation means
// nothing was written: plan-service was unreachable before the copy was. The
// problem has no `copy` member, and the board's link is untouched.
func TestBoardCopy_PlanServiceUnreachable_NothingWritten(t *testing.T) {
	down := status.Error(codes.Unavailable, "plan-service: connection refused")
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	cases := []struct {
		name  string
		plans fakePlans
		send  func(api humatest.TestAPI) *httptest.ResponseRecorder
	}{
		{"create", fakePlans{createErr: down}, func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Post(copiesPath, map[string]any{"planId": uuid.New(), "title": "Flow", "boardVersion": 5, "thumbnail": webp})
		}},
		{"update, the save", fakePlans{saveErr: down}, func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})
		}},
		{"update, the copy read before the save", fakePlans{getErr: down}, func(api humatest.TestAPI) *httptest.ResponseRecorder {
			return api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, userID := newMemRepo(), uuid.New()
			repo.boards[userID] = boardAt(5, link)
			plans := tc.plans
			api := newCopyAPI(t, repo, &plans, &fakeAccess{}, userID)

			resp := tc.send(api)

			if resp.Code != http.StatusServiceUnavailable || problemCode(t, resp.Body.Bytes()) != string(errcode.ServiceUnavailable) {
				t.Fatalf("answer = %d %s, want 503 SERVICE_UNAVAILABLE", resp.Code, resp.Body.String())
			}
			if _, ok := decode[map[string]json.RawMessage](t, resp.Body.Bytes())["copy"]; ok {
				t.Fatalf("problem = %s, want no copy member", resp.Body.String())
			}
			if repo.writes != 0 || repo.boards[userID].Link != link {
				t.Fatal("an unreachable plan-service wrote the board or moved its link")
			}
		})
	}
}

// R33: the link write is the second half of the pair, so a request that is
// cancelled once plan-service has written the copy (the client gone, the
// deadline passed) still writes the link. Only a real store failure leaves
// the copy unlinked.
func TestCopier_TheLinkIsWrittenAfterTheRequestIsCancelled(t *testing.T) {
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	cases := map[string]func(c *Copier, ctx context.Context, userID uuid.UUID) (Copy, error){
		"create": func(c *Copier, ctx context.Context, userID uuid.UUID) (Copy, error) {
			return c.CreateCopy(ctx, userID, NewCopy{PlanID: uuid.New(), Title: "Flow", BoardVersion: 5, Thumbnail: webp})
		},
		"update": func(c *Copier, ctx context.Context, userID uuid.UUID) (Copy, error) {
			return c.UpdateCopy(ctx, userID, CopyUpdate{BoardVersion: 5, Thumbnail: webp})
		},
	}
	for name, run := range cases {
		t.Run(name, func(t *testing.T) {
			repo, userID := newMemRepo(), uuid.New()
			repo.boards[userID] = boardAt(5, link)
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			plans := &fakePlans{item: plangw.ChecklistResp{Type: "drawing"}, afterWrite: cancel}

			got, err := run(NewCopier(repo, plans, &fakeAccess{}), ctx, userID)

			if err != nil {
				t.Fatalf("err = %v, want the link written", err)
			}
			if stored := repo.boards[userID].Link; stored == nil || *stored != got.Link || *stored == *link {
				t.Fatalf("stored link = %+v, want the new one %+v", stored, got.Link)
			}
		})
	}
}

// R30, G3: updating replaces the linked copy's document and thumbnail with
// the stored board's, from the link's copyVersion, never sending a title; the
// link's copyVersion and boardVersion advance, and the answer is the copy as
// plan-service now reads it, its own title kept.
func TestBoardCopy_Update_ReplacesTheCopyAndAdvancesTheLink(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	repo.boards[userID] = boardAt(5, link)
	plans := &fakePlans{item: plangw.ChecklistResp{Type: "drawing", Description: "Renamed in the plan"}}
	access := &fakeAccess{}
	api := newCopyAPI(t, repo, plans, access, userID)

	resp := api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", resp.Code, resp.Body.String())
	}
	if plans.savedAt != [2]uuid.UUID{link.PlanID, link.ItemID} || plans.saved.ExpectedVersion != 2 ||
		string(plans.saved.Document) != `{"shapes":[{"id":"a"}]}` || plans.saved.ThumbnailType != "image/webp" {
		t.Fatalf("plan-service got %+v at %v", plans.saved, plans.savedAt)
	}
	if !reflect.DeepEqual(access.asked, []uuid.UUID{link.PlanID}) {
		t.Fatalf("access asked about %v, want the linked plan", access.asked)
	}
	want := Link{PlanID: link.PlanID, ItemID: link.ItemID, CopyVersion: 3, BoardVersion: 5}
	got := decode[wireCopy](t, resp.Body.Bytes())
	if got.Link != want || got.Item.ID != link.ItemID || got.Item.Description != "Renamed in the plan" {
		t.Fatalf("answer = %+v, want the kept title and link %+v", got, want)
	}
	if *repo.boards[userID].Link != want {
		t.Fatalf("stored link = %+v, want %+v", repo.boards[userID].Link, want)
	}
}

// R30: once the copy is saved and the link advanced, the update succeeded,
// so a copy that can no longer be read (archived, or plan-service gone, in
// that window) never turns it into a failure. The answer is 200 with the copy
// as it stood when the save began, at the save's updatedAt, and the new link.
func TestBoardCopy_Update_AnUnreadableCopyAfterTheSaveIsStillASuccess(t *testing.T) {
	repo, userID := newMemRepo(), uuid.New()
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	repo.boards[userID] = boardAt(5, link)
	plans := &fakePlans{item: plangw.ChecklistResp{Type: "drawing", Description: "Flow"}}
	plans.afterWrite = func() { plans.getErr = status.Error(codes.NotFound, "item not found") }
	api := newCopyAPI(t, repo, plans, &fakeAccess{}, userID)

	resp := api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})

	if resp.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200: %s", resp.Code, resp.Body.String())
	}
	want := Link{PlanID: link.PlanID, ItemID: link.ItemID, CopyVersion: 3, BoardVersion: 5}
	got := decode[struct {
		Item struct {
			ID          uuid.UUID `json:"id"`
			Description string    `json:"description"`
			UpdatedAt   time.Time `json:"updatedAt"`
		} `json:"item"`
		Link Link `json:"link"`
	}](t, resp.Body.Bytes())
	if got.Link != want || got.Item.ID != link.ItemID || got.Item.Description != "Flow" ||
		!got.Item.UpdatedAt.Equal(plans.savedTime) {
		t.Fatalf("answer = %+v, want the copy at %v and link %+v", got, plans.savedTime, want)
	}
	if *repo.boards[userID].Link != want {
		t.Fatalf("stored link = %+v, want %+v", repo.boards[userID].Link, want)
	}
}

// R31, R34, G2, G4: no link (or no board) and a copy that is gone, or whose
// plan the caller can no longer reach, are 409 DRAWING_COPY_GONE; a copy
// edited in the plan since is 409 DRAWING_COPY_CHANGED; a stale board version
// is 409 VERSION_CONFLICT. The link is kept and nothing is written here.
func TestBoardCopy_Update_Refusals(t *testing.T) {
	link := &Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 2, BoardVersion: 3}
	cases := []struct {
		name     string
		board    *Board
		access   error
		saveErr  error
		getErr   error
		wantCode errcode.Code
	}{
		{"no board", nil, nil, nil, nil, errcode.DrawingCopyGone},
		{"no link", &Board{Version: 5}, nil, nil, nil, errcode.DrawingCopyGone},
		{"stale board version", &Board{Version: 6, Link: link}, nil, nil, nil, errcode.VersionConflict},
		{"plan deleted or member removed", &Board{Version: 5, Link: link}, errStranger, nil, nil, errcode.DrawingCopyGone},
		{"copy edited in the plan", &Board{Version: 5, Link: link}, nil,
			status.Error(codes.Aborted, "the drawing changed"), nil, errcode.DrawingCopyChanged},
		{"copy deleted or archived", &Board{Version: 5, Link: link}, nil,
			status.Error(codes.NotFound, "drawing not found"), nil, errcode.DrawingCopyGone},
		{"copy gone when read", &Board{Version: 5, Link: link}, nil, nil,
			status.Error(codes.NotFound, "item not found"), errcode.DrawingCopyGone},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, userID := newMemRepo(), uuid.New()
			if tc.board != nil {
				repo.boards[userID] = boardAt(tc.board.Version, tc.board.Link)
			}
			plans := &fakePlans{saveErr: tc.saveErr, getErr: tc.getErr}
			api := newCopyAPI(t, repo, plans, &fakeAccess{err: tc.access}, userID)

			resp := api.Put(copyPath, map[string]any{"boardVersion": 5, "thumbnail": webp})

			if resp.Code != http.StatusConflict || problemCode(t, resp.Body.Bytes()) != string(tc.wantCode) {
				t.Fatalf("answer = %d %s, want 409 %s", resp.Code, resp.Body.String(), tc.wantCode)
			}
			if repo.writes != 0 {
				t.Fatal("a refused update wrote the board")
			}
			if tc.board != nil && repo.boards[userID].Link != tc.board.Link {
				t.Fatal("a refused update moved the link")
			}
			if tc.saveErr == nil && plans.saved != nil {
				t.Fatal("plan-service was asked to save a refused update")
			}
		})
	}
}

// §API surface: the bodies are strict; a bad uuid, a board version under 1, a
// missing thumbnail or an unknown member is 422 before anything is read.
func TestBoardCopy_Shape(t *testing.T) {
	cases := map[string][2]string{
		"create, bad plan id":       {copiesPath, `{"planId":"x","title":"t","boardVersion":1,"thumbnail":"UklGRg=="}`},
		"create, board version 0":   {copiesPath, `{"planId":"` + uuid.NewString() + `","title":"t","boardVersion":0,"thumbnail":"UklGRg=="}`},
		"create, no thumbnail":      {copiesPath, `{"planId":"` + uuid.NewString() + `","title":"t","boardVersion":1}`},
		"update, an unknown member": {copyPath, `{"boardVersion":1,"thumbnail":"UklGRg==","title":"t"}`},
		"update, board version 0":   {copyPath, `{"boardVersion":0,"thumbnail":"UklGRg=="}`},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			plans := &fakePlans{}
			api := newCopyAPI(t, newMemRepo(), plans, &fakeAccess{}, uuid.New())
			method := http.MethodPost
			if tc[0] == copyPath {
				method = http.MethodPut
			}
			resp := api.Do(method, tc[0], strings.NewReader(tc[1]))
			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if plans.created != nil || plans.saved != nil {
				t.Fatal("a malformed body reached plan-service")
			}
		})
	}
}
