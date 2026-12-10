package dayplan

import (
	"context"
	"testing"
	"time"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// FS-KK5FT R8–R19: with the caller's daily reset off, a read of a key with
// nothing stored for its kind carries the kind's most recent stored day
// forward, entries and day ticks; with it on, nothing is ever copied.

// daysAgo is f's key n days before the plan date the tests read.
func (f *fixture) daysAgo(n int) guided.DayKey {
	k := f.key()
	k.Date = k.Date.AddDate(0, 0, -n)
	return k
}

func (f *fixture) resetOff() {
	if _, err := f.svc.SetDayPlanReset(context.Background(), f.planID, f.userID, false, 4, false); err != nil {
		panic(err)
	}
}

// resetOnKeep saves the reset on at 4 with keep on: the keep carry.
func (f *fixture) resetOnKeep() {
	if _, err := f.svc.SetDayPlanReset(context.Background(), f.planID, f.userID, true, 4, true); err != nil {
		panic(err)
	}
}

// carrying are the two settings under which a read carries: the full carry
// and the keep carry (§Change R50).
var carrying = map[string]func(*fixture){"reset off": (*fixture).resetOff, "reset on, keep on": (*fixture).resetOnKeep}

// storeGenerated puts a generated plan on key, as an earlier day's draw left
// it, with the given items ticked on key's date.
func (f *fixture) storeGenerated(key guided.DayKey, groups []Group, ticked ...uuid.UUID) DayPlan {
	p := DayPlan{
		Key: key, Planned: true, Source: SourceAI, GeneratedAt: key.Date.Add(9 * time.Hour),
		PlanStateHash: "hash-" + key.Date.Format(guided.DateLayout), DrawID: uuid.New(), FreeDrawUsed: true, Groups: groups,
	}
	f.store.mu.Lock()
	defer f.store.mu.Unlock()
	f.store.plans[key] = p
	f.store.tickItems(key, groups, ticked)
	return p
}

// storeCustom puts a custom plan of entries on key with the given items ticked.
func (f *fixture) storeCustom(key guided.DayKey, entries []Entry, ticked ...uuid.UUID) CustomDayPlan {
	c := CustomDayPlan{Key: key, Planned: true, DrawID: uuid.New(), Entries: entries}
	f.store.mu.Lock()
	defer f.store.mu.Unlock()
	f.store.custom[key] = c
	f.store.tickItems(key, []Group{{Entries: entries}}, ticked)
	return c
}

// tickItems ticks items on key through their entries in groups; the lock is
// held by the caller.
func (m *memStore) tickItems(key guided.DayKey, groups []Group, items []uuid.UUID) {
	for _, item := range items {
		for _, g := range groups {
			if e, ok := findItemEntry(g.Entries, item); ok {
				if m.ticks[key] == nil {
					m.ticks[key] = map[uuid.UUID]uuid.UUID{}
				}
				m.ticks[key][item] = e.ID
			}
		}
	}
}

func itemEntry(item uuid.UUID, text string) Entry {
	id := item
	return Entry{ID: uuid.New(), Kind: EntryExistingItem, ItemID: &id, Text: text, Reason: "due soon", Minutes: ptr(30), Revision: ptr(2)}
}

func TestGetDayPlan_ResetOffCarriesTheLatestEarlierPlanWithFreshIdsAndItsTicks(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	parent := tf.graphs
	step := Entry{ID: uuid.New(), Kind: EntryNewStep, ParentItemID: &parent, Text: "Sketch BFS", Reason: "gets it started", Minutes: ptr(15)}
	source := f.storeGenerated(f.daysAgo(2), []Group{
		{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "Solve 3 BFS problems"), step}},
		{Label: "DP", Entries: []Entry{itemEntry(tf.dp, "Dynamic programming")}},
	}, tf.bfs)
	f.storeGenerated(f.daysAgo(3), []Group{{Label: "Older", Entries: []Entry{itemEntry(tf.dp, "older")}}})
	f.resetOff()

	got, err := f.getDayPlan()
	if err != nil {
		t.Fatalf("GetDayPlan: %v", err)
	}

	if !got.Planned || got.Source != SourceAI || got.FreeDrawUsed || got.DrawID == source.DrawID {
		t.Fatalf("planned %v source %q free used %v draw %s; want a planned ai copy under a new draw with the free draw unused",
			got.Planned, got.Source, got.FreeDrawUsed, got.DrawID)
	}
	if !got.GeneratedAt.Equal(source.GeneratedAt) || got.PlanStateHash != source.PlanStateHash {
		t.Fatalf("generated at %v hash %q; want the source's %v %q", got.GeneratedAt, got.PlanStateHash, source.GeneratedAt, source.PlanStateHash)
	}
	if len(got.Groups) != 2 || got.Groups[0].Label != "Graphs" || got.Groups[1].Label != "DP" || len(got.Groups[0].Entries) != 2 {
		t.Fatalf("groups = %+v, want the source's two groups in order", got.Groups)
	}
	for gi, g := range got.Groups {
		for ei, e := range g.Entries {
			was := source.Groups[gi].Entries[ei]
			if e.ID == was.ID || e.ID == uuid.Nil {
				t.Fatalf("entry %d.%d id %s; want a fresh id", gi, ei, e.ID)
			}
			if e.Kind != was.Kind || derefID(e.ItemID) != derefID(was.ItemID) || derefID(e.ParentItemID) != derefID(was.ParentItemID) ||
				e.Text != was.Text || e.Reason != was.Reason || !equalMinutes(e.Minutes, was.Minutes) || !equalMinutes(e.Revision, was.Revision) {
				t.Fatalf("entry %d.%d = %+v; want a verbatim copy of %+v", gi, ei, e, was)
			}
		}
	}
	if !got.Groups[0].Entries[0].Ticked || got.Groups[0].Entries[1].Ticked || got.Groups[1].Entries[0].Ticked {
		t.Fatalf("ticks = %v %v %v; want only the BFS entry ticked, as it was on the source date",
			got.Groups[0].Entries[0].Ticked, got.Groups[0].Entries[1].Ticked, got.Groups[1].Entries[0].Ticked)
	}
	if stored, ok := f.store.stored(f.key()); !ok || stored.DrawID != got.DrawID {
		t.Fatalf("the copy is not stored under the key: %v %s", ok, stored.DrawID)
	}
}

