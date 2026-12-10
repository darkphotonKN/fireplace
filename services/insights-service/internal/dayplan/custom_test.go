package dayplan

import (
	"context"
	"errors"
	"fmt"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

func (f *fixture) getCustom() (CustomDayPlan, error) {
	return f.svc.GetCustomDayPlan(context.Background(), f.planID, f.userID, todayDate)
}

func (f *fixture) add(item uuid.UUID) (CustomDayPlan, error) {
	return f.svc.AddCustomDayPlanEntry(context.Background(), f.planID, f.userID, todayDate, item)
}

// mustAdd adds item for a test's setup, failing the test if the add does.
func (f *fixture) mustAdd(t *testing.T, item uuid.UUID) CustomDayPlan {
	t.Helper()
	p, err := f.add(item)
	if err != nil {
		t.Fatalf("add %s: %v", item, err)
	}
	return p
}

// dueToday makes revision n of item due on the fixture's date.
func (f *fixture) dueToday(item uuid.UUID, n int) {
	f.store.mu.Lock()
	defer f.store.mu.Unlock()
	f.store.rungs[ladderKey{f.planID, f.userID, item}] = []rung{{Rung: n, DueOn: f.key().Date.AddDate(0, 0, -1)}}
}

// untouched fails t if anything of the generated plan's machinery ran: a
// model call, a stored draw, a refresh spent (FS-QVWTD R15).
func (f *fixture) untouched(t *testing.T) {
	t.Helper()
	if f.gen.calls() != 0 || f.store.saves != 0 || f.counter.spentFor(f.key()) != 0 {
		t.Fatalf("generations %d saves %d refreshes spent %d, want none", f.gen.calls(), f.store.saves, f.counter.spentFor(f.key()))
	}
}

func TestGetCustomDayPlan_NothingAddedIsNotPlannedWithNoEntries(t *testing.T) {
	f := newFixture(newTreeFixture().items())

	p, err := f.getCustom()

	if err != nil {
		t.Fatalf("GetCustomDayPlan: %v", err)
	}
	if p.Planned || p.Entries == nil || len(p.Entries) != 0 || p.Key != f.key() {
		t.Fatalf("custom plan = %+v, want not_planned with an empty, non-nil entry list", p)
	}
	f.untouched(t)
}

func TestAddCustomDayPlanEntry_CreatesThePlanAndAppendsTheItemsInOrder(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.dueToday(tf.dp, 2)

	if _, err := f.add(tf.bfs); err != nil {
		t.Fatalf("first add: %v", err)
	}
	p, err := f.add(tf.dp)

	if err != nil {
		t.Fatalf("second add: %v", err)
	}
	if !p.Planned || len(p.Entries) != 2 {
		t.Fatalf("custom plan = %+v, want planned with two entries", p)
	}
	bfs, dp := p.Entries[0], p.Entries[1]
	if *bfs.ItemID != tf.bfs || bfs.Kind != EntryExistingItem || bfs.Text != "Solve 3 BFS problems" || !eq(bfs.ParentItemID, &tf.graphs) ||
		bfs.Reason != "" || bfs.Minutes != nil || bfs.Revision != nil || bfs.RevisionsEnabled == nil || !*bfs.RevisionsEnabled {
		t.Fatalf("first entry = %+v, want the child with its text and parent, no reason, no minutes, no revision", bfs)
	}
	if *dp.ItemID != tf.dp || dp.ParentItemID != nil || !eq(dp.Revision, ptr(2)) {
		t.Fatalf("second entry = %+v, want the top-level item stamped revision 2", dp)
	}
	if got, _ := f.getCustom(); len(got.Entries) != 2 || got.Entries[1].ID != dp.ID {
		t.Fatalf("read after the adds = %+v, want the stored plan", got)
	}
	f.untouched(t)
}

func TestAddCustomDayPlanEntry_AnItemAlreadyInThePlanReturnsItUnchangedEvenWhenFull(t *testing.T) {
	var items []guided.PlanItem
	for range MaxCustomEntries + 1 {
		items = append(items, guided.PlanItem{ID: uuid.New(), Description: "Step", Type: "task", Scope: "longterm"})
	}
	f := newFixture(items)
	for _, it := range items[:MaxCustomEntries] {
		if _, err := f.add(it.ID); err != nil {
			t.Fatal(err)
		}
	}
	// Done since it was added: the item is still in the plan, so the add is
	// the plan unchanged, not a refusal.
	items[0].Done = true
	f.plans.setItems(items)

	p, err := f.add(items[0].ID)
	if err != nil || len(p.Entries) != MaxCustomEntries {
		t.Fatalf("re-add at the cap = %d entries, err %v; want the plan unchanged", len(p.Entries), err)
	}
	if _, err := f.add(items[MaxCustomEntries].ID); !errors.Is(err, ErrCustomDayPlanFull) {
		t.Fatalf("21st distinct add = %v, want ErrCustomDayPlanFull", err)
	}
}

func TestAddCustomDayPlanEntry_RefusesAnItemThatIsNotPickable(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	daily, drawing := uuid.New(), uuid.New()
	f.plans.setItems(append(tf.items(),
		guided.PlanItem{ID: daily, Description: "Stand-up", Type: "task", Scope: "daily"},
		guided.PlanItem{ID: drawing, Description: "Whiteboard", Type: "drawing", Scope: "longterm"},
	))

	for name, item := range map[string]uuid.UUID{
		"archived":                  tf.archived,
		"note":                      tf.note,
		"drawing":                   drawing,
		"daily scope":               daily,
		"unknown or another plan's": uuid.New(),
	} {
		if _, err := f.add(item); !errors.Is(err, ErrItemNotPickable) {
			t.Fatalf("%s: add = %v, want ErrItemNotPickable", name, err)
		}
	}
	if p, _ := f.getCustom(); p.Planned {
		t.Fatalf("custom plan = %+v, want nothing stored after refusals", p)
	}
}

// A custom entry is a snapshot of the item with its own state (FS-QVWTD
// §Change: My day keeps its own state): a done item is pickable, and its
// entry starts unticked with the item's text as it was when added.
func TestAddCustomDayPlanEntry_TakesADoneItemAsASnapshot(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())

	p, err := f.add(tf.dfs)

	if err != nil {
		t.Fatalf("add a done item = %v, want it added", err)
	}
	if len(p.Entries) != 1 {
		t.Fatalf("entries = %+v, want the one added", p.Entries)
	}
	e := p.Entries[0]
	if e.ItemID == nil || *e.ItemID != tf.dfs || e.Text != "Read the DFS chapter" || e.Ticked {
		t.Fatalf("entry = %+v, want an unticked snapshot of the done item", e)
	}
	f.untouched(t)
}

