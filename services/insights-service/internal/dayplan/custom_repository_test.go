package dayplan

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
	"github.com/lib/pq"
)

// Custom day plans (FS-QVWTD) against the insights test database, as the rest
// of the repository is proven. Skipped as openTestDB skips.

// customEntry is an add of item, as the service builds it.
func customEntry(item uuid.UUID, text string) Entry {
	return Entry{ID: uuid.New(), Kind: EntryExistingItem, ItemID: &item, Text: text}
}

func TestRepositoryIntegration_AKeyHoldsAGeneratedAndACustomPlanSideBySide(t *testing.T) {
	db := openTickDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	generated := testPlan(key, "Graphs")
	if _, won, err := repo.Save(ctx, generated, DrawRef{}); err != nil || !won {
		t.Fatalf("Save: won %v err %v", won, err)
	}
	item := uuid.New()

	custom, err := repo.AddCustomEntry(ctx, key, customEntry(item, "Solve 3 BFS problems"))

	if err != nil {
		t.Fatalf("AddCustomEntry: %v", err)
	}
	if !custom.Planned || len(custom.Entries) != 1 || custom.DrawID == generated.DrawID {
		t.Fatalf("custom = %+v, want one entry under its own draw", custom)
	}
	found, ok, err := repo.Find(ctx, key)
	if err != nil || !ok {
		t.Fatalf("Find: ok %v err %v", ok, err)
	}
	assertSamePlan(t, found, generated)
	again, ok, err := repo.FindCustom(ctx, key)
	if err != nil || !ok || again.DrawID != custom.DrawID || len(again.Entries) != 1 {
		t.Fatalf("FindCustom = %+v ok %v err %v", again, ok, err)
	}
}

func TestRepositoryIntegration_AddsAppendInOrderOnceEachUpToTheCap(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	if _, ok, err := repo.FindCustom(ctx, key); err != nil || ok {
		t.Fatalf("FindCustom before any add: ok %v err %v, want nothing stored", ok, err)
	}
	parent, items := uuid.New(), make([]uuid.UUID, MaxCustomEntries)
	for i := range items {
		items[i] = uuid.New()
		e := customEntry(items[i], fmt.Sprintf("Step %d", i))
		if i == 0 {
			e.ParentItemID, e.Revision = &parent, ptr(2)
		}
		if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
			t.Fatalf("add %d: %v", i, err)
		}
	}

	// Already in the plan: unchanged, even at the cap.
	p, err := repo.AddCustomEntry(ctx, key, customEntry(items[3], "Step 3 again"))
	if err != nil || len(p.Entries) != MaxCustomEntries {
		t.Fatalf("re-add at the cap = %d entries, err %v; want the plan unchanged", len(p.Entries), err)
	}
	for i, e := range p.Entries {
		if *e.ItemID != items[i] || e.Text != fmt.Sprintf("Step %d", i) || e.Kind != EntryExistingItem ||
			e.Reason != "" || e.Minutes != nil || e.Ticked {
			t.Fatalf("entry %d = %+v, want item %s in add order with no reason and no minutes", i, e, items[i])
		}
	}
	if first := p.Entries[0]; !eq(first.ParentItemID, &parent) || !eq(first.Revision, ptr(2)) {
		t.Fatalf("first entry = %+v, want its parent and revision kept", first)
	}

	if _, err := repo.AddCustomEntry(ctx, key, customEntry(uuid.New(), "One too many")); !errors.Is(err, ErrCustomDayPlanFull) {
		t.Fatalf("21st add = %v, want ErrCustomDayPlanFull", err)
	}
}

