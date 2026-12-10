package drawing

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/services/plan-service/internal/checklistitem"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// FS-KP5R3 R36-R41 against the real tables. Needs the plan database (as
// checklistitem's and notecomment's integration tests do) and is skipped
// under -short or when it is unreachable or not migrated to 000025.

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func openTestDB(t *testing.T) *sqlx.DB {
	t.Helper()
	if testing.Short() {
		t.Skip("needs the plan database; run without -short")
	}
	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		env("DB_HOST", "localhost"), env("DB_PORT", "5500"),
		env("DB_USER", "fireplace_plans_app"), env("DB_PASSWORD", "app"),
		env("DB_NAME", "fireplace_plans"),
	)
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("plan database unreachable (%v)", err)
	}
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Errorf("close db: %v", err)
		}
	})
	var exists bool
	if err := db.Get(&exists, `SELECT to_regclass('public.plan_drawings') IS NOT NULL`); err != nil || !exists {
		t.Skip("plan_drawings not migrated in the plan database")
	}
	return db
}

// seedPlan makes a plan and removes it afterwards; its items and their
// drawings go with it by cascade.
func seedPlan(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	planID := uuid.New()
	if _, err := db.Exec(
		`INSERT INTO plans (id, user_id, name, plan_type, focus) VALUES ($1, $2, $3, $4, $5)`,
		planID, uuid.New(), "FS-KP5R3 fixture", "project", "drawings fixture",
	); err != nil {
		t.Fatalf("seed plan: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM plans WHERE id = $1`, planID); err != nil {
			t.Errorf("cleanup plan %s: %v", planID, err)
		}
	})
	return planID
}

var longAgo = time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC)

// seedItem inserts a row of itemType at seq, under parent when it is set.
func seedItem(t *testing.T, db *sqlx.DB, planID uuid.UUID, itemType string, seq int, parent *uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := db.Exec(`
		INSERT INTO checklist_items (id, plan_id, description, done, sequence, scope, type, parent_id, created_at, updated_at)
		VALUES ($1, $2, 'seeded', false, $3, 'longterm', $4, $5, $6, $6)`,
		id, planID, seq, itemType, parent, longAgo,
	); err != nil {
		t.Fatalf("seed %s: %v", itemType, err)
	}
	return id
}

func newDrawing(planID uuid.UUID) CreateInput {
	return CreateInput{
		PlanID:    planID,
		Title:     "Floor plan",
		Document:  []byte(`{"shapes": [ {"k":"box"} ],  "v":1}`),
		Thumbnail: Thumbnail{Image: pngOf(32), ContentType: ThumbnailPNG},
	}
}

// create makes a drawing through the repository. Its Item.UpdatedAt is the
// baseline a save's bump is measured from.
func create(t *testing.T, db *sqlx.DB, in CreateInput) *Created {
	t.Helper()
	c, err := NewRepository(db).Create(context.Background(), in)
	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	return c
}

func TestIntegrationCreate_MakesATopLevelLongtermDrawingAtVersion1(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)

	c, err := NewRepository(db).Create(context.Background(), in)

	if err != nil {
		t.Fatalf("Create: %v", err)
	}
	it := c.Item
	if c.Version != 1 || it.PlanID != planID || it.Type != "drawing" || it.Scope != "longterm" ||
		it.Done || it.Archived || it.Description != "Floor plan" {
		t.Fatalf("created = %+v (version %d)", it, c.Version)
	}
	doc, err := NewRepository(db).Get(context.Background(), Ref{PlanID: planID, ItemID: it.ID})
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if !bytes.Equal(doc.Document, in.Document) || doc.Version != 1 {
		t.Fatalf("stored document %q v%d, want the bytes unchanged at v1", doc.Document, doc.Version)
	}
}

// D19 Q1: a new drawing lands last among the plan's top-level long-term
// items, MAX(sequence)+1, even after hard deletes have left the plan with
// fewer rows than its highest sequence. Children and other plans' items don't
// count.
func TestIntegrationCreate_PlacesTheDrawingLast(t *testing.T) {
	db := openTestDB(t)
	planID, otherPlan := seedPlan(t, db), seedPlan(t, db)
	first := seedItem(t, db, planID, "task", 1, nil)
	second := seedItem(t, db, planID, "task", 2, nil)
	seedItem(t, db, planID, "note", 3, nil)
	top := seedItem(t, db, planID, "task", 4, nil)
	seedItem(t, db, planID, "task", 90, &top)
	seedItem(t, db, otherPlan, "task", 500, nil)
	if _, err := db.Exec(`DELETE FROM checklist_items WHERE id IN ($1, $2)`, first, second); err != nil {
		t.Fatalf("hard delete: %v", err)
	}

	c := create(t, db, newDrawing(planID))

	if c.Item.Sequence != 5 {
		t.Fatalf("sequence = %d, want 5 (after the plan's top-level max of 4)", c.Item.Sequence)
	}
}

