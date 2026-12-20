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

// FS-9UZD3 R12–R13: removing an entry from FireIntelligence's (the generated)
// day plan deletes it from the current draw and closes the gap, as My day's
// remove does.

func (f *fixture) removeGenerated(entryID uuid.UUID) error {
	return f.svc.RemoveDayPlanEntry(context.Background(), entryID, f.userID)
}

// twoGroups draws Graphs (bfs, graphs) and DP (dp).
func twoGroups(t *testing.T, f *fixture, tf treeFixture) DayPlan {
	t.Helper()
	return drawn(t, f,
		genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.bfs, "Solve 3 BFS problems", 30), existing(tf.graphs, "Graphs", 30)}},
		genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "Dynamic programming", 30)}},
	)
}

// R12: the entry leaves the plan, the rest keep their order, and the item's
// day tick stays. Nothing else moves: the draw and its tick version, the
// refresh counter, the ladder, and no model call.
func TestRemoveDayPlanEntry_DeletesTheEntryAndLeavesItsTick(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	p := twoGroups(t, f, tf)
	bfs := entryFor(t, p, tf.bfs, "")
	if _, err := f.tick(bfs.ID, nil); err != nil {
		t.Fatal(err)
	}
	before, _ := f.store.stored(f.key())
	rungs := f.store.rungsOf(f.planID, f.userID, tf.bfs)
	calls, saves := f.gen.calls(), f.store.saves

	if err := f.removeGenerated(bfs.ID); err != nil {
		t.Fatalf("RemoveDayPlanEntry: %v", err)
	}

	got := mustRead(t, f)
	if len(got.Groups) != 2 || len(got.Groups[0].Entries) != 1 || *got.Groups[0].Entries[0].ItemID != tf.graphs ||
		len(got.Groups[1].Entries) != 1 || *got.Groups[1].Entries[0].ItemID != tf.dp {
		t.Fatalf("after remove = %+v, want graphs then dp, in their groups", got.Groups)
	}
	if !got.Planned || got.DrawID != before.DrawID || got.TickVersion != before.TickVersion {
		t.Fatalf("plan = %+v, want planned on the same draw and tick version (%+v)", got, before.Ref())
	}
	if ticks := f.store.ticksFor(f.key()); len(ticks) != 1 || ticks[0] != tf.bfs {
		t.Fatalf("ticks = %v, want the removed entry's item still ticked", ticks)
	}
	if after := f.store.rungsOf(f.planID, f.userID, tf.bfs); len(after) != len(rungs) {
		t.Fatalf("ladder = %+v, want it as the tick left it (%+v)", after, rungs)
	}
	if f.gen.calls() != calls || f.store.saves != saves || f.counter.spentFor(f.key()) != 0 {
		t.Fatalf("generations %d saves %d refreshes %d, want nothing called, saved or spent",
			f.gen.calls()-calls, f.store.saves-saves, f.counter.spentFor(f.key()))
	}
}

// R12: a group whose last entry went is not served; an emptied plan stays
// planned.
func TestRemoveDayPlanEntry_AGroupWithNoEntriesLeftIsNotServed(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	p := twoGroups(t, f, tf)

	if err := f.removeGenerated(entryFor(t, p, tf.dp, "").ID); err != nil {
		t.Fatalf("remove dp: %v", err)
	}

	if got := mustRead(t, f); len(got.Groups) != 1 || got.Groups[0].Label != "Graphs" {
		t.Fatalf("groups = %+v, want only Graphs", got.Groups)
	}
	for _, item := range []uuid.UUID{tf.bfs, tf.graphs} {
		if err := f.removeGenerated(entryFor(t, p, item, "").ID); err != nil {
			t.Fatalf("remove %s: %v", item, err)
		}
	}
	if got := mustRead(t, f); !got.Planned || got.Groups == nil || len(got.Groups) != 0 {
		t.Fatalf("emptied plan = %+v, want planned with no groups", got)
	}
}

// R13: an entry that is not in the caller's current generated plan is
// NotFound: unknown, another user's, a custom plan's, a replaced draw's, or
// one already removed. Outside the window it is the date rule's refusal, and
// without plan access plan-service's NotFound. None of them removes anything.
func TestRemoveDayPlanEntry_RefusesWhatIsNotTheCallersCurrentGeneratedEntry(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	custom := f.mustAdd(t, tf.bfs).Entries[0]
	replaced := entryFor(t, drawn(t, f, genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.graphs, "x", 30)}}), tf.graphs, "")
	withChild(f, tf, tf.dp, nil) // a changed plan, so the redraw is not held by the rule gate
	current := entryFor(t, drawn(t, f, genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "x", 30)}}), tf.dp, "")

	for name, tt := range map[string]struct {
		entry, user uuid.UUID
	}{
		"unknown":        {uuid.New(), f.userID},
		"another user's": {current.ID, uuid.New()},
		"a custom entry": {custom.ID, f.userID},
		"replaced draw":  {replaced.ID, f.userID},
	} {
		if err := f.svc.RemoveDayPlanEntry(context.Background(), tt.entry, tt.user); !errors.Is(err, ErrEntryNotFound) {
			t.Fatalf("%s: err = %v, want ErrEntryNotFound", name, err)
		}
	}
	if got, _ := f.getCustom(); len(got.Entries) != 1 {
		t.Fatalf("custom plan = %+v, want its entry kept", got.Entries)
	}

	f.svc.now = func() time.Time { return today.AddDate(0, 0, 2) }
	if err := f.removeGenerated(current.ID); !errors.Is(err, guided.ErrDateOutOfRange) {
		t.Fatalf("out of the window: err = %v, want ErrDateOutOfRange", err)
	}
	f.svc.now = func() time.Time { return today }
	f.plans.err = fmt.Errorf("plan client: %w", commonconstants.ErrNotFound)
	if err := f.removeGenerated(current.ID); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("without access: err = %v, want NotFound", err)
	}
	if f.store.removes != 0 {
		t.Fatalf("%d entries removed, want none", f.store.removes)
	}

	f.plans.err = nil
	if err := f.removeGenerated(current.ID); err != nil {
		t.Fatalf("remove: %v", err)
	}
	if err := f.removeGenerated(current.ID); !errors.Is(err, ErrEntryNotFound) {
		t.Fatalf("second remove = %v, want ErrEntryNotFound", err)
	}
}
