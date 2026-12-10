package dayplan

import (
	"context"
	"slices"
	"sync"
	"testing"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// The carry forward against the insights test database (FS-KK5FT R9–R14).
// Skipped as openTestDB skips, and when migration 000016 has not run there.

func openCarryDB(t *testing.T) *sqlx.DB {
	t.Helper()
	db := openTestDB(t)
	var exists bool
	if err := db.Get(&exists, `
		SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'day_ticks' AND column_name = 'carried')`); err != nil || !exists {
		t.Skip("day_ticks.carried not migrated in the test database")
	}
	return db
}

// before is key n days earlier.
func before(key guided.DayKey, n int) guided.DayKey {
	key.Date = key.Date.AddDate(0, 0, -n)
	return key
}

// savedPlan stores a generated plan on key, its first entry ticked.
func savedPlan(t *testing.T, repo *Repository, key guided.DayKey, label string) DayPlan {
	t.Helper()
	p := testPlan(key, label)
	if _, won, err := repo.Save(context.Background(), p, DrawRef{}); err != nil || !won {
		t.Fatalf("Save: %v %v", won, err)
	}
	e := p.Groups[0].Entries[0]
	if _, _, err := repo.Tick(context.Background(), Tick{Key: key, ItemID: *e.ItemID, EntryID: e.ID, DrawID: p.DrawID}); err != nil {
		t.Fatal(err)
	}
	return p
}

type storedTick struct {
	EntryID uuid.UUID `db:"entry_id"`
	ItemID  uuid.UUID `db:"item_id"`
	Carried bool      `db:"carried"`
}

func ticksOn(t *testing.T, db *sqlx.DB, key guided.DayKey) []storedTick {
	t.Helper()
	var out []storedTick
	if err := db.Select(&out, `
		SELECT entry_id, item_id, carried FROM day_ticks WHERE user_id = $1 AND plan_id = $2 AND plan_date = $3::date ORDER BY item_id`,
		key.UserID, key.PlanID, key.Date.Format(guided.DateLayout)); err != nil {
		t.Fatal(err)
	}
	return out
}

func TestCarryRepositoryIntegration_CopiesTheLatestEarlierGeneratedPlanAndItsTicks(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	savedPlan(t, repo, before(key, 5), "Older")
	source := savedPlan(t, repo, before(key, 3), "Graphs")
	// A tick on the source date for an item not in the plan is not copied.
	if _, _, err := repo.Tick(ctx, Tick{Key: before(key, 3), ItemID: uuid.New(), EntryID: uuid.New()}); err != nil {
		t.Fatal(err)
	}

	carried, err := repo.CarryForward(ctx, key, KindGenerated, true)
	if err != nil || !carried {
		t.Fatalf("CarryForward = %v, %v; want carried", carried, err)
	}

	got, ok, err := repo.Find(ctx, key)
	if err != nil || !ok {
		t.Fatalf("Find = %v, %v", ok, err)
	}
	if got.Source != source.Source || !got.GeneratedAt.Equal(source.GeneratedAt) || got.PlanStateHash != source.PlanStateHash ||
		got.DrawID == source.DrawID || got.FreeDrawUsed || got.TickVersion != 0 {
		t.Fatalf("row = %+v; want the source's source, time and hash under a new draw, free draw unused, tick version 0", got)
	}
	if len(got.Groups) != len(source.Groups) {
		t.Fatalf("groups = %+v, want the source's", got.Groups)
	}
	for gi, g := range source.Groups {
		if got.Groups[gi].Label != g.Label || len(got.Groups[gi].Entries) != len(g.Entries) {
			t.Fatalf("group %d = %+v, want %+v", gi, got.Groups[gi], g)
		}
		for ei, want := range g.Entries {
			e := got.Groups[gi].Entries[ei]
			fresh := want
			fresh.ID = e.ID
			if e.ID == want.ID || !sameEntry(e, fresh) {
				t.Fatalf("entry %d.%d = %+v; want a verbatim copy of %+v with a fresh id", gi, ei, e, want)
			}
		}
	}
	first := got.Groups[0].Entries[0]
	if !first.Ticked || got.Groups[0].Entries[1].Ticked {
		t.Fatalf("ticks = %v %v; want only the first entry ticked", first.Ticked, got.Groups[0].Entries[1].Ticked)
	}
	ticks := ticksOn(t, db, key)
	if len(ticks) != 1 || ticks[0].EntryID != first.ID || ticks[0].ItemID != *first.ItemID || !ticks[0].Carried {
		t.Fatalf("ticks on the key = %+v; want one carried tick through the copy's entry", ticks)
	}
	var ledger int
	if err := db.Get(&ledger, `SELECT count(*) FROM generations WHERE plan_id = $1`, key.PlanID); err != nil || ledger != 0 {
		t.Fatalf("ledger rows = %d, %v; a carry records nothing", ledger, err)
	}

	// Fresh ids keep FindByEntry to one plan: the copy's entry finds the copy,
	// the source's entry still finds the source.
	if p, ok, err := repo.FindByEntry(ctx, first.ID, key.UserID); err != nil || !ok || p.Key != key {
		t.Fatalf("FindByEntry(copy) = %v %v %v; want the carried plan", p.Key, ok, err)
	}
	if p, ok, err := repo.FindByEntry(ctx, source.Groups[0].Entries[0].ID, key.UserID); err != nil || !ok || p.Key != before(key, 3) {
		t.Fatalf("FindByEntry(source) = %v %v %v; want the source plan", p.Key, ok, err)
	}
}

func TestCarryRepositoryIntegration_CustomCarryKeepsAStoredTickAndMovesTheOtherRow(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	a, b := uuid.New(), uuid.New()
	for _, item := range []uuid.UUID{a, b} {
		if _, err := repo.AddCustomEntry(ctx, before(key, 1), customEntry(item, "step")); err != nil {
			t.Fatal(err)
		}
	}
	src, _, err := repo.FindCustom(ctx, before(key, 1))
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range src.Entries {
		if _, _, err := repo.Tick(ctx, Tick{Key: before(key, 1), ItemID: *e.ItemID, EntryID: e.ID, DrawID: src.DrawID}); err != nil {
			t.Fatal(err)
		}
	}
	generated := testPlan(key, "Today")
	generated.Groups[0].Entries[0].ItemID = &b
	if _, _, err := repo.Save(ctx, generated, DrawRef{}); err != nil {
		t.Fatal(err)
	}
	// b is already ticked today through the generated plan: kept as it is.
	if _, _, err := repo.Tick(ctx, Tick{Key: key, ItemID: b, EntryID: generated.Groups[0].Entries[0].ID, DrawID: generated.DrawID}); err != nil {
		t.Fatal(err)
	}
	beforeCarry, _, _ := repo.Find(ctx, key)

	if carried, err := repo.CarryForward(ctx, key, KindCustom, true); err != nil || !carried {
		t.Fatalf("CarryForward = %v, %v; want carried", carried, err)
	}

	got, ok, err := repo.FindCustom(ctx, key)
	if err != nil || !ok || len(got.Entries) != 2 || got.DrawID == src.DrawID || !got.Entries[0].Ticked || !got.Entries[1].Ticked {
		t.Fatalf("custom = %+v, %v %v; want both entries copied, ticked", got, ok, err)
	}
	for _, tk := range ticksOn(t, db, key) {
		if wantCarried := tk.ItemID == a; tk.Carried != wantCarried {
			t.Fatalf("tick on %s carried %v; want only a's carried, b's kept as ticked today", tk.ItemID, tk.Carried)
		}
	}
	after, _, _ := repo.Find(ctx, key)
	if after.TickVersion <= beforeCarry.TickVersion || after.DrawID != generated.DrawID {
		t.Fatalf("generated tick version %d (was %d) draw %s; want it moved and the plan kept", after.TickVersion, beforeCarry.TickVersion, after.DrawID)
	}
}

// §Change R51: the keep carry is the full carry without ticks: the same row
// and verbatim entries with fresh ids, and no day_ticks row on the key.
func TestCarryRepositoryIntegration_KeepCarryCopiesTheGeneratedPlanWithoutTicks(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	source := savedPlan(t, repo, before(key, 3), "Graphs")

	carried, err := repo.CarryForward(ctx, key, KindGenerated, false)
	if err != nil || !carried {
		t.Fatalf("CarryForward = %v, %v; want carried", carried, err)
	}

	got, ok, err := repo.Find(ctx, key)
	if err != nil || !ok {
		t.Fatalf("Find = %v, %v", ok, err)
	}
	if got.Source != source.Source || !got.GeneratedAt.Equal(source.GeneratedAt) || got.PlanStateHash != source.PlanStateHash ||
		got.DrawID == source.DrawID || got.FreeDrawUsed || got.TickVersion != 0 || len(got.Groups) != len(source.Groups) {
		t.Fatalf("row = %+v; want the source's source, time and hash under a new draw, free draw unused, tick version 0", got)
	}
	for gi, g := range source.Groups {
		for ei, want := range g.Entries {
			e := got.Groups[gi].Entries[ei]
			fresh := want
			fresh.ID = e.ID
			if e.ID == want.ID || !sameEntry(e, fresh) || e.Ticked {
				t.Fatalf("entry %d.%d = %+v; want an unticked verbatim copy of %+v with a fresh id", gi, ei, e, want)
			}
		}
	}
	if ticks := ticksOn(t, db, key); len(ticks) != 0 {
		t.Fatalf("ticks on the key = %+v; the keep carry writes none", ticks)
	}
}

// R51, R52: a keep carry of the custom kind leaves the key's other row's
// tick_version where it was, and an item already ticked on the key's date
// (through that row) reads ticked on the copy.
func TestCarryRepositoryIntegration_KeepCarryLeavesTheOtherRowAndReadsTodaysTicks(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)
	a, b := uuid.New(), uuid.New()
	for _, item := range []uuid.UUID{a, b} {
		if _, err := repo.AddCustomEntry(ctx, before(key, 1), customEntry(item, "step")); err != nil {
			t.Fatal(err)
		}
	}
	src, _, err := repo.FindCustom(ctx, before(key, 1))
	if err != nil {
		t.Fatal(err)
	}
	for _, e := range src.Entries {
		if _, _, err := repo.Tick(ctx, Tick{Key: before(key, 1), ItemID: *e.ItemID, EntryID: e.ID, DrawID: src.DrawID}); err != nil {
			t.Fatal(err)
		}
	}
	generated := testPlan(key, "Today")
	generated.Groups[0].Entries[0].ItemID = &b
	if _, _, err := repo.Save(ctx, generated, DrawRef{}); err != nil {
		t.Fatal(err)
	}
	if _, _, err := repo.Tick(ctx, Tick{Key: key, ItemID: b, EntryID: generated.Groups[0].Entries[0].ID, DrawID: generated.DrawID}); err != nil {
		t.Fatal(err)
	}
	beforeCarry, _, _ := repo.Find(ctx, key)

	if carried, err := repo.CarryForward(ctx, key, KindCustom, false); err != nil || !carried {
		t.Fatalf("CarryForward = %v, %v; want carried", carried, err)
	}

	got, ok, err := repo.FindCustom(ctx, key)
	if err != nil || !ok || len(got.Entries) != 2 || got.DrawID == src.DrawID {
		t.Fatalf("custom = %+v, %v %v; want both entries copied under a new draw", got, ok, err)
	}
	for _, e := range got.Entries {
		if wantTicked := *e.ItemID == b; e.Ticked != wantTicked {
			t.Fatalf("entry on %s ticked %v; want only b's, ticked today", *e.ItemID, e.Ticked)
		}
	}
	if ticks := ticksOn(t, db, key); len(ticks) != 1 || ticks[0].ItemID != b || ticks[0].Carried {
		t.Fatalf("ticks on the key = %+v; want only today's ordinary tick on b", ticks)
	}
	if after, _, _ := repo.Find(ctx, key); after.TickVersion != beforeCarry.TickVersion {
		t.Fatalf("generated tick version %d, was %d; the keep carry never moves it", after.TickVersion, beforeCarry.TickVersion)
	}
}

