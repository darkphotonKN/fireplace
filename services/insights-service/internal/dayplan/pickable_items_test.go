package dayplan

import (
	"context"
	"fmt"
	"testing"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

func (f *fixture) pickable(q string) ([]PickableItem, error) {
	return f.svc.ListPickableItems(context.Background(), f.planID, f.userID, q)
}

// pickableTexts is each item as "text" or "parent text > text".
func pickableTexts(cs []PickableItem) []string {
	out := make([]string, 0, len(cs))
	for _, c := range cs {
		if c.ParentItemID != nil {
			out = append(out, c.ParentText+" > "+c.Text)
			continue
		}
		out = append(out, c.Text)
	}
	return out
}

func TestListPickableItems_PickableItemsInTreeOrderFilteredByQ(t *testing.T) {
	tf := newTreeFixture()
	sorting, merge, done := uuid.New(), uuid.New(), uuid.New()
	// Plan-service's order: a child listed before its parent still comes
	// under it; a done parent still heads its open children.
	items := append([]guided.PlanItem{
		{ID: merge, ParentID: &sorting, Description: "Merge sort", Type: "task", Scope: "longterm"},
	}, tf.items()...)
	items = append(items,
		guided.PlanItem{ID: sorting, Description: "Sorting", Type: "task", Scope: "longterm", Done: true},
		guided.PlanItem{ID: done, ParentID: &sorting, Description: "Quick sort", Type: "task", Scope: "longterm", Done: true},
		// A drawing is never pickable (FS-KP5R3 R61), and q never finds it.
		guided.PlanItem{ID: uuid.New(), Description: "Sorting whiteboard", Type: "drawing", Scope: "longterm"},
	)
	f := newFixture(items)

	all, err := f.pickable("  ")

	if err != nil {
		t.Fatalf("ListPickableItems: %v", err)
	}
	want := "[Graphs Graphs > Solve 3 BFS problems Graphs > Read the DFS chapter Dynamic programming Sorting Sorting > Merge sort Sorting > Quick sort]"
	if got := pickableTexts(all); fmt.Sprint(got) != want {
		t.Fatalf("pickable items = %v, want %s", got, want)
	}
	if c := all[1]; c.ItemID != tf.bfs || !eq(c.ParentItemID, &tf.graphs) {
		t.Fatalf("child item = %+v, want its parent's id", c)
	}
	if c := all[0]; c.ParentItemID != nil || c.ParentText != "" {
		t.Fatalf("top-level item = %+v, want no parent", c)
	}

	for q, want := range map[string]string{
		"bfs":      "[Graphs > Solve 3 BFS problems]",
		" GRAPHS ": "[Graphs Graphs > Solve 3 BFS problems Graphs > Read the DFS chapter]",
		"sort":     "[Sorting Sorting > Merge sort Sorting > Quick sort]",
		"nothing":  "[]",
	} {
		got, err := f.pickable(q)
		if err != nil || fmt.Sprint(pickableTexts(got)) != want {
			t.Fatalf("q %q = %v (%v), want %s", q, pickableTexts(got), err, want)
		}
	}
	if none, _ := f.pickable("nothing"); none == nil {
		t.Fatal("no match is nil, want an empty list")
	}
	f.untouched(t)
}
