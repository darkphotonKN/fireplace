package plangw

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	pb "github.com/darkphotonKN/fireplace/common/api/proto/plan"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// drawingStore is plan-service's drawing half over gRPC: it answers from what
// it holds and records the requests that reached it.
type drawingStore struct {
	pb.UnimplementedChecklistServiceServer
	doc       []byte
	version   int64
	updated   time.Time
	thumb     []byte
	thumbType string
	err       error

	get      *pb.GetDrawingRequest
	save     *pb.SaveDrawingRequest
	thumbReq *pb.GetDrawingThumbnailRequest
	create   *pb.CreateDrawingRequest
}

func (s *drawingStore) GetDrawing(_ context.Context, req *pb.GetDrawingRequest) (*pb.GetDrawingResponse, error) {
	s.get = req
	if s.err != nil {
		return nil, s.err
	}
	return &pb.GetDrawingResponse{ItemId: req.GetItemId(), Document: s.doc, Version: s.version, UpdatedAt: timestamppb.New(s.updated)}, nil
}

func (s *drawingStore) SaveDrawing(_ context.Context, req *pb.SaveDrawingRequest) (*pb.SaveDrawingResponse, error) {
	s.save = req
	if s.err != nil {
		return nil, s.err
	}
	s.doc, s.thumb, s.thumbType = req.GetDocument(), req.GetThumbnail(), req.GetThumbnailType()
	s.version++
	return &pb.SaveDrawingResponse{Version: s.version, UpdatedAt: timestamppb.New(s.updated)}, nil
}

func (s *drawingStore) GetDrawingThumbnail(_ context.Context, req *pb.GetDrawingThumbnailRequest) (*pb.GetDrawingThumbnailResponse, error) {
	s.thumbReq = req
	if s.err != nil {
		return nil, s.err
	}
	return &pb.GetDrawingThumbnailResponse{Image: s.thumb, ContentType: s.thumbType, Version: s.version}, nil
}

func (s *drawingStore) CreateDrawing(_ context.Context, req *pb.CreateDrawingRequest) (*pb.CreateDrawingResponse, error) {
	s.create = req
	if s.err != nil {
		return nil, s.err
	}
	return &pb.CreateDrawingResponse{
		Item:    &pb.ChecklistItem{Id: uuid.NewString(), PlanId: req.GetPlanId(), Description: req.GetTitle(), Type: "drawing", Sequence: "9"},
		Version: 1,
	}, nil
}

// reached says whether any drawing request got to plan-service.
func (s *drawingStore) reached() bool {
	return s.get != nil || s.save != nil || s.thumbReq != nil || s.create != nil
}

var drawingUpdated = time.Date(2026, 12, 11, 9, 30, 0, 0, time.UTC)

func newDrawingsAPI(t *testing.T, store *drawingStore, rel Relation, caller uuid.UUID) humatest.TestAPI {
	t.Helper()
	_, api := humatest.New(t, huma.DefaultConfig("test", "1"))
	RegisterDrawingOperations(api, checklistClientOver(t, store), NewAccess(&fakeRelations{rel: rel}),
		func(ctx huma.Context, next func(huma.Context)) {
			next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), caller)))
		}, nil)
	return api.(humatest.TestAPI)
}

func drawingURL(planID, itemID uuid.UUID) string {
	return "/api/plans/" + planID.String() + "/drawings/" + itemID.String()
}