func (f *fixture) remove(entryID uuid.UUID) error {
	return f.svc.RemoveCustomDayPlanEntry(context.Background(), entryID, f.userID)
}

func TestRemoveCustomDayPlanEntry_DeletesTheEntryAndLeavesItsTickAndLadder(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.mustAdd(t, tf.graphs)
	p := f.mustAdd(t, tf.bfs)
	f.mustAdd(t, tf.dp)
	bfs := p.Entries[1]
	if _, err := f.svc.TickEntry(context.Background(), bfs.ID, f.userID, nil); err != nil {
		t.Fatalf("tick: %v", err)
	}
	ladder := f.store.rungsOf(f.planID, f.userID, tf.bfs)

	if err := f.remove(bfs.ID); err != nil {
		t.Fatalf("remove: %v", err)
	}

	got, _ := f.getCustom()
	if len(got.Entries) != 2 || *got.Entries[0].ItemID != tf.graphs || *got.Entries[1].ItemID != tf.dp {
		t.Fatalf("after remove = %+v, want the other two in order", got.Entries)
	}
	if ticks := f.store.ticksFor(f.key()); len(ticks) != 1 || ticks[0] != tf.bfs {
		t.Fatalf("ticks = %v, want the removed entry's item still ticked", ticks)
	}
	if after := f.store.rungsOf(f.planID, f.userID, tf.bfs); len(ladder) == 0 || len(after) != len(ladder) {
		t.Fatalf("ladder = %+v, want it as the tick left it (%+v)", after, ladder)
	}
	f.untouched(t)
}

