package checklistitem

import (
	"context"
	"testing"
	"time"

	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// FS-KP5R3 R43 (charter default D12): a drawing is never done, nested,
// converted, dated or duplicated, and no item nests under one. Each refusal is
// FailedPrecondition with ITEM_IS_A_DRAWING, and nothing is written.

// drawingInPlan seeds a top-level drawing and a top-level task in one plan.
func drawingInPlan() (drawing, task *Item, repo *scopedRepo) {
	planID := uuid.New()
	drawing = &Item{ID: uuid.New(), PlanID: planID, Description: "Floor plan", Type: TypeDrawing, Scope: ScopeLongterm}
	task = &Item{ID: uuid.New(), PlanID: planID, Description: "a task", Type: TypeTask, Scope: ScopeLongterm}
	return drawing, task, newScopedRepo(drawing, task)
}

func assertItemIsADrawing(t *testing.T, err error) {
	t.Helper()
	if got := status.Code(err); got != codes.FailedPrecondition {
		t.Fatalf("code = %v (err %v), want FailedPrecondition", got, err)
	}
	if code, ok := commongrpc.DomainCode(err); !ok || code != errcode.ItemIsADrawing {
		t.Errorf("domain code = %q (ok %v), want %q", code, ok, errcode.ItemIsADrawing)
	}
}

func TestUpdate_OnADrawing_RefusedWithItemIsADrawingAndUnchanged(t *testing.T) {
	done := true
	cases := []struct {
		name string
		in   func(drawing, task *Item) UpdateItemInput
	}{
		{"done", func(d, _ *Item) UpdateItemInput {
			return UpdateItemInput{ID: d.ID, PlanID: d.PlanID, Done: &done}
		}},
		{"nested under a task", func(d, task *Item) UpdateItemInput {
			return UpdateItemInput{ID: d.ID, PlanID: d.PlanID, SetParent: true, ParentID: &task.ID}
		}},
		{"converted to a task", func(d, _ *Item) UpdateItemInput {
			return UpdateItemInput{ID: d.ID, PlanID: d.PlanID, Type: strPtr(TypeTask)}
		}},
		{"converted to a note", func(d, _ *Item) UpdateItemInput {
			return UpdateItemInput{ID: d.ID, PlanID: d.PlanID, Type: strPtr(TypeNote)}
		}},
		{"a task nested under it", func(d, task *Item) UpdateItemInput {
			return UpdateItemInput{ID: task.ID, PlanID: task.PlanID, SetParent: true, ParentID: &d.ID}
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			drawing, task, repo := drawingInPlan()

			_, err := newTestService(repo).Update(context.Background(), tc.in(drawing, task))

			assertItemIsADrawing(t, err)
			if repo.writes != 0 {
				t.Errorf("a write reached the repository")
			}
			if d := repo.rows[drawing.ID]; d.Done || d.Type != TypeDrawing || d.ParentID != nil {
				t.Errorf("drawing changed: %+v", d)
			}
		})
	}
}

// Create reaches the repository only to count and insert; a refusal must come
// before either, so creating panics the fake if it gets that far.
func TestCreate_UnderADrawing_RefusedWithItemIsADrawing(t *testing.T) {
	drawing, _, repo := drawingInPlan()

	_, err := newTestService(repo).Create(context.Background(), CreateItemInput{
		PlanID: drawing.PlanID, Description: "a step", ParentID: &drawing.ID,
	})

	assertItemIsADrawing(t, err)
}

func TestUpdateDates_OnADrawing_RefusedWithItemIsADrawingAndUnchanged(t *testing.T) {
	day := time.Date(2027, 1, 4, 0, 0, 0, 0, time.UTC)
	for name, in := range map[string]UpdateDatesInput{
		"start": {SetStart: true, StartDate: &day},
		"due":   {SetDue: true, DueDate: &day},
	} {
		t.Run(name, func(t *testing.T) {
			drawing, _, repo := drawingInPlan()
			in.ID, in.PlanID = drawing.ID, drawing.PlanID

			_, err := newTestService(repo).UpdateDates(context.Background(), in)

			assertItemIsADrawing(t, err)
			if d := repo.rows[drawing.ID]; repo.writes != 0 || d.StartDate != nil || d.DueDate != nil {
				t.Errorf("drawing changed: %+v (writes %d)", d, repo.writes)
			}
		})
	}
}

func TestDuplicate_ADrawing_RefusedWithItemIsADrawing(t *testing.T) {
	drawing := &Item{ID: uuid.New(), PlanID: uuid.New(), Type: TypeDrawing, Scope: ScopeLongterm}
	repo := &duplicateRepo{rows: map[uuid.UUID]*Item{drawing.ID: drawing}}

	_, err := newTestService(repo).Duplicate(context.Background(), drawing.PlanID, drawing.ID)

	assertItemIsADrawing(t, err)
	if len(repo.duplicated) != 0 {
		t.Errorf("the repository duplicated %v", repo.duplicated)
	}
}

// R44 against the real tables: a drawing is renamed, archived, unarchived,
// reordered and deleted through the ordinary item operations, and deleting it
// takes its plan_drawings row by cascade.
func TestIntegrationDrawing_RenameArchiveReorderDelete_Work(t *testing.T) {
	db := openTestDB(t)
	var migrated bool
	if err := db.Get(&migrated, `SELECT to_regclass('public.plan_drawings') IS NOT NULL`); err != nil || !migrated {
		t.Skip("plan_drawings not migrated in the plan database")
	}
	planID := seedPlan(t, db)
	at := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	task, drawing := uuid.New(), uuid.New()
	seedItem(t, db, planID, task, 1, at)
	seedItem(t, db, planID, drawing, 2, at.Add(time.Minute))
	shape(t, db, drawing, nil, TypeDrawing, false, nil)
	if _, err := db.Exec(`
		INSERT INTO plan_drawings (item_id, document, thumbnail, thumbnail_type, version)
		VALUES ($1, '{}', '\x89504e47', 'image/png', 1)`, drawing); err != nil {
		t.Fatalf("seed drawing document: %v", err)
	}
	svc := NewService(NewRepository(db), nil)
	ctx := context.Background()

	title := "Kitchen layout"
	if got, err := svc.Update(ctx, UpdateItemInput{ID: drawing, PlanID: planID, Description: &title}); err != nil ||
		got.Description != title || got.Type != TypeDrawing {
		t.Fatalf("rename: got %+v, %v", got, err)
	}
	for _, archived := range []bool{true, false} {
		if got, err := svc.Archive(ctx, planID, drawing, archived); err != nil || got.Archived != archived {
			t.Fatalf("archive %v: got %+v, %v", archived, got, err)
		}
	}
	if _, err := svc.Reorder(ctx, ReorderInput{PlanID: planID, Scope: ScopeLongterm, IDs: []uuid.UUID{drawing, task}}); err != nil {
		t.Fatalf("reorder: %v", err)
	}
	if !sameIDs(siblingIDs(t, db, planID, nil), []uuid.UUID{drawing, task}) {
		t.Errorf("order = %v, want the drawing first", siblingIDs(t, db, planID, nil))
	}
	if err := svc.Delete(ctx, planID, drawing); err != nil {
		t.Fatalf("delete: %v", err)
	}
	var n int
	if err := db.Get(&n, `SELECT count(*) FROM plan_drawings WHERE item_id = $1`, drawing); err != nil || n != 0 {
		t.Errorf("plan_drawings rows after delete = %d (%v), want 0", n, err)
	}
}