// R47, §API surface: the owner and a member read a drawing's document as
// stored, with its version and edited time; plan-service is asked as the
// caller, for this plan and item.
func TestGetPlanDrawing_OwnerOrMember_AnswersTheDocument(t *testing.T) {
	for _, rel := range []Relation{RelationOwner, RelationMember} {
		t.Run(string(rel), func(t *testing.T) {
			store := &drawingStore{doc: []byte(`{"shapes":[{"id":"a"}]}`), version: 4, updated: drawingUpdated}
			planID, itemID, caller := uuid.New(), uuid.New(), uuid.New()
			api := newDrawingsAPI(t, store, rel, caller)

			resp := api.Get(drawingURL(planID, itemID))

			if resp.Code != http.StatusOK {
				t.Fatalf("status = %d, want 200: %s", resp.Code, resp.Body.String())
			}
			if store.get.GetPlanId() != planID.String() || store.get.GetItemId() != itemID.String() || store.get.GetUserId() != caller.String() {
				t.Fatalf("plan-service got %v", store.get)
			}
			var got struct {
				ItemID    string          `json:"itemId"`
				Document  json.RawMessage `json:"document"`
				Version   int64           `json:"version"`
				UpdatedAt time.Time       `json:"updatedAt"`
			}
			if err := json.Unmarshal(resp.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if got.ItemID != itemID.String() || string(got.Document) != `{"shapes":[{"id":"a"}]}` ||
				got.Version != 4 || !got.UpdatedAt.Equal(drawingUpdated) {
				t.Fatalf("drawing = %s", resp.Body.String())
			}
		})
	}
}

var pngThumb = []byte("\x89PNG\r\n\x1a\n" + "png-body")

// drawingCall is one drawing route, sent under a plan and item URL.
type drawingCall struct {
	name string
	do   func(api humatest.TestAPI, url string) *httptest.ResponseRecorder
}

func drawingCalls() []drawingCall {
	return []drawingCall{
		{"get", func(api humatest.TestAPI, url string) *httptest.ResponseRecorder { return api.Get(url) }},
		{"put", func(api humatest.TestAPI, url string) *httptest.ResponseRecorder {
			return api.Put(url, map[string]any{"document": map[string]any{}, "version": 1, "thumbnail": pngThumb})
		}},
		{"thumbnail", func(api humatest.TestAPI, url string) *httptest.ResponseRecorder { return api.Get(url + "/thumbnail") }},
	}
}

// R47, §API surface: on every drawing route a stranger (or a missing plan) is
// 404 before plan-service is asked; an item plan-service doesn't serve as a
// drawing of this plan (missing, archived, another type, another plan's) is
// its NotFound, 404; a malformed id is 422.
func TestPlanDrawings_Refusals(t *testing.T) {
	cases := []struct {
		name     string
		rel      Relation
		err      error
		url      func(plan, item uuid.UUID) string
		want     int
		wantCode errcode.Code
		reaches  bool
	}{
		{"stranger", RelationNone, nil, drawingURL, http.StatusNotFound, errcode.NotFound, false},
		{"not a drawing of this plan", RelationMember, status.Error(codes.NotFound, "no drawing"), drawingURL, http.StatusNotFound, errcode.NotFound, true},
		{"bad item uuid", RelationOwner, nil, func(plan, _ uuid.UUID) string { return "/api/plans/" + plan.String() + "/drawings/nope" },
			http.StatusUnprocessableEntity, "", false},
		{"bad plan uuid", RelationOwner, nil, func(_, item uuid.UUID) string { return "/api/plans/nope/drawings/" + item.String() },
			http.StatusUnprocessableEntity, "", false},
	}
	for _, tc := range cases {
		for _, call := range drawingCalls() {
			t.Run(tc.name+"/"+call.name, func(t *testing.T) {
				store := &drawingStore{err: tc.err}
				api := newDrawingsAPI(t, store, tc.rel, uuid.New())

				resp := call.do(api, tc.url(uuid.New(), uuid.New()))

				if resp.Code != tc.want {
					t.Fatalf("status = %d, want %d: %s", resp.Code, tc.want, resp.Body.String())
				}
				if store.reached() != tc.reaches {
					t.Fatalf("reached plan-service = %v, want %v", store.reached(), tc.reaches)
				}
				if tc.wantCode != "" {
					var p struct{ Code errcode.Code }
					_ = json.Unmarshal(resp.Body.Bytes(), &p)
					if p.Code != tc.wantCode {
						t.Fatalf("code = %q, want %s", p.Code, tc.wantCode)
					}
				}
			})
		}
	}
}

var webpThumb = []byte("RIFF\x10\x00\x00\x00WEBPVP8 webp-body")

// R12, R40, R42, §API surface: a save sends the document as sent, the version
// it started from, and the thumbnail with the type its leading bytes name; it
// answers the new version and edited time without the document. A thumbnail
// that is neither WebP nor PNG goes with no type, and plan-service's refusal
// is 400 VALIDATION_FAILED.
func TestPutPlanDrawing_SavesAndAnswersTheVersion(t *testing.T) {
	cases := []struct {
		name     string
		thumb    []byte
		wantType string
		err      error
		want     int
		wantCode errcode.Code
	}{
		{"png", pngThumb, "image/png", nil, http.StatusOK, ""},
		{"webp", webpThumb, "image/webp", nil, http.StatusOK, ""},
		{"neither", []byte("GIF89a"), "", status.Error(codes.InvalidArgument, "bad thumbnail"), http.StatusBadRequest, errcode.ValidationFailed},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &drawingStore{version: 3, updated: drawingUpdated, err: tc.err}
			planID, itemID, caller := uuid.New(), uuid.New(), uuid.New()
			api := newDrawingsAPI(t, store, RelationMember, caller)

			resp := api.Put(drawingURL(planID, itemID), map[string]any{
				"document": map[string]any{"shapes": []any{}}, "version": 3, "thumbnail": tc.thumb,
			})

			if resp.Code != tc.want {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tc.want, resp.Body.String())
			}
			got := store.save
			if got.GetPlanId() != planID.String() || got.GetItemId() != itemID.String() || got.GetUserId() != caller.String() ||
				string(got.GetDocument()) != `{"shapes":[]}` || got.GetExpectedVersion() != 3 ||
				string(got.GetThumbnail()) != string(tc.thumb) || got.GetThumbnailType() != tc.wantType {
				t.Fatalf("plan-service got %v", got)
			}
			if tc.wantCode != "" {
				var p struct{ Code errcode.Code }
				_ = json.Unmarshal(resp.Body.Bytes(), &p)
				if p.Code != tc.wantCode {
					t.Fatalf("code = %q, want %s", p.Code, tc.wantCode)
				}
				return
			}
			var raw map[string]any
			if err := json.Unmarshal(resp.Body.Bytes(), &raw); err != nil {
				t.Fatal(err)
			}
			_, echoed := raw["document"]
			if raw["version"] != float64(4) || raw["updatedAt"] != drawingUpdated.Format(time.RFC3339) || echoed {
				t.Fatalf("saved = %s, want version 4, updatedAt and no document", resp.Body.String())
			}
		})
	}
}