func TestRepositoryIntegration_ConcurrentAddsNeverPassTheCapNorStoreAnItemTwice(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)

	// Twenty-one distinct items and five adds of one more, all at once, on a
	// key with no plan yet.
	same := uuid.New()
	var adds []Entry
	for range MaxCustomEntries + 1 {
		adds = append(adds, customEntry(uuid.New(), "Distinct"))
	}
	for range 5 {
		adds = append(adds, customEntry(same, "Same"))
	}
	errs := make([]error, len(adds))
	var wg sync.WaitGroup
	for i, e := range adds {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = repo.AddCustomEntry(ctx, key, e)
		}()
	}
	wg.Wait()

	for i, err := range errs {
		if err != nil && !errors.Is(err, ErrCustomDayPlanFull) {
			t.Fatalf("add %d: %v", i, err)
		}
	}
	var plans, entries, sameEntries int
	if err := db.Get(&plans, `SELECT count(*) FROM day_plans WHERE plan_id = $1 AND kind = 'custom'`, key.PlanID); err != nil || plans != 1 {
		t.Fatalf("custom plans = %d (%v), want 1", plans, err)
	}
	p, _, err := repo.FindCustom(ctx, key)
	if err != nil {
		t.Fatal(err)
	}
	entries = len(p.Entries)
	for i, e := range p.Entries {
		if *e.ItemID == same {
			sameEntries++
		}
		if e.ID == uuid.Nil || i != indexOf(p.Entries, e.ID) {
			t.Fatalf("entries out of order: %+v", p.Entries)
		}
	}
	if entries != MaxCustomEntries || sameEntries > 1 {
		t.Fatalf("entries = %d with the repeated item %d times, want %d and at most once", entries, sameEntries, MaxCustomEntries)
	}
}

func indexOf(entries []Entry, id uuid.UUID) int {
	for i, e := range entries {
		if e.ID == id {
			return i
		}
	}
	return -1
}

func TestRepositoryIntegration_RemoveClosesTheGapAndLeavesTheTick(t *testing.T) {
	db := openTickDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	var added []Entry
	for i := range 4 {
		e := customEntry(uuid.New(), fmt.Sprintf("Step %d", i))
		if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
			t.Fatal(err)
		}
		added = append(added, e)
	}
	gone := added[1]
	p, _, _ := repo.FindCustom(ctx, key)
	if _, _, err := repo.Tick(ctx, Tick{Key: key, ItemID: *gone.ItemID, EntryID: gone.ID, DrawID: p.DrawID}); err != nil {
		t.Fatal(err)
	}

	removed, err := repo.RemoveCustomEntry(ctx, key, gone.ID)

	if err != nil || !removed {
		t.Fatalf("RemoveCustomEntry = %v, %v; want removed", removed, err)
	}
	var positions []int
	if err := db.Select(&positions, `SELECT position FROM day_plan_entries WHERE draw_id = $1 ORDER BY position`, p.DrawID); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(positions) != "[0 1 2]" {
		t.Fatalf("positions = %v, want the gap closed", positions)
	}
	got, ok, err := repo.FindCustom(ctx, key)
	if err != nil || !ok || len(got.Entries) != 3 || got.Entries[0].ID != added[0].ID || got.Entries[1].ID != added[2].ID || got.Entries[2].ID != added[3].ID {
		t.Fatalf("after remove = %+v ok %v err %v, want the other three in order", got.Entries, ok, err)
	}
	var ticks int
	if err := db.Get(&ticks, `SELECT count(*) FROM day_ticks WHERE plan_id = $1 AND item_id = $2`, key.PlanID, *gone.ItemID); err != nil || ticks != 1 {
		t.Fatalf("ticks on the removed entry's item = %d (%v), want it kept", ticks, err)
	}
	if again, err := repo.RemoveCustomEntry(ctx, key, gone.ID); err != nil || again {
		t.Fatalf("second remove = %v, %v; want nothing removed", again, err)
	}
	// Emptied, the plan stays planned (S3), and the next add still appends.
	for _, e := range got.Entries {
		if _, err := repo.RemoveCustomEntry(ctx, key, e.ID); err != nil {
			t.Fatal(err)
		}
	}
	if empty, ok, err := repo.FindCustom(ctx, key); err != nil || !ok || len(empty.Entries) != 0 || empty.DrawID != p.DrawID {
		t.Fatalf("emptied plan = %+v ok %v err %v, want it stored with no entries", empty, ok, err)
	}
	if again, err := repo.AddCustomEntry(ctx, key, customEntry(uuid.New(), "Again")); err != nil || len(again.Entries) != 1 {
		t.Fatalf("add after emptying = %+v, %v", again, err)
	}
}