// FS-KK5FT §Change R50–R52: with the reset on and keep on, the read carries
// the entries verbatim with fresh ids and the free draw unused, but no ticks.
func TestGetDayPlan_ResetOnKeepOnCarriesTheEntriesUnticked(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	source := f.storeGenerated(f.daysAgo(2), []Group{
		{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "Solve 3 BFS problems")}},
		{Label: "DP", Entries: []Entry{itemEntry(tf.dp, "Dynamic programming")}},
	}, tf.bfs, tf.dp)
	f.resetOnKeep()

	got, err := f.getDayPlan()
	if err != nil {
		t.Fatalf("GetDayPlan: %v", err)
	}

	if !got.Planned || got.Source != source.Source || got.FreeDrawUsed || got.DrawID == source.DrawID || got.PlanStateHash != source.PlanStateHash {
		t.Fatalf("plan = %+v; want a planned copy of the source under a new draw, free draw unused", got)
	}
	for gi, g := range got.Groups {
		for ei, e := range g.Entries {
			was := source.Groups[gi].Entries[ei]
			if e.ID == was.ID || g.Label != source.Groups[gi].Label || e.Text != was.Text || derefID(e.ItemID) != derefID(was.ItemID) {
				t.Fatalf("entry %d.%d = %+v; want a copy of %+v with a fresh id", gi, ei, e, was)
			}
			if e.Ticked {
				t.Fatalf("entry %d.%d is ticked; the keep carry copies no ticks", gi, ei)
			}
		}
	}
	if len(f.store.ticksFor(f.key())) != 0 || len(f.store.carried[f.key()]) != 0 {
		t.Fatal("the keep carry wrote day ticks")
	}
	if f.gen.calls() != 0 || f.counter.spentFor(f.key()) != 0 || len(f.gen.attempts) != 0 {
		t.Fatal("the keep carry called the model, spent or recorded")
	}
}