// R9, R12, §API surface: a stale version is plan-service's Aborted, 409
// VERSION_CONFLICT; a document that isn't an object, a version below 1 or an
// unknown member is a shape failure, 422, that never reaches plan-service.
func TestPutPlanDrawing_ConflictAndShape(t *testing.T) {
	conflict := status.Error(codes.Aborted, "drawing is not at version 2")
	cases := []struct {
		name     string
		body     map[string]any
		err      error
		want     int
		wantCode errcode.Code
	}{
		{"stale version", map[string]any{"document": map[string]any{}, "version": 2, "thumbnail": pngThumb}, conflict, http.StatusConflict, errcode.VersionConflict},
		{"document is an array", map[string]any{"document": []any{}, "version": 2, "thumbnail": pngThumb}, nil, http.StatusUnprocessableEntity, ""},
		{"document is null", map[string]any{"document": nil, "version": 2, "thumbnail": pngThumb}, nil, http.StatusUnprocessableEntity, ""},
		{"version 0", map[string]any{"document": map[string]any{}, "version": 0, "thumbnail": pngThumb}, nil, http.StatusUnprocessableEntity, ""},
		{"no thumbnail", map[string]any{"document": map[string]any{}, "version": 2}, nil, http.StatusUnprocessableEntity, ""},
		{"unknown member", map[string]any{"document": map[string]any{}, "version": 2, "thumbnail": pngThumb, "title": "x"}, nil, http.StatusUnprocessableEntity, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &drawingStore{err: tc.err}
			api := newDrawingsAPI(t, store, RelationOwner, uuid.New())

			resp := api.Put(drawingURL(uuid.New(), uuid.New()), tc.body)

			if resp.Code != tc.want {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tc.want, resp.Body.String())
			}
			if store.reached() != (tc.err != nil) {
				t.Fatalf("reached plan-service = %v", store.reached())
			}
			if tc.wantCode != "" {
				var p struct{ Code errcode.Code }
				_ = json.Unmarshal(resp.Body.Bytes(), &p)
				if p.Code != tc.wantCode {
					t.Fatalf("code = %q, want %s", p.Code, tc.wantCode)
				}
			}
		})
	}
}