func TestCarryRepositoryIntegration_NothingEarlierOrAKeyTakenWritesNothing(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	key := testKey(t, db)

	if carried, err := repo.CarryForward(ctx, key, KindGenerated, true); err != nil || carried {
		t.Fatalf("CarryForward with nothing earlier = %v, %v; want nothing", carried, err)
	}
	// A later date is never a source.
	savedPlan(t, repo, guided.DayKey{PlanID: key.PlanID, UserID: key.UserID, Date: key.Date.AddDate(0, 0, 1)}, "Tomorrow")
	if carried, err := repo.CarryForward(ctx, key, KindGenerated, true); err != nil || carried {
		t.Fatalf("CarryForward from a later date = %v, %v; want nothing", carried, err)
	}
	if _, ok, _ := repo.Find(ctx, key); ok {
		t.Fatal("a carry with no earlier plan stored one")
	}

	// An emptied custom plan on the key is a stored plan: never overwritten.
	if _, err := repo.AddCustomEntry(ctx, before(key, 1), customEntry(uuid.New(), "yesterday")); err != nil {
		t.Fatal(err)
	}
	mine, err := repo.AddCustomEntry(ctx, key, customEntry(uuid.New(), "today"))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := repo.RemoveCustomEntry(ctx, key, mine.Entries[0].ID); err != nil {
		t.Fatal(err)
	}
	if carried, err := repo.CarryForward(ctx, key, KindCustom, true); err != nil || carried {
		t.Fatalf("CarryForward onto an emptied custom plan = %v, %v; want nothing", carried, err)
	}
	if got, ok, _ := repo.FindCustom(ctx, key); !ok || got.DrawID != mine.DrawID || len(got.Entries) != 0 {
		t.Fatalf("custom = %+v; want the emptied plan untouched", got)
	}
}