// C4, R50: with the reset off, keep is ignored: the full carry, ticks marked
// carried, exactly as with keep off.
func TestGetDayPlan_ResetOffIgnoresKeep(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "x"), itemEntry(tf.dp, "y")}}}, tf.bfs)
	if _, err := f.setReset(false, 4, true); err != nil {
		t.Fatal(err)
	}

	got, err := f.getDayPlan()

	if err != nil || !got.Planned || !got.Groups[0].Entries[0].Ticked || got.Groups[0].Entries[1].Ticked || !f.store.carried[f.key()][tf.bfs] {
		t.Fatalf("plan %+v err %v; want the full carry with BFS's tick carried", got, err)
	}
}

// With the reset on and keep off (the default), nothing is ever copied.
func TestGetDayPlan_ResetOnNeverCarries(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "x")}}}, tf.bfs)

	got, err := f.getDayPlan()

	if err != nil || got.Planned {
		t.Fatalf("planned %v err %v; want not_planned with the reset on", got.Planned, err)
	}
	if _, ok := f.store.stored(f.key()); ok || len(f.store.ticksFor(f.key())) != 0 {
		t.Fatal("a read with the reset on wrote to the key")
	}
}

// Each kind carries from its own latest day, and its ticks are its own
// entries' items' ticks on that day (FS-KK5FT R9, R12).
func TestGetCustomDayPlan_ResetOffCarriesTheLatestEarlierCustomPlan(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	bfs, dp := itemEntry(tf.bfs, "Solve 3 BFS problems"), itemEntry(tf.dp, "Dynamic programming")
	bfs.Reason, bfs.Minutes, dp.Reason, dp.Minutes = "", nil, "", nil
	source := f.storeCustom(f.daysAgo(3), []Entry{bfs, dp}, tf.dp)
	f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "x")}}}, tf.bfs)
	f.resetOff()

	got, err := f.getCustom()
	if err != nil {
		t.Fatalf("GetCustomDayPlan: %v", err)
	}

	if !got.Planned || got.DrawID == source.DrawID || len(got.Entries) != 2 {
		t.Fatalf("planned %v draw %s entries %d; want a planned copy of the custom plan under a new draw", got.Planned, got.DrawID, len(got.Entries))
	}
	for i, e := range got.Entries {
		if e.ID == source.Entries[i].ID || derefID(e.ItemID) != derefID(source.Entries[i].ItemID) || e.Text != source.Entries[i].Text {
			t.Fatalf("entry %d = %+v; want a copy of %+v with a fresh id", i, e, source.Entries[i])
		}
	}
	if got.Entries[0].Ticked || !got.Entries[1].Ticked {
		t.Fatalf("ticks %v %v; want only DP's, from the custom plan's own day", got.Entries[0].Ticked, got.Entries[1].Ticked)
	}
	if _, ok := f.store.stored(f.key()); ok {
		t.Fatal("the custom read carried the generated kind too")
	}
}

// R50–R52: the custom kind keep-carries the same way, its entries unticked
// but for an item already ticked on the key's date through the other kind's
// plan: day ticks are per item and date, so that one reads ticked.
func TestGetCustomDayPlan_ResetOnKeepOnCarriesTheEntriesWithOnlyTodaysTicks(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	source := f.storeCustom(f.daysAgo(3), []Entry{itemEntry(tf.bfs, "BFS"), itemEntry(tf.dp, "DP")}, tf.bfs, tf.dp)
	today := f.storeGenerated(f.key(), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "today")}}}, tf.bfs)
	f.resetOnKeep()

	got, err := f.getCustom()
	if err != nil {
		t.Fatalf("GetCustomDayPlan: %v", err)
	}

	if !got.Planned || got.DrawID == source.DrawID || len(got.Entries) != 2 {
		t.Fatalf("custom = %+v; want a planned copy of the custom plan under a new draw", got)
	}
	for i, e := range got.Entries {
		if e.ID == source.Entries[i].ID || derefID(e.ItemID) != derefID(source.Entries[i].ItemID) || e.Text != source.Entries[i].Text {
			t.Fatalf("entry %d = %+v; want a copy of %+v with a fresh id", i, e, source.Entries[i])
		}
	}
	if !got.Entries[0].Ticked || got.Entries[1].Ticked {
		t.Fatalf("ticks %v %v; want BFS ticked (today, through the generated plan) and DP's tick not carried",
			got.Entries[0].Ticked, got.Entries[1].Ticked)
	}
	if len(f.store.carried[f.key()]) != 0 {
		t.Fatal("the keep carry marked a carried tick")
	}
	if after, _ := f.store.stored(f.key()); after.TickVersion != today.TickVersion || after.DrawID != today.DrawID {
		t.Fatalf("generated row tick version %d (was %d); the keep carry never moves it", after.TickVersion, today.TickVersion)
	}
}