// R48, G20: the thumbnail is the image itself with its type, ETag the quoted
// version and Cache-Control private, no-cache; an If-None-Match naming the
// current version (weak, in a list, or *) is 304 with no body; an older one
// gets the image.
func TestGetPlanDrawingThumbnail_ImageETagAnd304(t *testing.T) {
	cases := []struct {
		name        string
		ifNoneMatch string
		want        int
	}{
		{"no validator", "", http.StatusOK},
		{"older version", `"6"`, http.StatusOK},
		{"current version", `"7"`, http.StatusNotModified},
		{"weak, in a list", `"5", W/"7"`, http.StatusNotModified},
		{"any", `*`, http.StatusNotModified},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &drawingStore{thumb: webpThumb, thumbType: "image/webp", version: 7}
			api := newDrawingsAPI(t, store, RelationMember, uuid.New())
			args := []any{}
			if tc.ifNoneMatch != "" {
				args = append(args, "If-None-Match: "+tc.ifNoneMatch)
			}

			resp := api.Get(drawingURL(uuid.New(), uuid.New())+"/thumbnail", args...)

			if resp.Code != tc.want {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tc.want, resp.Body.String())
			}
			if resp.Header().Get("ETag") != `"7"` || resp.Header().Get("Cache-Control") != "private, no-cache" {
				t.Fatalf("headers = %v", resp.Header())
			}
			if tc.want == http.StatusNotModified {
				if resp.Body.Len() != 0 {
					t.Fatalf("304 carried a body of %d bytes", resp.Body.Len())
				}
				return
			}
			if resp.Header().Get("Content-Type") != "image/webp" || resp.Body.String() != string(webpThumb) {
				t.Fatalf("image = %q %q", resp.Header().Get("Content-Type"), resp.Body.String())
			}
		})
	}
}

// R48, RFC 9110 §15.4.5: the contract's 304 declares the ETag and
// Cache-Control the handler sends with it, as the 200 does.
func TestGetPlanDrawingThumbnail_ContractDeclares304Headers(t *testing.T) {
	api := newDrawingsAPI(t, &drawingStore{}, RelationMember, uuid.New())
	op := api.OpenAPI().Paths["/api/plans/{id}/drawings/{itemId}/thumbnail"].Get

	for _, code := range []string{"200", "304"} {
		for _, name := range []string{"ETag", "Cache-Control"} {
			if h := op.Responses[code].Headers[name]; h == nil || h.Schema == nil || h.Schema.Type != huma.TypeString {
				t.Errorf("%s declares no %s header", code, name)
			}
		}
	}
}

// fullThumb is a PNG thumbnail at plan-service's 100 KiB cap (R42).
func fullThumb() []byte {
	return append(append([]byte{}, pngSignature...), bytes.Repeat([]byte{'p'}, 100<<10-len(pngSignature))...)
}

// putBodyOf is a save body of exactly n bytes carrying a full thumbnail: an
// object document whose one string member is padded to fill the rest.
func putBodyOf(t *testing.T, n int) string {
	t.Helper()
	head := `{"version":1,"thumbnail":"` + base64.StdEncoding.EncodeToString(fullThumb()) + `","document":{"pad":"`
	const tail = `"}}`
	body := head + strings.Repeat("x", n-len(head)-len(tail)) + tail
	if len(body) != n {
		t.Fatalf("built a %d byte body, want %d", len(body), n)
	}
	return body
}

// R10, R11: with gRPC's default message sizes on both sides, the largest
// drawing passes gateway -> plan-service and back. A save body of exactly
// 2 MiB, a 100 KiB thumbnail inside it, is saved whole; one byte more is 413
// before plan-service is asked. A 2 MiB document plus a 100 KiB thumbnail
// crosses the client both ways, and a 2 MiB document is read back.
func TestPlanDrawings_RealSizePayload(t *testing.T) {
	store := &drawingStore{version: 1, updated: drawingUpdated}
	planID, itemID, caller := uuid.New(), uuid.New(), uuid.New()
	api := newDrawingsAPI(t, store, RelationOwner, caller)

	resp := api.Put(drawingURL(planID, itemID), "Content-Type: application/json", strings.NewReader(putBodyOf(t, DrawingMaxBodyBytes)))
	if resp.Code != http.StatusOK {
		t.Fatalf("2 MiB body: status = %d, want 200: %.300s", resp.Code, resp.Body.String())
	}
	if len(store.save.GetThumbnail()) != 100<<10 || !json.Valid(store.save.GetDocument()) {
		t.Fatalf("plan-service got a %d byte thumbnail and a %d byte document", len(store.save.GetThumbnail()), len(store.save.GetDocument()))
	}

	store.save = nil
	resp = api.Put(drawingURL(planID, itemID), "Content-Type: application/json", strings.NewReader(putBodyOf(t, DrawingMaxBodyBytes+1)))
	if resp.Code != http.StatusRequestEntityTooLarge || store.save != nil {
		t.Fatalf("one byte over: status = %d, reached plan-service = %v", resp.Code, store.save != nil)
	}

	doc := []byte(`{"pad":"` + strings.Repeat("x", 2<<20-len(`{"pad":""}`)) + `"}`)
	c := checklistClientOver(t, store)
	if _, err := c.SaveDrawing(context.Background(), planID, itemID, caller, DrawingSave{
		Document: doc, Thumbnail: fullThumb(), ThumbnailType: "image/png", ExpectedVersion: store.version,
	}); err != nil {
		t.Fatalf("save 2 MiB + 100 KiB over gRPC: %v", err)
	}
	if len(store.save.GetDocument()) != 2<<20 {
		t.Fatalf("plan-service got a %d byte document", len(store.save.GetDocument()))
	}

	resp = api.Get(drawingURL(planID, itemID))
	if resp.Code != http.StatusOK {
		t.Fatalf("read back: status = %d: %.300s", resp.Code, resp.Body.String())
	}
	var got struct{ Document json.RawMessage }
	if err := json.Unmarshal(resp.Body.Bytes(), &got); err != nil || len(got.Document) != 2<<20 {
		t.Fatalf("read back a %d byte document: %v", len(got.Document), err)
	}
}