// R13: concurrent reads of one uncarried key store one copy and every one of
// them succeeds. The insert's ON CONFLICT DO NOTHING is the guard: without it
// the losers fail on the key, and without "only the inserter copies" they
// copy the entries and ticks again.
func TestCarryRepositoryIntegration_ConcurrentCarriesOfOneKeyStoreOneCopy(t *testing.T) {
	for _, ticks := range []bool{true, false} {
		t.Run(map[bool]string{true: "full carry", false: "keep carry"}[ticks], func(t *testing.T) {
			concurrentCarriesStoreOneCopy(t, ticks)
		})
	}
}

// concurrentCarriesStoreOneCopy races readers carrying one key, with or
// without ticks: one copy, the source's entry count, and the one tick only
// when ticks are copied.
func concurrentCarriesStoreOneCopy(t *testing.T, ticks bool) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	key := testKey(t, db)
	source := savedPlan(t, repo, before(key, 1), "Graphs")
	sourceEntries := 0
	for _, g := range source.Groups {
		sourceEntries += len(g.Entries)
	}

	const readers = 8
	var start, done sync.WaitGroup
	start.Add(1)
	done.Add(readers)
	carried := make([]bool, readers)
	errs := make([]error, readers)
	for i := range readers {
		go func() {
			defer done.Done()
			start.Wait()
			carried[i], errs[i] = repo.CarryForward(context.Background(), key, KindGenerated, ticks)
		}()
	}
	start.Done()
	done.Wait()

	won := 0
	for i := range readers {
		if errs[i] != nil {
			t.Fatalf("reader %d: %v", i, errs[i])
		}
		if carried[i] {
			won++
		}
	}
	var rows, entries int
	if err := db.Get(&rows, `SELECT count(*) FROM day_plans WHERE plan_id = $1 AND plan_date = $2::date`, key.PlanID, key.Date.Format(guided.DateLayout)); err != nil {
		t.Fatal(err)
	}
	if err := db.Get(&entries, `
		SELECT count(*) FROM day_plan_entries e JOIN day_plans p ON p.id = e.day_plan_id
		WHERE p.plan_id = $1 AND p.plan_date = $2::date`, key.PlanID, key.Date.Format(guided.DateLayout)); err != nil {
		t.Fatal(err)
	}
	wantTicks := 0
	if ticks {
		wantTicks = 1
	}
	if won != 1 || rows != 1 || entries != sourceEntries || len(ticksOn(t, db, key)) != wantTicks {
		t.Fatalf("carried %d times, %d rows, %d entries (source %d), %d ticks; want one copy",
			won, rows, entries, sourceEntries, len(ticksOn(t, db, key)))
	}
}