// FS-9UZD3 R12: a generated plan's remove deletes the entry from the current
// draw and closes the gap across groups; a group left with no entries is not
// read. The row's draw id and tick version and the item's day tick stay. A
// custom entry, a replaced draw's entry or another key's is not removed.
func TestRepositoryIntegration_RemoveEntryFromTheGeneratedPlanClosesTheGapAndDropsAnEmptyGroup(t *testing.T) {
	db := openTickDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	generated := testPlan(key, "Graphs")
	if _, won, err := repo.Save(ctx, generated, DrawRef{}); err != nil || !won {
		t.Fatalf("Save: won %v err %v", won, err)
	}
	first, second := generated.Groups[0].Entries[0], generated.Groups[0].Entries[1]
	newStep := generated.Groups[1].Entries[0]
	if _, _, err := repo.Tick(ctx, Tick{Key: key, ItemID: *first.ItemID, EntryID: first.ID, DrawID: generated.DrawID}); err != nil {
		t.Fatal(err)
	}
	custom := customEntry(uuid.New(), "Step")
	if _, err := repo.AddCustomEntry(ctx, key, custom); err != nil {
		t.Fatal(err)
	}
	before, _, _ := repo.Find(ctx, key)

	removed, err := repo.RemoveEntry(ctx, key, first.ID)

	if err != nil || !removed {
		t.Fatalf("RemoveEntry = %v, %v; want removed", removed, err)
	}
	var positions []int
	if err := db.Select(&positions, `SELECT position FROM day_plan_entries WHERE draw_id = $1 ORDER BY position`, generated.DrawID); err != nil {
		t.Fatal(err)
	}
	if fmt.Sprint(positions) != "[0 1]" {
		t.Fatalf("positions = %v, want the gap closed", positions)
	}
	got, ok, err := repo.Find(ctx, key)
	if err != nil || !ok || len(got.Groups) != 2 || len(got.Groups[0].Entries) != 1 || got.Groups[0].Entries[0].ID != second.ID ||
		got.Groups[1].Entries[0].ID != newStep.ID {
		t.Fatalf("after remove = %+v ok %v err %v, want the other two in their groups", got.Groups, ok, err)
	}
	if got.DrawID != before.DrawID || got.TickVersion != before.TickVersion {
		t.Fatalf("ref %+v -> %+v, want unmoved", before.Ref(), got.Ref())
	}
	var ticks int
	if err := db.Get(&ticks, `SELECT count(*) FROM day_ticks WHERE plan_id = $1 AND item_id = $2`, key.PlanID, *first.ItemID); err != nil || ticks != 1 {
		t.Fatalf("ticks on the removed entry's item = %d (%v), want it kept", ticks, err)
	}

	// The group's last entry goes: the group is not read, and the plan stays.
	if removed, err := repo.RemoveEntry(ctx, key, second.ID); err != nil || !removed {
		t.Fatalf("remove second = %v, %v", removed, err)
	}
	got, ok, err = repo.Find(ctx, key)
	if err != nil || !ok || len(got.Groups) != 1 || got.Groups[0].Label != "Dynamic programming" || got.Groups[0].Entries[0].ID != newStep.ID {
		t.Fatalf("after emptying Graphs = %+v ok %v err %v, want only Dynamic programming", got.Groups, ok, err)
	}

	for name, entryID := range map[string]uuid.UUID{
		"already removed": first.ID,
		"a custom entry":  custom.ID,
		"an unknown one":  uuid.New(),
	} {
		if removed, err := repo.RemoveEntry(ctx, key, entryID); err != nil || removed {
			t.Fatalf("%s: removed %v err %v, want nothing removed", name, removed, err)
		}
	}
	if c, _, _ := repo.FindCustom(ctx, key); len(c.Entries) != 1 {
		t.Fatalf("custom plan = %+v, want its entry kept", c.Entries)
	}
	other := key
	other.UserID = uuid.New()
	if removed, err := repo.RemoveEntry(ctx, other, newStep.ID); err != nil || removed {
		t.Fatalf("another key: removed %v err %v, want nothing removed", removed, err)
	}

	// A redraw replaces the draw: the old draw's entry is no longer removable.
	redraw := testPlan(key, "Again")
	if _, won, err := repo.Save(ctx, redraw, got.Ref()); err != nil || !won {
		t.Fatalf("redraw: won %v err %v", won, err)
	}
	if removed, err := repo.RemoveEntry(ctx, key, newStep.ID); err != nil || removed {
		t.Fatalf("replaced draw: removed %v err %v, want nothing removed", removed, err)
	}
}