// R27, R38: the client creates a drawing as the caller and maps the new item,
// type "drawing", and its version 1 (the board's copy calls it).
func TestClientCreateDrawing_SendsTheCallerAndMapsTheItem(t *testing.T) {
	store := &drawingStore{}
	planID, caller := uuid.New(), uuid.New()

	got, err := checklistClientOver(t, store).CreateDrawing(context.Background(), planID, caller, NewDrawing{
		Title: "Flow", Document: []byte(`{}`), Thumbnail: pngThumb, ThumbnailType: "image/png",
	})

	if err != nil {
		t.Fatal(err)
	}
	req := store.create
	if req.GetPlanId() != planID.String() || req.GetUserId() != caller.String() || req.GetTitle() != "Flow" ||
		string(req.GetDocument()) != `{}` || string(req.GetThumbnail()) != string(pngThumb) || req.GetThumbnailType() != "image/png" {
		t.Fatalf("plan-service got %v", req)
	}
	if got.Version != 1 || got.Item.Type != "drawing" || got.Item.PlanID != planID || got.Item.Description != "Flow" {
		t.Fatalf("created = %+v %+v", got, got.Item)
	}
}

func drawingsURL(planID uuid.UUID) string { return "/api/plans/" + planID.String() + "/drawings" }

// R224, R38, §API surface: the owner and a member create a drawing in the
// plan as the caller, with the title, the document as sent and the thumbnail
// with the type its leading bytes name; the answer is 201 with the new
// drawing item and version 1.
func TestCreatePlanDrawing_OwnerOrMember_Creates(t *testing.T) {
	for _, rel := range []Relation{RelationOwner, RelationMember} {
		t.Run(string(rel), func(t *testing.T) {
			store := &drawingStore{}
			planID, caller := uuid.New(), uuid.New()
			api := newDrawingsAPI(t, store, rel, caller)

			resp := api.Post(drawingsURL(planID), map[string]any{
				"title": "Drawing for Ship it", "document": map[string]any{"version": 3, "shapes": []any{}}, "thumbnail": webpThumb,
			})

			if resp.Code != http.StatusCreated {
				t.Fatalf("status = %d, want 201: %s", resp.Code, resp.Body.String())
			}
			req := store.create
			if req.GetPlanId() != planID.String() || req.GetUserId() != caller.String() || req.GetTitle() != "Drawing for Ship it" ||
				string(req.GetDocument()) != `{"shapes":[],"version":3}` ||
				string(req.GetThumbnail()) != string(webpThumb) || req.GetThumbnailType() != "image/webp" {
				t.Fatalf("plan-service got %v", req)
			}
			var got struct {
				Item struct {
					PlanID      string `json:"planId"`
					Type        string `json:"type"`
					Description string `json:"description"`
				} `json:"item"`
				Version int64 `json:"version"`
			}
			if err := json.Unmarshal(resp.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if got.Version != 1 || got.Item.Type != "drawing" || got.Item.PlanID != planID.String() || got.Item.Description != "Drawing for Ship it" {
				t.Fatalf("created = %s", resp.Body.String())
			}
		})
	}
}

// R224, R47, §API surface: a stranger (or a missing plan) is 404 before
// plan-service is asked; plan-service's InvalidArgument (title, thumbnail) is
// 400 VALIDATION_FAILED, its NotFound 404 and unreachable 503; a document that
// isn't an object, a missing field, an unknown member or a bad uuid is a shape
// failure, 422, that never reaches plan-service (its VALIDATION_FAILED code is
// set by the gateway's error factory, not installed here).
func TestCreatePlanDrawing_Refusals(t *testing.T) {
	valid := func() map[string]any {
		return map[string]any{"title": "Flow", "document": map[string]any{}, "thumbnail": pngThumb}
	}
	with := func(k string, v any) map[string]any { b := valid(); b[k] = v; return b }
	without := func(k string) map[string]any { b := valid(); delete(b, k); return b }
	cases := []struct {
		name     string
		rel      Relation
		err      error
		plan     string
		body     map[string]any
		want     int
		wantCode errcode.Code
		reaches  bool
	}{
		{"stranger", RelationNone, nil, "", valid(), http.StatusNotFound, errcode.NotFound, false},
		{"bad title or thumbnail", RelationMember, status.Error(codes.InvalidArgument, "title is empty"), "", with("title", "  "),
			http.StatusBadRequest, errcode.ValidationFailed, true},
		{"plan gone meanwhile", RelationMember, status.Error(codes.NotFound, "no plan"), "", valid(), http.StatusNotFound, errcode.NotFound, true},
		{"plan-service down", RelationOwner, status.Error(codes.Unavailable, "down"), "", valid(),
			http.StatusServiceUnavailable, errcode.ServiceUnavailable, true},
		{"document is an array", RelationOwner, nil, "", with("document", []any{}), http.StatusUnprocessableEntity, "", false},
		{"no document", RelationOwner, nil, "", without("document"), http.StatusUnprocessableEntity, "", false},
		{"no title", RelationOwner, nil, "", without("title"), http.StatusUnprocessableEntity, "", false},
		{"no thumbnail", RelationOwner, nil, "", without("thumbnail"), http.StatusUnprocessableEntity, "", false},
		{"unknown member", RelationOwner, nil, "", with("version", 1), http.StatusUnprocessableEntity, "", false},
		{"bad plan uuid", RelationOwner, nil, "nope", valid(), http.StatusUnprocessableEntity, "", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &drawingStore{err: tc.err}
			api := newDrawingsAPI(t, store, tc.rel, uuid.New())
			url := drawingsURL(uuid.New())
			if tc.plan != "" {
				url = "/api/plans/" + tc.plan + "/drawings"
			}

			resp := api.Post(url, tc.body)

			if resp.Code != tc.want {
				t.Fatalf("status = %d, want %d: %s", resp.Code, tc.want, resp.Body.String())
			}
			if store.reached() != tc.reaches {
				t.Fatalf("reached plan-service = %v, want %v", store.reached(), tc.reaches)
			}
			if tc.wantCode != "" {
				var p struct{ Code errcode.Code }
				_ = json.Unmarshal(resp.Body.Bytes(), &p)
				if p.Code != tc.wantCode {
					t.Fatalf("code = %q, want %s", p.Code, tc.wantCode)
				}
			}
		})
	}
}