func TestIntegrationCreate_InAnEmptyPlan_IsFirst(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)

	c := create(t, db, newDrawing(planID))

	if c.Item.Sequence != 1 {
		t.Fatalf("sequence = %d, want 1", c.Item.Sequence)
	}
}

func TestIntegrationCreate_MissingPlan_IsNotFound(t *testing.T) {
	db := openTestDB(t)

	_, err := NewRepository(db).Create(context.Background(), newDrawing(uuid.New()))

	if !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

// R38: the item and its document are one transaction. A document row the
// database refuses leaves no item behind.
func TestIntegrationCreate_FailedDocumentInsert_LeavesNoItem(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)
	in.Thumbnail.ContentType = "image/gif" // refused by plan_drawings' check

	if _, err := NewRepository(db).Create(context.Background(), in); err == nil {
		t.Fatal("Create succeeded; want the plan_drawings insert refused")
	}

	var n int
	if err := db.Get(&n, `SELECT count(*) FROM checklist_items WHERE plan_id = $1`, planID); err != nil {
		t.Fatalf("count: %v", err)
	}
	if n != 0 {
		t.Fatalf("%d item(s) left behind, want 0", n)
	}
}

// R37: item reads return the drawing as an item of type drawing.
func TestIntegrationItemReads_CarryTheDrawingAsAnItem(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	c := create(t, db, newDrawing(planID))
	items := checklistitem.NewRepository(db)

	got, err := items.GetInPlan(context.Background(), planID, c.Item.ID)
	if err != nil || got.Type != "drawing" {
		t.Fatalf("GetInPlan = %+v, %v; want type drawing", got, err)
	}
	list, err := items.ListByPlanID(context.Background(), checklistitem.ListItemsInput{PlanID: planID})
	if err != nil || len(list) != 1 || list[0].Type != "drawing" {
		t.Fatalf("ListByPlanID = %d item(s), %v; want the drawing", len(list), err)
	}
}

// R36: the database refuses a nested or dated drawing, and deleting the item
// deletes its document.
func TestIntegrationSchema_GuardsDrawings(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	parent := seedItem(t, db, planID, "task", 1, nil)
	c := create(t, db, newDrawing(planID))

	for name, stmt := range map[string]string{
		"nested": `UPDATE checklist_items SET parent_id = '` + parent.String() + `' WHERE id = $1`,
		"dated":  `UPDATE checklist_items SET due_date = '2027-01-01' WHERE id = $1`,
	} {
		_, err := db.Exec(stmt, c.Item.ID)
		var pqErr *pq.Error
		if !errors.As(err, &pqErr) || pqErr.Code != "23514" {
			t.Errorf("%s drawing: err = %v, want a check violation", name, err)
		}
	}

	if _, err := db.Exec(`DELETE FROM checklist_items WHERE id = $1`, c.Item.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	var n int
	if err := db.Get(&n, `SELECT count(*) FROM plan_drawings WHERE item_id = $1`, c.Item.ID); err != nil || n != 0 {
		t.Fatalf("plan_drawings rows after delete = %d (%v), want 0", n, err)
	}
}

// R39, R41: a drawing read is not found for anything but a live drawing in
// the addressed plan.
func TestIntegrationReads_NotFoundOutsideALiveDrawingInThePlan(t *testing.T) {
	db := openTestDB(t)
	planID, otherPlan := seedPlan(t, db), seedPlan(t, db)
	archived := create(t, db, newDrawing(planID)).Item.ID
	if _, err := db.Exec(`UPDATE checklist_items SET archived = true WHERE id = $1`, archived); err != nil {
		t.Fatalf("archive: %v", err)
	}
	elsewhere := create(t, db, newDrawing(otherPlan)).Item.ID
	repo := NewRepository(db)

	for name, ref := range map[string]Ref{
		"missing":        {PlanID: planID, ItemID: uuid.New()},
		"archived":       {PlanID: planID, ItemID: archived},
		"a task":         {PlanID: planID, ItemID: seedItem(t, db, planID, "task", 1, nil)},
		"a note":         {PlanID: planID, ItemID: seedItem(t, db, planID, "note", 2, nil)},
		"another plan's": {PlanID: planID, ItemID: elsewhere},
	} {
		_, getErr := repo.Get(context.Background(), ref)
		_, thumbErr := repo.GetThumbnail(context.Background(), ref)
		_, saveErr := repo.Save(context.Background(), SaveInput{Ref: ref, Document: []byte(`{}`),
			Thumbnail: Thumbnail{Image: pngOf(16), ContentType: ThumbnailPNG}, ExpectedVersion: 1})
		for op, err := range map[string]error{"get": getErr, "thumbnail": thumbErr, "save": saveErr} {
			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Errorf("%s of %s: err = %v, want ErrNotFound", op, name, err)
			}
		}
	}
}