// The card reads both kinds at once: concurrent carries of a key's two kinds,
// whose entries share ticked items in opposite orders, both succeed and copy
// each shared tick once.
func TestCarryRepositoryIntegration_ConcurrentCarriesOfBothKindsBothSucceed(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	for round := range 5 {
		key := testKey(t, db)
		yesterday := before(key, 1)
		generated := savedPlan(t, repo, yesterday, "Graphs")
		first, second := *generated.Groups[0].Entries[0].ItemID, *generated.Groups[0].Entries[1].ItemID
		if _, _, err := repo.Tick(ctx, Tick{Key: yesterday, ItemID: second, EntryID: generated.Groups[0].Entries[1].ID, DrawID: generated.DrawID}); err != nil {
			t.Fatal(err)
		}
		for _, item := range []uuid.UUID{second, first} {
			if _, err := repo.AddCustomEntry(ctx, yesterday, customEntry(item, "step")); err != nil {
				t.Fatal(err)
			}
		}

		var wg sync.WaitGroup
		errs := make([]error, 2)
		for i, kind := range []Kind{KindGenerated, KindCustom} {
			wg.Add(1)
			go func() {
				defer wg.Done()
				_, errs[i] = repo.CarryForward(context.Background(), key, kind, true)
			}()
		}
		wg.Wait()

		if errs[0] != nil || errs[1] != nil {
			t.Fatalf("round %d: generated %v, custom %v; want both carried", round, errs[0], errs[1])
		}
		if ticks := ticksOn(t, db, key); len(ticks) != 2 || !ticks[0].Carried || !ticks[1].Carried {
			t.Fatalf("round %d: ticks = %+v; want each shared tick carried once", round, ticks)
		}
	}
}