func TestRepositoryIntegration_FindCustomByEntryFindsOnlyTheUsersCustomEntries(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	generated := testPlan(key, "Graphs")
	if _, _, err := repo.Save(ctx, generated, DrawRef{}); err != nil {
		t.Fatal(err)
	}
	e := customEntry(uuid.New(), "Step")
	if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
		t.Fatal(err)
	}

	if got, ok, err := repo.FindCustomByEntry(ctx, e.ID, key.UserID); err != nil || !ok || got != key {
		t.Fatalf("FindCustomByEntry = %+v ok %v err %v, want the key", got, ok, err)
	}
	for name, find := range map[string]func() (guided.DayKey, bool, error){
		"another user's": func() (guided.DayKey, bool, error) { return repo.FindCustomByEntry(ctx, e.ID, uuid.New()) },
		"a generated entry": func() (guided.DayKey, bool, error) {
			return repo.FindCustomByEntry(ctx, generated.Groups[0].Entries[0].ID, key.UserID)
		},
		"an unknown entry": func() (guided.DayKey, bool, error) { return repo.FindCustomByEntry(ctx, uuid.New(), key.UserID) },
	} {
		if _, ok, err := find(); err != nil || ok {
			t.Fatalf("%s: ok %v err %v, want not found", name, ok, err)
		}
	}
	// Removing through another key, or a generated entry, removes nothing.
	if removed, err := repo.RemoveCustomEntry(ctx, key, generated.Groups[0].Entries[0].ID); err != nil || removed {
		t.Fatalf("remove of a generated entry = %v, %v", removed, err)
	}
}

// A tick through a custom entry is the item's one day tick (FS-QVWTD D8): the
// generated plan's entry for the item reads it, an untick from that entry
// removes it, and it moves both rows' tick_version, so a generated redraw in
// flight loses (R7).
func TestRepositoryIntegration_ATickThroughACustomEntryIsSharedAndMovesBothRows(t *testing.T) {
	db := openTickDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	generated := testPlan(key, "Graphs")
	if _, _, err := repo.Save(ctx, generated, DrawRef{}); err != nil {
		t.Fatal(err)
	}
	shared := generated.Groups[0].Entries[0]
	e := customEntry(*shared.ItemID, shared.Text)
	if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
		t.Fatal(err)
	}

	// The tick goes the way TickEntry sends it: found by entry, custom draw.
	custom, ok, err := repo.FindByEntry(ctx, e.ID, key.UserID)
	if err != nil || !ok || custom.Source != SourceCustom || custom.DrawID == generated.DrawID {
		t.Fatalf("FindByEntry = %+v ok %v err %v, want the custom plan", custom, ok, err)
	}
	if found, ok := custom.entry(e.ID); !ok || found.Reason != "" || found.Kind != EntryExistingItem {
		t.Fatalf("custom entry = %+v ok %v", found, ok)
	}
	started, _, _ := repo.Find(ctx, key)
	if _, _, err := repo.Tick(ctx, Tick{Key: key, ItemID: *e.ItemID, EntryID: e.ID, DrawID: custom.DrawID}); err != nil {
		t.Fatal(err)
	}

	got, _, _ := repo.Find(ctx, key)
	if !got.Groups[0].Entries[0].Ticked {
		t.Fatal("the generated plan's entry for the item does not read the tick")
	}
	if _, won, err := repo.Save(ctx, testPlan(key, "Trees"), started.Ref()); err != nil || won {
		t.Fatalf("redraw across a custom tick = won %v err %v, want lost", won, err)
	}
	var versions []int64
	if err := db.Select(&versions, `SELECT tick_version FROM day_plans WHERE plan_id = $1 ORDER BY kind`, key.PlanID); err != nil || fmt.Sprint(versions) != "[1 1]" {
		t.Fatalf("tick versions = %v (%v), want both rows moved", versions, err)
	}
	if removed, _, err := repo.Untick(ctx, key, *shared.ItemID); err != nil || !removed {
		t.Fatalf("untick from the generated side = %v, %v", removed, err)
	}
	if c, _, _ := repo.FindCustom(ctx, key); c.Entries[0].Ticked {
		t.Fatal("custom entry still ticked after the untick")
	}
}

