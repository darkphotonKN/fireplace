package planlayout

import (
	"context"
	"errors"
	"net/http"
	"reflect"
	"strings"
	"testing"

	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/google/uuid"
)

// memRepo is the repository as a map: one row per user, upserts replace.
type memRepo struct {
	rows   map[uuid.UUID]Layout
	writes int
}

func newMemRepo() *memRepo { return &memRepo{rows: map[uuid.UUID]Layout{}} }

func (m *memRepo) Get(_ context.Context, userID uuid.UUID) (*Layout, bool, error) {
	l, ok := m.rows[userID]
	if !ok {
		return nil, false, nil
	}
	return &l, true, nil
}

func (m *memRepo) Upsert(_ context.Context, userID uuid.UUID, l Layout) (Layout, error) {
	m.writes++
	m.rows[userID] = l
	return l, nil
}

// FS-QMRB1 R7: no stored row reads as the default, and the read writes nothing.
func TestServiceGet_NoRow_ReturnsDefaultWithoutWriting(t *testing.T) {
	repo := newMemRepo()
	got, err := NewService(repo).Get(context.Background(), uuid.New())
	if err != nil {
		t.Fatalf("Get: %v", err)
	}
	if !reflect.DeepEqual(got, Default()) {
		t.Fatalf("Get = %+v, want the default", got)
	}
	if repo.writes != 0 || len(repo.rows) != 0 {
		t.Fatalf("a read wrote %d time(s)", repo.writes)
	}
}

// FS-QMRB1 R8, R11: a valid layout is stored with side filled where omitted,
// and a later write replaces it; each user reads only their own.
func TestServiceSet_StoresFillsSideAndLastWriteWins(t *testing.T) {
	repo := newMemRepo()
	svc := NewService(repo)
	ctx := context.Background()
	me, other := uuid.New(), uuid.New()

	first := Layout{
		Rows: []Row{
			{Section: DayPlan, Widgets: []string{Pomodoro}, Side: SideLeft},
			{Section: Items, Widgets: []string{}},
			{Widgets: []string{TodayTally}},
			{Section: Schedule, Widgets: []string{}},
		},
		Hidden: []string{Videos},
	}
	stored, err := svc.Set(ctx, me, first)
	if err != nil {
		t.Fatalf("Set: %v", err)
	}
	wantSides := []string{SideLeft, SideRight, SideRight, SideRight}
	for i, r := range stored.Rows {
		if r.Side != wantSides[i] {
			t.Errorf("row %d side = %q, want %q", i, r.Side, wantSides[i])
		}
	}
	if got, _ := svc.Get(ctx, me); !reflect.DeepEqual(got, stored) {
		t.Fatalf("Get after Set = %+v, want %+v", got, stored)
	}

	if _, err := svc.Set(ctx, me, Default()); err != nil {
		t.Fatalf("second Set: %v", err)
	}
	if got, _ := svc.Get(ctx, me); !reflect.DeepEqual(got, Default()) {
		t.Fatalf("second Set did not replace the first: %+v", got)
	}
	if _, err := svc.Set(ctx, other, first); err != nil {
		t.Fatalf("other user's Set: %v", err)
	}
	if got, _ := svc.Get(ctx, me); !reflect.DeepEqual(got, Default()) {
		t.Fatalf("another user's Set changed mine: %+v", got)
	}
}

// FS-QMRB1 R8, R10: a broken rule is 400 VALIDATION_FAILED naming the clause,
// and nothing is written.
func TestServiceSet_RuleBroken_RefusesAndWritesNothing(t *testing.T) {
	repo := newMemRepo()
	bad := Layout{Rows: []Row{{Section: DayPlan, Widgets: []string{}}}, Hidden: []string{}}

	_, err := NewService(repo).Set(context.Background(), uuid.New(), bad)

	var p *apierr.Problem
	if !errors.As(err, &p) {
		t.Fatalf("Set error = %v, want a problem", err)
	}
	if p.Status != http.StatusBadRequest || p.Code != errcode.ValidationFailed {
		t.Fatalf("problem = %d %s, want 400 %s", p.Status, p.Code, errcode.ValidationFailed)
	}
	if want := ErrAlwaysOnMissing.Error(); !strings.Contains(p.Detail, want) {
		t.Errorf("detail %q does not name the clause %q", p.Detail, want)
	}
	if repo.writes != 0 {
		t.Fatalf("a refused layout was written")
	}
}

// FS-QMRB1 R3, R8 (review round 1, R3 wins): side is normalised, not only
// filled. Only a section row with widgets keeps the side sent; a section alone
// and a widget row are stored as right even when left was sent.
func TestServiceSet_SideOffSectionWithWidgets_StoredAsRight(t *testing.T) {
	repo := newMemRepo()
	me := uuid.New()
	sent := Layout{
		Rows: []Row{
			{Section: DayPlan, Widgets: []string{Pomodoro}, Side: SideLeft},
			{Section: Items, Widgets: []string{}, Side: SideLeft},
			{Widgets: []string{TodayTally}, Side: SideLeft},
			{Section: Schedule, Widgets: []string{}},
		},
		Hidden: []string{Videos},
	}

	stored, err := NewService(repo).Set(context.Background(), me, sent)
	if err != nil {
		t.Fatalf("Set: %v", err)
	}

	want := []string{SideLeft, SideRight, SideRight, SideRight}
	for i := range want {
		if stored.Rows[i].Side != want[i] {
			t.Errorf("answered row %d side = %q, want %q", i, stored.Rows[i].Side, want[i])
		}
		if got := repo.rows[me].Rows[i].Side; got != want[i] {
			t.Errorf("stored row %d side = %q, want %q", i, got, want[i])
		}
	}
	if sent.Rows[1].Side != SideLeft {
		t.Error("Set changed the caller's layout")
	}
}
