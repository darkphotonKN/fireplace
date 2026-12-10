package planlayout

import (
	"encoding/json"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/humatest"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

const path = "/api/preferences/plan-layout"

// newPlanLayoutAPI registers the operations over an in-memory repository, as
// the signed-in user `as`. The auth middleware itself is proven in config.
func newPlanLayoutAPI(t *testing.T, repo *memRepo, as uuid.UUID) humatest.TestAPI {
	t.Helper()
	cfg := huma.DefaultConfig("test", "1")
	cfg.CreateHooks = nil // as config.RegisterAPI: no $schema member in bodies
	_, api := humatest.New(t, cfg)
	RegisterPlanLayoutOperations(api, NewService(repo), func(ctx huma.Context, next func(huma.Context)) {
		next(huma.WithContext(ctx, auth.WithUserID(ctx.Context(), as)))
	}, nil)
	return api.(humatest.TestAPI)
}

type problem struct {
	Status int    `json:"status"`
	Code   string `json:"code"`
	Detail string `json:"detail"`
}

func decode[T any](t *testing.T, body []byte) T {
	t.Helper()
	var v T
	if err := json.Unmarshal(body, &v); err != nil {
		t.Fatalf("decode %T: %v (%s)", v, err, body)
	}
	return v
}

// FS-QMRB1 R3, R7, R8, §API surface: GET answers the default with no row and
// writes none; PUT answers the layout as stored, side filled where omitted and
// right on a section alone or a widget row even when left was sent, and a
// following GET answers the same.
func TestPlanLayout_GetDefaultThenPutThenGet(t *testing.T) {
	repo := newMemRepo()
	api := newPlanLayoutAPI(t, repo, uuid.New())

	resp := api.Get(path)
	if resp.Code != http.StatusOK {
		t.Fatalf("GET status = %d, want 200: %s", resp.Code, resp.Body.String())
	}
	if got := decode[PlanLayout](t, resp.Body.Bytes()); !reflect.DeepEqual(got, toWire(Default())) {
		t.Fatalf("GET = %s, want the default %+v", resp.Body.String(), toWire(Default()))
	}
	if repo.writes != 0 {
		t.Fatal("GET wrote a row")
	}

	put := api.Put(path, map[string]any{
		"rows": []any{
			map[string]any{"section": "day_plan", "widgets": []string{"pomodoro"}, "side": "left"},
			map[string]any{"section": "items", "widgets": []string{}, "side": "left"},
			map[string]any{"widgets": []string{"scratchpad", "today_tally"}, "side": "left"},
			map[string]any{"section": "schedule", "widgets": []string{}},
		},
		"hidden": []string{"break_reminder"},
	})
	if put.Code != http.StatusOK {
		t.Fatalf("PUT status = %d, want 200: %s", put.Code, put.Body.String())
	}
	stored := decode[PlanLayout](t, put.Body.Bytes())
	sides := []string{}
	for _, r := range stored.Rows {
		sides = append(sides, r.Side)
	}
	if strings.Join(sides, ",") != "left,right,right,right" {
		t.Errorf("stored sides = %v, want left,right,right,right", sides)
	}
	if stored.Rows[2].Section != "" || !strings.Contains(put.Body.String(), `{"widgets":["scratchpad","today_tally"],"side":"right"}`) {
		t.Errorf("a widget row must carry no section: %s", put.Body.String())
	}

	again := api.Get(path)
	if again.Body.String() != put.Body.String() {
		t.Fatalf("GET after PUT = %s, want %s", again.Body.String(), put.Body.String())
	}
}

// FS-QMRB1 R8, R9, R10: a broken row rule passes the schema (ids are plain
// strings) and is refused by the service: 400 VALIDATION_FAILED as
// problem+json, nothing written. The clauses themselves are TestValidate_RowRule.
func TestPlanLayout_PutRuleBroken_Is400ValidationFailed(t *testing.T) {
	for name, body := range map[string]map[string]any{
		"an unknown id in hidden": {
			"rows":   defaultRows(),
			"hidden": []string{"clock"},
		},
		"three widgets beside a section": {
			"rows": []any{
				map[string]any{"section": "day_plan", "widgets": []string{"pomodoro", "scratchpad", "today_tally"}},
				map[string]any{"section": "items", "widgets": []string{}},
				map[string]any{"section": "schedule", "widgets": []string{}},
			},
			"hidden": []string{},
		},
	} {
		t.Run(name, func(t *testing.T) {
			repo := newMemRepo()
			resp := newPlanLayoutAPI(t, repo, uuid.New()).Put(path, body)

			if resp.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400: %s", resp.Code, resp.Body.String())
			}
			if ct := resp.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/problem+json") {
				t.Errorf("content-type = %q, want application/problem+json", ct)
			}
			if p := decode[problem](t, resp.Body.Bytes()); p.Code != string(errcode.ValidationFailed) {
				t.Errorf("code = %q, want %s", p.Code, errcode.ValidationFailed)
			}
			if repo.writes != 0 {
				t.Fatal("a refused layout was written")
			}
		})
	}
}