// Order my day's cap (FS-BQ6GA R12, R14): concurrent spends serialize on the
// custom row and never pass MaxOrders; a return never goes below none; the
// generated row and a key with no custom row are never spent from.
func TestRepositoryIntegration_ConcurrentOrderSpendsNeverPassTheCap(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	if err := repo.SpendOrder(ctx, key); !errors.Is(err, ErrOrderLimitReached) {
		t.Fatalf("spend with no custom plan = %v, want ErrOrderLimitReached", err)
	}
	if _, _, err := repo.Save(ctx, testPlan(key, "Graphs"), DrawRef{}); err != nil {
		t.Fatal(err)
	}
	if _, err := repo.AddCustomEntry(ctx, key, customEntry(uuid.New(), "Step")); err != nil {
		t.Fatal(err)
	}
	if p, _, err := repo.FindCustom(ctx, key); err != nil || p.OrdersRemaining != MaxOrders {
		t.Fatalf("new custom plan: %d left, err %v; want %d", p.OrdersRemaining, err, MaxOrders)
	}

	const tries = MaxOrders + 3
	errs := make([]error, tries)
	var wg sync.WaitGroup
	for i := range tries {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs[i] = repo.SpendOrder(ctx, key)
		}()
	}
	wg.Wait()

	spent := 0
	for i, err := range errs {
		switch {
		case err == nil:
			spent++
		case !errors.Is(err, ErrOrderLimitReached):
			t.Fatalf("spend %d: %v", i, err)
		}
	}
	if spent != MaxOrders {
		t.Fatalf("spends that passed = %d, want %d", spent, MaxOrders)
	}
	var used []int
	if err := db.Select(&used, `SELECT orders_used FROM day_plans WHERE plan_id = $1 ORDER BY kind`, key.PlanID); err != nil ||
		fmt.Sprint(used) != fmt.Sprintf("[%d 0]", MaxOrders) {
		t.Fatalf("orders_used (custom, generated) = %v (%v), want [%d 0]", used, err, MaxOrders)
	}
	if p, _, _ := repo.FindCustom(ctx, key); p.OrdersRemaining != 0 {
		t.Fatalf("at the cap: %d left, want 0", p.OrdersRemaining)
	}
	for range MaxOrders + 2 {
		if err := repo.ReturnOrder(ctx, key); err != nil {
			t.Fatal(err)
		}
	}
	if p, _, _ := repo.FindCustom(ctx, key); p.OrdersRemaining != MaxOrders {
		t.Fatalf("after more returns than spends: %d left, want %d", p.OrdersRemaining, MaxOrders)
	}
}

// skippedAt reads entry's skipped_at.
func skippedAt(t *testing.T, db interface {
	Get(dest any, query string, args ...any) error
}, entry uuid.UUID) *time.Time {
	t.Helper()
	var at *time.Time
	if err := db.Get(&at, `SELECT skipped_at FROM day_plan_entries WHERE id = $1`, entry); err != nil {
		t.Fatalf("read skipped_at of %s: %v", entry, err)
	}
	return at
}