// R10, R224: the create body has putPlanDrawing's 2 MiB cap, thumbnail
// included: exactly 2 MiB is created, one byte more is 413 before
// plan-service is asked (LimitBody names it DRAWING_TOO_LARGE through the
// gateway's error factory, which apierr's tests pin).
func TestCreatePlanDrawing_BodyCap(t *testing.T) {
	bodyOf := func(n int) string {
		head := `{"title":"Flow","thumbnail":"` + base64.StdEncoding.EncodeToString(fullThumb()) + `","document":{"pad":"`
		const tail = `"}}`
		return head + strings.Repeat("x", n-len(head)-len(tail)) + tail
	}
	for _, tc := range []struct {
		name string
		size int
		want int
	}{
		{"at the cap", DrawingMaxBodyBytes, http.StatusCreated},
		{"one byte over", DrawingMaxBodyBytes + 1, http.StatusRequestEntityTooLarge},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &drawingStore{}
			api := newDrawingsAPI(t, store, RelationOwner, uuid.New())

			resp := api.Post(drawingsURL(uuid.New()), "Content-Type: application/json", strings.NewReader(bodyOf(tc.size)))

			if resp.Code != tc.want {
				t.Fatalf("status = %d, want %d: %.300s", resp.Code, tc.want, resp.Body.String())
			}
			if store.reached() != (tc.want == http.StatusCreated) {
				t.Fatalf("reached plan-service = %v", store.reached())
			}
		})
	}
}