func TestIntegrationGetThumbnail_AnswersTheImageTypeAndVersion(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)
	c := create(t, db, in)

	got, err := NewRepository(db).GetThumbnail(context.Background(), Ref{PlanID: planID, ItemID: c.Item.ID})

	if err != nil {
		t.Fatalf("GetThumbnail: %v", err)
	}
	if !bytes.Equal(got.Image, in.Thumbnail.Image) || got.ContentType != ThumbnailPNG || got.Version != 1 {
		t.Fatalf("thumbnail = %d bytes %q v%d", len(got.Image), got.ContentType, got.Version)
	}
}

func saveOf(ref Ref, doc string, expected int64) SaveInput {
	return SaveInput{
		Ref:             ref,
		Document:        []byte(doc),
		Thumbnail:       Thumbnail{Image: webpOf(40), ContentType: ThumbnailWebP},
		ExpectedVersion: expected,
	}
}

// R40, R12: a save from the current version writes the document and
// thumbnail at v+1 and bumps the item's updated_at.
func TestIntegrationSave_FromTheCurrentVersion_WritesAndBumps(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	c := create(t, db, newDrawing(planID))
	ref := Ref{PlanID: planID, ItemID: c.Item.ID}
	repo := NewRepository(db)

	saved, err := repo.Save(context.Background(), saveOf(ref, `{"shapes":[1]}`, 1))

	if err != nil {
		t.Fatalf("Save: %v", err)
	}
	if saved.Version != 2 || !saved.UpdatedAt.After(c.Item.UpdatedAt) {
		t.Fatalf("saved = %+v, want v2 and a bumped updated_at", saved)
	}
	doc, _ := repo.Get(context.Background(), ref)
	thumb, _ := repo.GetThumbnail(context.Background(), ref)
	item, _ := checklistitem.NewRepository(db).GetInPlan(context.Background(), planID, ref.ItemID)
	if string(doc.Document) != `{"shapes":[1]}` || doc.Version != 2 || thumb.ContentType != ThumbnailWebP ||
		thumb.Version != 2 || !item.UpdatedAt.Equal(saved.UpdatedAt) {
		t.Fatalf("after save: doc %q v%d, thumbnail %s v%d, item updated_at %v (saved %v)",
			doc.Document, doc.Version, thumb.ContentType, thumb.Version, item.UpdatedAt, saved.UpdatedAt)
	}
}

// R12: a save from a stale version writes nothing.
func TestIntegrationSave_FromAStaleVersion_ConflictsAndWritesNothing(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)
	c := create(t, db, in)
	ref := Ref{PlanID: planID, ItemID: c.Item.ID}
	repo := NewRepository(db)

	_, err := repo.Save(context.Background(), saveOf(ref, `{"stale":true}`, 7))

	if !errors.Is(err, ErrVersionConflict) {
		t.Fatalf("err = %v, want ErrVersionConflict", err)
	}
	doc, _ := repo.Get(context.Background(), ref)
	if !bytes.Equal(doc.Document, in.Document) || doc.Version != 1 || !doc.UpdatedAt.Equal(c.Item.UpdatedAt) {
		t.Fatalf("after a stale save: doc %q v%d updated %v, want it untouched", doc.Document, doc.Version, doc.UpdatedAt)
	}
}

// R13: the same document at the current version writes nothing and answers
// the current state.
func TestIntegrationSave_SameDocumentAtTheCurrentVersion_IsANoop(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)
	c := create(t, db, in)
	ref := Ref{PlanID: planID, ItemID: c.Item.ID}

	saved, err := NewRepository(db).Save(context.Background(), saveOf(ref, string(in.Document), 1))

	if err != nil {
		t.Fatalf("Save: %v", err)
	}
	if saved.Version != 1 || !saved.UpdatedAt.Equal(c.Item.UpdatedAt) {
		t.Fatalf("saved = %+v, want v1 and updated_at untouched", saved)
	}
}

