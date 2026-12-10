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

// FS-BQ6GA R15–R22: Skip for now stamps an entry of either kind with the time
// it was skipped, and serves it on every read of the entry.

func (f *fixture) skip(entryID uuid.UUID) (Entry, error) {
	return f.svc.SkipDayPlanEntry(context.Background(), entryID, f.userID)
}

func TestSkipDayPlanEntry_StampsACustomEntryAndTheReadServesIt(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	entry := f.mustAdd(t, tf.bfs).Entries[0]

	got, err := f.skip(entry.ID)

	if err != nil {
		t.Fatalf("SkipDayPlanEntry: %v", err)
	}
	if got.ID != entry.ID || got.SkippedAt == nil {
		t.Fatalf("skipped entry = %+v, want the entry with skippedAt set", got)
	}
	read, err := f.getCustom()
	if err != nil {
		t.Fatal(err)
	}
	if at := read.Entries[0].SkippedAt; at == nil || !at.Equal(*got.SkippedAt) {
		t.Fatalf("read skippedAt = %v, want %v", at, got.SkippedAt)
	}
}

// R16: a generated entry is stamped as a custom one is, served on the read
// with its revisions switch; skipping again moves the stamp later.
func TestSkipDayPlanEntry_AGeneratedEntrySkippedAgainMovesLater(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	bfs := entryFor(t, drawn(t, f, genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.bfs, "x", 30)}}), tf.bfs, "")

	first, err := f.skip(bfs.ID)
	if err != nil {
		t.Fatalf("first skip: %v", err)
	}
	second, err := f.skip(bfs.ID)
	if err != nil {
		t.Fatalf("second skip: %v", err)
	}

	if first.SkippedAt == nil || second.SkippedAt == nil || !second.SkippedAt.After(*first.SkippedAt) {
		t.Fatalf("skippedAt %v then %v, want the second later", first.SkippedAt, second.SkippedAt)
	}
	if second.RevisionsEnabled == nil || !*second.RevisionsEnabled {
		t.Fatalf("skipped entry = %+v, want a learning plan's revisions switch served", second)
	}
	if at := entryFor(t, mustRead(t, f), tf.bfs, "").SkippedAt; at == nil || !at.Equal(*second.SkippedAt) {
		t.Fatalf("read skippedAt = %v, want %v", at, second.SkippedAt)
	}
}

// R18: an entry that is not in a current draw of the caller is NotFound;
// outside the date window it is the date rule's refusal, and without plan
// access plan-service's NotFound. None of them stamps anything.
func TestSkipDayPlanEntry_RefusesWhatIsNotTheCallersCurrentEntry(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	custom := f.mustAdd(t, tf.bfs).Entries[0]
	removed := f.mustAdd(t, tf.dp).Entries[1]
	if err := f.remove(removed.ID); err != nil {
		t.Fatal(err)
	}
	replaced := entryFor(t, drawn(t, f, genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.graphs, "x", 30)}}), tf.graphs, "")
	withChild(f, tf, tf.dp, nil) // a changed plan, so the redraw is not held by the rule gate
	drawn(t, f, genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "x", 30)}})

	for name, tt := range map[string]struct {
		entry, user uuid.UUID
	}{
		"unknown":        {uuid.New(), f.userID},
		"another user's": {custom.ID, uuid.New()},
		"removed":        {removed.ID, f.userID},
		"replaced draw":  {replaced.ID, f.userID},
	} {
		if _, err := f.svc.SkipDayPlanEntry(context.Background(), tt.entry, tt.user); !errors.Is(err, ErrEntryNotFound) {
			t.Fatalf("%s: err = %v, want ErrEntryNotFound", name, err)
		}
	}

	f.svc.now = func() time.Time { return today.AddDate(0, 0, 2) }
	if _, err := f.skip(custom.ID); !errors.Is(err, guided.ErrDateOutOfRange) {
		t.Fatalf("out of the window: err = %v, want ErrDateOutOfRange", err)
	}
	f.svc.now = func() time.Time { return today }
	f.plans.err = fmt.Errorf("plan client: %w", commonconstants.ErrNotFound)
	if _, err := f.skip(custom.ID); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("without access: err = %v, want NotFound", err)
	}
	if f.store.skips != 0 {
		t.Fatalf("%d skips stored, want none", f.store.skips)
	}
}

// R19: a skip, of an unticked or a ticked entry, writes nothing but its
// stamp: no tick, no tick version, no ladder, no refresh or order spent, no
// model call or ledger row.
func TestSkipDayPlanEntry_WritesNothingButTheStamp(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	p := drawn(t, f, genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.bfs, "x", 30), existing(tf.graphs, "x", 30)}})
	ticked := entryFor(t, p, tf.bfs, "")
	if _, err := f.tick(ticked.ID, nil); err != nil {
		t.Fatal(err)
	}
	custom := f.mustAdd(t, tf.dp).Entries[0]
	before, _ := f.store.stored(f.key())
	rungs := f.store.rungsOf(f.planID, f.userID, tf.bfs)
	calls, attempts := f.gen.calls(), len(f.gen.attempts)

	for _, id := range []uuid.UUID{ticked.ID, entryFor(t, p, tf.graphs, "").ID, custom.ID} {
		if _, err := f.skip(id); err != nil {
			t.Fatalf("skip %s: %v", id, err)
		}
	}

	after, _ := f.store.stored(f.key())
	if after.Ref() != before.Ref() {
		t.Fatalf("draw ref %+v -> %+v, want unmoved", before.Ref(), after.Ref())
	}
	if e := entryFor(t, after, tf.bfs, ""); !e.Ticked || e.SkippedAt == nil {
		t.Fatalf("ticked entry = %+v, want still ticked and stamped", e)
	}
	if ticks := f.store.ticksFor(f.key()); len(ticks) != 1 {
		t.Fatalf("ticks = %v, want the one tick", ticks)
	}
	if got := f.store.rungsOf(f.planID, f.userID, tf.bfs); len(got) != len(rungs) {
		t.Fatalf("ladder = %+v, want %+v", got, rungs)
	}
	if f.gen.calls() != calls || len(f.gen.attempts) != attempts || f.counter.spentFor(f.key()) != 0 || f.store.ordersUsed[f.key()] != 0 {
		t.Fatalf("calls %d attempts %d refreshes %d orders %d, want nothing spent or called",
			f.gen.calls()-calls, len(f.gen.attempts)-attempts, f.counter.spentFor(f.key()), f.store.ordersUsed[f.key()])
	}
}

// R22: a redraw is a new queue. Its pinned ticked entries keep their ids but
// not their skips, in what the draw returns as in what is stored.
func TestPlanMyDay_ARedrawPinsATickedEntryUnskipped(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	bfs := entryFor(t, drawn(t, f, genGroup{Label: "Graphs", Entries: []genEntry{existing(tf.bfs, "x", 30)}}), tf.bfs, "")
	if _, err := f.tick(bfs.ID, nil); err != nil {
		t.Fatal(err)
	}
	if _, err := f.skip(bfs.ID); err != nil {
		t.Fatal(err)
	}
	withChild(f, tf, tf.dp, nil)

	redrawn := drawn(t, f, genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "x", 30)}})

	stored, _ := f.store.stored(f.key())
	for name, p := range map[string]DayPlan{"returned": redrawn, "stored": stored} {
		if e := entryFor(t, p, tf.bfs, ""); e.ID != bfs.ID || !e.Ticked || e.SkippedAt != nil {
			t.Fatalf("%s pinned entry = %+v, want the ticked entry, unskipped", name, e)
		}
	}
}