// An order is applied to the plan as it stands when it lands (FS-BQ6GA R7,
// R21): the entries ticked at the read first, then the model's order with its
// whys and no skips, then what was added meanwhile; a removed entry is absent
// and the positions stay dense.
func TestRepositoryIntegration_ApplyOrderLandsOnThePlanAsItStandsThen(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	ticked, a, b, removed := customEntry(uuid.New(), "Ticked"), customEntry(uuid.New(), "A"), customEntry(uuid.New(), "B"), customEntry(uuid.New(), "Removed")
	for _, e := range []Entry{a, ticked, b, removed} {
		if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
			t.Fatal(err)
		}
	}
	// What the order read: ticked was ticked; a, b and removed were called.
	if _, err := db.Exec(`UPDATE day_plan_entries SET reason = 'kept', skipped_at = NOW() WHERE id = $1`, ticked.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE day_plan_entries SET skipped_at = NOW() WHERE id = ANY($1)`, pq.Array([]string{a.ID.String(), b.ID.String()})); err != nil {
		t.Fatal(err)
	}
	// Meanwhile: one added (and skipped), one removed.
	added := customEntry(uuid.New(), "Added")
	if _, err := repo.AddCustomEntry(ctx, key, added); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`UPDATE day_plan_entries SET skipped_at = NOW() WHERE id = $1`, added.ID); err != nil {
		t.Fatal(err)
	}
	if ok, err := repo.RemoveCustomEntry(ctx, key, removed.ID); err != nil || !ok {
		t.Fatalf("remove: %v %v", ok, err)
	}

	err := repo.ApplyOrder(ctx, key, Order{
		First:   []uuid.UUID{ticked.ID},
		Ordered: []OrderedEntry{{b.ID, "Groceries first."}, {removed.ID, "Gone."}, {a.ID, "Then cook."}},
	})

	if err != nil {
		t.Fatalf("ApplyOrder: %v", err)
	}
	p, _, err := repo.FindCustom(ctx, key)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	for _, e := range p.Entries {
		got = append(got, e.Text+":"+e.Reason)
	}
	if want := "[Ticked:kept B:Groceries first. A:Then cook. Added:]"; fmt.Sprint(got) != want {
		t.Fatalf("entries = %v, want %s", got, want)
	}
	var positions []int
	if err := db.Select(&positions, `SELECT position FROM day_plan_entries WHERE draw_id = $1 ORDER BY position`, p.DrawID); err != nil ||
		fmt.Sprint(positions) != "[0 1 2 3]" {
		t.Fatalf("positions = %v (%v), want dense from 0", positions, err)
	}
	if skippedAt(t, db, a.ID) != nil || skippedAt(t, db, b.ID) != nil {
		t.Fatal("an ordered entry keeps its skip, want it cleared")
	}
	if skippedAt(t, db, ticked.ID) == nil || skippedAt(t, db, added.ID) == nil {
		t.Fatal("an entry the order did not order lost its skip, want it untouched")
	}
}

// An ordered entry always carries a why (FS-BQ6GA R6, R7): ApplyOrder refuses
// one whose why is blank rather than store it as "not ordered", which would
// silently keep the entry's old reason and its skip.
func TestRepositoryIntegration_ApplyOrderRefusesABlankWhyAndWritesNothing(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	a, b := customEntry(uuid.New(), "A"), customEntry(uuid.New(), "B")
	for _, e := range []Entry{a, b} {
		if _, err := repo.AddCustomEntry(ctx, key, e); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec(`UPDATE day_plan_entries SET reason = 'old why', skipped_at = NOW() WHERE id = $1`, a.ID); err != nil {
		t.Fatal(err)
	}

	for _, blank := range []string{"", "   "} {
		err := repo.ApplyOrder(ctx, key, Order{Ordered: []OrderedEntry{{b.ID, "Then this."}, {a.ID, blank}}})

		if err == nil {
			t.Fatalf("ApplyOrder with why %q = nil, want an error", blank)
		}
		p, _, err := repo.FindCustom(ctx, key)
		if err != nil {
			t.Fatal(err)
		}
		var got []string
		for _, e := range p.Entries {
			got = append(got, e.Text+":"+e.Reason)
		}
		if want := "[A:old why B:]"; fmt.Sprint(got) != want {
			t.Fatalf("after a refused order with why %q: entries = %v, want %s untouched", blank, got, want)
		}
	}
}