// R12: the compare and the write are one statement, so of two saves from the
// same version exactly one wins.
func TestIntegrationSave_TwoConcurrentSaves_OneWins(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	ref := Ref{PlanID: planID, ItemID: create(t, db, newDrawing(planID)).Item.ID}
	repo := NewRepository(db)

	var wg sync.WaitGroup
	errs := make([]error, 2)
	start := make(chan struct{})
	for i := range errs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			<-start
			_, errs[i] = repo.Save(context.Background(), saveOf(ref, fmt.Sprintf(`{"writer":%d}`, i), 1))
		}(i)
	}
	close(start)
	wg.Wait()

	wins, conflicts := 0, 0
	for _, err := range errs {
		switch {
		case err == nil:
			wins++
		case errors.Is(err, ErrVersionConflict):
			conflicts++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	doc, _ := repo.Get(context.Background(), ref)
	if wins != 1 || conflicts != 1 || doc.Version != 2 {
		t.Fatalf("wins %d, conflicts %d, version %d; want 1, 1, 2", wins, conflicts, doc.Version)
	}
}

// R12, R39: a save takes the item's row lock before the document's, the order
// deleting the item takes them (its cascade reaches plan_drawings second), so
// a save racing a delete cannot deadlock, and liveness holds through the
// write. The deleter here holds the item's lock first, as the DELETE does
// before its cascade, so the delete wins and the save is not found.
func TestIntegrationSave_RacingItsDelete_IsNotFoundWithoutDeadlock(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	ref := Ref{PlanID: planID, ItemID: create(t, db, newDrawing(planID)).Item.ID}
	ctx := context.Background()

	del, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatalf("begin delete: %v", err)
	}
	defer func() { _ = del.Rollback() }()
	var delPID int
	if err := del.GetContext(ctx, &delPID, `SELECT pg_backend_pid()`); err != nil {
		t.Fatalf("delete pid: %v", err)
	}
	if _, err := del.ExecContext(ctx, `SELECT 1 FROM checklist_items WHERE id = $1 FOR UPDATE`, ref.ItemID); err != nil {
		t.Fatalf("lock item: %v", err)
	}

	saveErr := make(chan error, 1)
	go func() {
		_, err := NewRepository(db).Save(ctx, saveOf(ref, `{"late":true}`, 1))
		saveErr <- err
	}()
	waitUntilBlockedBy(t, db, delPID)

	if _, err := del.ExecContext(ctx, `DELETE FROM checklist_items WHERE id = $1`, ref.ItemID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if err := del.Commit(); err != nil {
		t.Fatalf("commit delete: %v", err)
	}
	select {
	case err := <-saveErr:
		if !errors.Is(err, commonconstants.ErrNotFound) {
			t.Fatalf("save err = %v, want ErrNotFound", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("save still waiting 5s after the delete committed")
	}
}

// R12, R13: a save that queued on the item's lock decides from the state the
// lock holder left, not from what it saw before the wait. The holder saves
// different bytes from v1 while a second save of the stored bytes at v1 is
// waiting; that second save is a version conflict, not a no-op at v1.
func TestIntegrationSave_QueuedBehindACompetingSave_ConflictsOnItsResult(t *testing.T) {
	db := openTestDB(t)
	planID := seedPlan(t, db)
	in := newDrawing(planID)
	ref := Ref{PlanID: planID, ItemID: create(t, db, in).Item.ID}
	ctx := context.Background()

	first, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatalf("begin competing save: %v", err)
	}
	defer func() { _ = first.Rollback() }()
	var firstPID int
	if err := first.GetContext(ctx, &firstPID, `SELECT pg_backend_pid()`); err != nil {
		t.Fatalf("competing save pid: %v", err)
	}
	if _, err := first.ExecContext(ctx, `SELECT 1 FROM checklist_items WHERE id = $1 FOR NO KEY UPDATE`, ref.ItemID); err != nil {
		t.Fatalf("lock item: %v", err)
	}

	saveErr := make(chan error, 1)
	go func() {
		_, err := NewRepository(db).Save(ctx, saveOf(ref, string(in.Document), 1))
		saveErr <- err
	}()
	waitUntilBlockedBy(t, db, firstPID)

	if _, err := first.ExecContext(ctx,
		`UPDATE plan_drawings SET document = $2, version = version + 1 WHERE item_id = $1 AND version = 1`,
		ref.ItemID, []byte(`{"winner":true}`)); err != nil {
		t.Fatalf("competing write: %v", err)
	}
	if _, err := first.ExecContext(ctx, `UPDATE checklist_items SET updated_at = NOW() WHERE id = $1`, ref.ItemID); err != nil {
		t.Fatalf("competing bump: %v", err)
	}
	if err := first.Commit(); err != nil {
		t.Fatalf("commit competing save: %v", err)
	}
	select {
	case err := <-saveErr:
		if !errors.Is(err, ErrVersionConflict) {
			t.Fatalf("save err = %v, want ErrVersionConflict", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("save still waiting 5s after the competing save committed")
	}
}

// waitUntilBlockedBy waits until some session is waiting on a lock pid holds.
func waitUntilBlockedBy(t *testing.T, db *sqlx.DB, pid int) {
	t.Helper()
	for deadline := time.Now().Add(5 * time.Second); time.Now().Before(deadline); time.Sleep(10 * time.Millisecond) {
		var blocked bool
		if err := db.Get(&blocked,
			`SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)))`, pid); err != nil {
			t.Fatalf("poll locks: %v", err)
		}
		if blocked {
			return
		}
	}
	t.Fatal("no session blocked on the deleter within 5s")
}