func TestCarryForward_NothingEarlierIsNotPlannedAndWritesNothing(t *testing.T) {
	for name, setting := range carrying {
		t.Run(name, func(t *testing.T) {
			f := newFixture(newTreeFixture().items())
			setting(f)

			p, err := f.getDayPlan()
			c, cerr := f.getCustom()

			if err != nil || cerr != nil || p.Planned || c.Planned {
				t.Fatalf("generated planned %v err %v; custom planned %v err %v; want both not_planned", p.Planned, err, c.Planned, cerr)
			}
			if len(f.store.plans) != 0 || len(f.store.custom) != 0 || len(f.store.ticks) != 0 {
				t.Fatal("a read with nothing to carry wrote something")
			}
		})
	}
}

// A plan of the kind already stored for the key, an emptied custom plan
// included, is never overwritten (R8, R13).
func TestCarryForward_AKeyAlreadyHoldingTheKindIsServedAsStored(t *testing.T) {
	tf := newTreeFixture()
	for name, setting := range carrying {
		t.Run(name, func(t *testing.T) {
			f := newFixture(tf.items())
			f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "yesterday")}}}, tf.bfs)
			f.storeCustom(f.daysAgo(1), []Entry{itemEntry(tf.dp, "yesterday")}, tf.dp)
			today := f.storeGenerated(f.key(), []Group{{Label: "Today", Entries: []Entry{itemEntry(tf.dp, "today")}}})
			emptied := f.storeCustom(f.key(), []Entry{})
			setting(f)

			p, err := f.getDayPlan()
			c, cerr := f.getCustom()

			if err != nil || p.DrawID != today.DrawID || p.Groups[0].Label != "Today" {
				t.Fatalf("generated draw %s err %v; want today's stored plan", p.DrawID, err)
			}
			if cerr != nil || !c.Planned || c.DrawID != emptied.DrawID || len(c.Entries) != 0 {
				t.Fatalf("custom %+v err %v; want today's emptied plan, planned with no entries", c, cerr)
			}
			if len(f.store.ticksFor(f.key())) != 0 {
				t.Fatal("ticks were carried onto a key that was not carried")
			}
		})
	}
}

// R14: a carry that copies a tick moves the key's other row's tick version,
// so a redraw in flight on it loses.
func TestCarryForward_ACopiedTickMovesTheOtherRowsTickVersion(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.storeCustom(f.daysAgo(1), []Entry{itemEntry(tf.dp, "yesterday")}, tf.dp)
	generated := f.storeGenerated(f.key(), []Group{{Label: "Today", Entries: []Entry{itemEntry(tf.dp, "today")}}})
	f.resetOff()

	if _, err := f.getCustom(); err != nil {
		t.Fatal(err)
	}

	after, _ := f.store.stored(f.key())
	if after.TickVersion == generated.TickVersion || !after.Groups[0].Entries[0].Ticked {
		t.Fatalf("tick version %d (was %d), ticked %v; want the generated row moved and showing the carried tick",
			after.TickVersion, generated.TickVersion, after.Groups[0].Entries[0].Ticked)
	}
}