func TestRemoveCustomDayPlanEntry_AnEntryNotInACustomPlanOfTheCallerIsNotFound(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	p := f.mustAdd(t, tf.bfs)
	entry := p.Entries[0]
	f.gen.answer(modelOutput(genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.dp, "Dynamic programming", 30)}}))
	generated, err := f.planMyDay()
	if err != nil {
		t.Fatal(err)
	}

	for name, remove := range map[string]func() error{
		"another user's":    func() error { return f.svc.RemoveCustomDayPlanEntry(context.Background(), entry.ID, uuid.New()) },
		"a generated entry": func() error { return f.remove(generated.Groups[0].Entries[0].ID) },
		"an unknown entry":  func() error { return f.remove(uuid.New()) },
	} {
		if err := remove(); !errors.Is(err, ErrEntryNotFound) {
			t.Fatalf("%s: remove = %v, want ErrEntryNotFound", name, err)
		}
	}
	if err := f.remove(entry.ID); err != nil {
		t.Fatalf("remove: %v", err)
	}
	if err := f.remove(entry.ID); !errors.Is(err, ErrEntryNotFound) {
		t.Fatalf("second remove = %v, want ErrEntryNotFound", err)
	}
	// Emptied, the plan stays planned for the date (S3).
	if got, _ := f.getCustom(); !got.Planned || len(got.Entries) != 0 {
		t.Fatalf("emptied plan = %+v, want planned with no entries", got)
	}
}

func TestCustomDayPlan_OutsideTheDateWindowAndWithoutPlanAccessAreRefused(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	p := f.mustAdd(t, tf.bfs)
	entry := p.Entries[0]
	ctx := context.Background()

	// The server's clock moves two days on: the entry's date and the
	// fixture's date are out of the window.
	f.svc.now = func() time.Time { return today.AddDate(0, 0, 2) }
	for name, call := range map[string]func() error{
		"read":   func() error { _, err := f.getCustom(); return err },
		"add":    func() error { _, err := f.add(tf.dp); return err },
		"remove": func() error { return f.remove(entry.ID) },
	} {
		if err := call(); !errors.Is(err, guided.ErrDateOutOfRange) {
			t.Fatalf("%s out of the window = %v, want ErrDateOutOfRange", name, err)
		}
	}

	f.svc.now = func() time.Time { return today }
	f.plans.err = fmt.Errorf("plan client: %w", commonconstants.ErrNotFound)
	for name, call := range map[string]func() error{
		"read":     func() error { _, err := f.getCustom(); return err },
		"add":      func() error { _, err := f.add(tf.dp); return err },
		"remove":   func() error { return f.remove(entry.ID) },
		"pickable": func() error { _, err := f.svc.ListPickableItems(ctx, f.planID, f.userID, ""); return err },
	} {
		if err := call(); !errors.Is(err, commonconstants.ErrNotFound) {
			t.Fatalf("%s without access = %v, want NotFound", name, err)
		}
	}
	if got, _, _ := f.store.FindCustom(ctx, f.key()); len(got.Entries) != 1 {
		t.Fatalf("stored = %+v, want the refused calls to change nothing", got.Entries)
	}
}

// On a shared plan each member builds their own custom plan (FS-QVWTD story
// 26).
func TestCustomDayPlan_EachMemberOfASharedPlanHasTheirOwn(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	member := uuid.New()
	ctx := context.Background()
	if _, err := f.add(tf.bfs); err != nil {
		t.Fatal(err)
	}

	theirs, err := f.svc.GetCustomDayPlan(ctx, f.planID, member, todayDate)
	if err != nil || theirs.Planned {
		t.Fatalf("member's plan = %+v err %v, want not_planned", theirs, err)
	}
	if _, err := f.svc.AddCustomDayPlanEntry(ctx, f.planID, member, todayDate, tf.dp); err != nil {
		t.Fatal(err)
	}
	if mine, _ := f.getCustom(); len(mine.Entries) != 1 || *mine.Entries[0].ItemID != tf.bfs {
		t.Fatalf("owner's plan = %+v, want only the owner's add", mine.Entries)
	}
}