// FS-QMRB1 R9, §API surface: shape failures are 422 VALIDATION_FAILED at the
// boundary, before the service: an unknown member, a wrong type, a side
// outside the enum, and every abuse cap.
func TestPlanLayout_PutShapeFailures_Are422(t *testing.T) {
	many := func(n int, id string) []string {
		out := make([]string, n)
		for i := range out {
			out[i] = id
		}
		return out
	}
	manyRows := make([]any, 17)
	for i := range manyRows {
		manyRows[i] = map[string]any{"widgets": []string{"pomodoro"}}
	}

	for name, body := range map[string]map[string]any{
		"unknown top-level member": {"rows": defaultRows(), "hidden": []string{}, "version": 2},
		"unknown row member":       {"rows": []any{map[string]any{"section": "day_plan", "widgets": []string{}, "width": 2}}, "hidden": []string{}},
		"rows a string":            {"rows": "day_plan", "hidden": []string{}},
		"widgets missing":          {"rows": []any{map[string]any{"section": "day_plan"}}, "hidden": []string{}},
		"hidden missing":           {"rows": defaultRows()},
		"side outside the enum":    {"rows": []any{map[string]any{"section": "day_plan", "widgets": []string{}, "side": "top"}}, "hidden": []string{}},
		"17 rows":                  {"rows": manyRows, "hidden": []string{}},
		"17 widgets in a row":      {"rows": []any{map[string]any{"widgets": many(17, "pomodoro")}}, "hidden": []string{}},
		"17 hidden ids":            {"rows": defaultRows(), "hidden": many(17, "videos")},
		"an id of 65 characters":   {"rows": defaultRows(), "hidden": []string{strings.Repeat("x", 65)}},
	} {
		t.Run(name, func(t *testing.T) {
			repo := newMemRepo()
			resp := newPlanLayoutAPI(t, repo, uuid.New()).Put(path, body)

			if resp.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status = %d, want 422: %s", resp.Code, resp.Body.String())
			}
			if repo.writes != 0 {
				t.Fatal("a malformed body was written")
			}
		})
	}
}

// FS-QMRB1 §API surface (review round 1): the request and the response are
// separate schemas. A response row always carries side; a request row may
// leave it out. Either way side is the left/right enum.
func TestPlanLayout_Schema_SideRequiredInResponseOptionalInRequest(t *testing.T) {
	oapi := newPlanLayoutAPI(t, newMemRepo(), uuid.New()).OpenAPI()
	reg := oapi.Components.Schemas

	op := oapi.Paths[path]
	responseRow := rowSchema(t, reg, op.Get.Responses["200"].Content["application/json"].Schema)
	requestRow := rowSchema(t, reg, op.Put.RequestBody.Content["application/json"].Schema)
	if putRow := rowSchema(t, reg, op.Put.Responses["200"].Content["application/json"].Schema); putRow != responseRow {
		t.Error("PUT and GET must answer the same response schema")
	}
	if requestRow == responseRow {
		t.Fatal("the request row and the response row share one schema")
	}

	if !contains(responseRow.Required, "side") {
		t.Errorf("response row required = %v, want side in it", responseRow.Required)
	}
	if contains(requestRow.Required, "side") {
		t.Errorf("request row required = %v, want side optional", requestRow.Required)
	}
	for name, row := range map[string]*huma.Schema{"response": responseRow, "request": requestRow} {
		if got := row.Properties["side"].Enum; !reflect.DeepEqual(got, []any{"left", "right"}) {
			t.Errorf("%s side enum = %v, want [left right]", name, got)
		}
	}
}

// rowSchema follows a layout schema ref to its row schema.
func rowSchema(t *testing.T, reg huma.Registry, layout *huma.Schema) *huma.Schema {
	t.Helper()
	l := reg.SchemaFromRef(layout.Ref)
	if l == nil || l.Properties["rows"] == nil || l.Properties["rows"].Items == nil {
		t.Fatalf("layout schema %q has no rows", layout.Ref)
	}
	row := reg.SchemaFromRef(l.Properties["rows"].Items.Ref)
	if row == nil {
		t.Fatalf("row schema %q not registered", l.Properties["rows"].Items.Ref)
	}
	return row
}

func defaultRows() []any {
	return []any{
		map[string]any{"section": "day_plan", "widgets": []string{}},
		map[string]any{"section": "items", "widgets": []string{}},
		map[string]any{"section": "schedule", "widgets": []string{}},
	}
}