// R15, R17: a carry spends nothing and records nothing; the carried
// generated plan's hash was drawn for another date, so Plan again draws, as
// the key's free draw, with the carried ticks pinned.
func TestPlanMyDay_OnACarriedPlanDrawsAsTheFreeDrawWithItsCarriedTicksPinned(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "Solve 3 BFS problems")}}}, tf.bfs)
	f.resetOff()

	carried, err := f.getDayPlan()
	if err != nil {
		t.Fatal(err)
	}
	if f.gen.calls() != 0 || len(f.gen.attempts) != 0 || f.counter.spentFor(f.key()) != 0 || carried.RefreshesRemaining != guided.RefreshCap {
		t.Fatalf("calls %d attempts %d spent %d remaining %d; a carry must not call, record or spend",
			f.gen.calls(), len(f.gen.attempts), f.counter.spentFor(f.key()), carried.RefreshesRemaining)
	}
	pinned := entryFor(t, carried, tf.bfs, "")

	f.gen.answer(modelOutput(genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "Dynamic programming", 45)}}))
	drawn, err := f.planMyDay()
	if err != nil {
		t.Fatalf("PlanMyDay: %v", err)
	}

	if f.gen.calls() != 1 || f.counter.spentFor(f.key()) != 0 || !drawn.FreeDrawUsed || drawn.DrawID == carried.DrawID {
		t.Fatalf("calls %d spent %d free used %v; want one free draw replacing the carried plan", f.gen.calls(), f.counter.spentFor(f.key()), drawn.FreeDrawUsed)
	}
	if e := entryFor(t, drawn, tf.bfs, ""); e.ID != pinned.ID || !e.Ticked {
		t.Fatalf("BFS entry = %+v; want the carried, ticked entry pinned with its id", e)
	}
}

// R16, R53: only the two reads carry. Every write, both saves included,
// leaves a key with nothing stored as it would with the reset on, under
// either carry.
func TestCarryForward_WritesNeverCarry(t *testing.T) {
	tf := newTreeFixture()
	ops := map[string]func(f *fixture, yesterdayGenerated, yesterdayCustom Entry) error{
		"plan my day": func(f *fixture, _, _ Entry) error { _, err := f.planMyDay(); return err },
		"add":         func(f *fixture, _, _ Entry) error { _, err := f.add(tf.dp); return err },
		"remove":      func(f *fixture, _, c Entry) error { return f.remove(c.ID) },
		"tick":        func(f *fixture, g, _ Entry) error { _, err := f.tick(g.ID, nil); return err },
		"untick": func(f *fixture, g, _ Entry) error {
			return f.svc.UntickEntry(context.Background(), g.ID, f.userID)
		},
		"save hours": func(f *fixture, _, _ Entry) error { _, err := f.setDailyMinutes(ptr(60)); return err },
		"save reset": func(f *fixture, _, _ Entry) error { _, err := f.setReset(false, 2, false); return err },
		"save keep":  func(f *fixture, _, _ Entry) error { _, err := f.setReset(true, 2, true); return err },
		"revisions":  func(f *fixture, _, _ Entry) error { return f.setRevisions(tf.bfs, false) },
		"skip":       func(f *fixture, g, _ Entry) error { _, err := f.skip(g.ID); return err },
		"order":      func(f *fixture, _, _ Entry) error { _, _, err := f.order(); return err },
	}
	for setName, setting := range carrying {
		for name, op := range ops {
			t.Run(setName+"/"+name, func(t *testing.T) {
				f := newFixture(tf.items())
				f.gen.answer(modelOutput(genGroup{Label: "DP", Entries: []genEntry{existing(tf.dp, "Dynamic programming", 45)}}))
				g := f.storeGenerated(f.daysAgo(1), []Group{{Label: "Graphs", Entries: []Entry{itemEntry(tf.bfs, "x")}}}, tf.bfs)
				c := f.storeCustom(f.daysAgo(1), []Entry{itemEntry(tf.bfs, "x")}, tf.bfs)
				setting(f)

				if err := op(f, g.Groups[0].Entries[0], c.Entries[0]); err != nil {
					t.Fatalf("%s: %v", name, err)
				}

				if p, ok := f.store.stored(f.key()); ok && (name != "plan my day" || p.Source == g.Source && p.PlanStateHash == g.PlanStateHash) {
					t.Fatalf("%s stored a generated plan carried from yesterday", name)
				}
				if mine, ok := f.store.custom[f.key()]; ok && (name != "add" || len(mine.Entries) != 1) {
					t.Fatalf("%s carried the custom plan: %+v", name, mine.Entries)
				}
				if len(f.store.carried[f.key()]) != 0 {
					t.Fatalf("%s carried ticks onto today", name)
				}
			})
		}
	}
}