// FS-BQ6GA R22, K1: a carry or keep copy of either kind never copies
// skipped_at; the source's skips stay where they are.
func TestCarryRepositoryIntegration_CopiesStartUnskipped(t *testing.T) {
	db := openCarryDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	for name, ticks := range map[string]bool{"carry": true, "keep": false} {
		t.Run(name, func(t *testing.T) {
			key := testKey(t, db)
			src := before(key, 1)
			p := savedPlan(t, repo, src, "Graphs")
			c, err := repo.AddCustomEntry(ctx, src, customEntry(uuid.New(), "Groceries"))
			if err != nil {
				t.Fatal(err)
			}
			for draw, e := range map[uuid.UUID]uuid.UUID{p.DrawID: p.Groups[0].Entries[0].ID, c.DrawID: c.Entries[0].ID} {
				if _, ok, err := repo.SkipEntry(ctx, src, draw, e); err != nil || !ok {
					t.Fatalf("skip %s: %v %v", e, ok, err)
				}
			}

			for _, kind := range []Kind{KindGenerated, KindCustom} {
				if carried, err := repo.CarryForward(ctx, key, kind, ticks); err != nil || !carried {
					t.Fatalf("CarryForward %s: %v %v", kind, carried, err)
				}
			}

			g, _, _ := repo.Find(ctx, key)
			mine, _, _ := repo.FindCustom(ctx, key)
			entries := slices.Clone(mine.Entries)
			for _, grp := range g.Groups {
				entries = append(entries, grp.Entries...)
			}
			if len(entries) != 4 {
				t.Fatalf("copies = %+v, want the 3 generated and the 1 custom entry", entries)
			}
			for _, e := range entries {
				if e.SkippedAt != nil {
					t.Fatalf("copied entry %+v is skipped, want every copy unskipped", e)
				}
			}
			if skippedAt(t, db, p.Groups[0].Entries[0].ID) == nil || skippedAt(t, db, c.Entries[0].ID) == nil {
				t.Fatal("the source's skips were lost")
			}
		})
	}
}
