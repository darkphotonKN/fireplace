package entitlements

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// clock is a settable now for the ledger's UTC day.
type clock struct{ t time.Time }

func (c *clock) now() time.Time { return c.t }

func countOn(t *testing.T, db *sqlx.DB, user uuid.UUID, a Allowance, day string) int {
	t.Helper()
	var n int
	err := db.Get(&n, `SELECT COALESCE(SUM(count), 0) FROM ai_allowance_usage
		WHERE user_id = $1 AND allowance = $2 AND day = $3`, user, a, day)
	if err != nil {
		t.Fatalf("read count: %v", err)
	}
	return n
}

// FS-Y3QMN R17: a reservation counts one while count < limit and refuses at
// the limit; an unlimited or zero limit writes nothing; a new UTC day starts
// over at 1.
func TestIntegrationAllowanceStore_ReserveStopsAtTheLimit(t *testing.T) {
	db := openTestDB(t)
	c := &clock{time.Date(2026, 12, 12, 23, 59, 0, 0, time.UTC)}
	store := NewAllowanceStore(db, c.now)
	ctx := context.Background()
	user := seedUser(t, db, Guest)
	two := Limit{Max: 2}

	for i := 1; i <= 2; i++ {
		if _, ok, err := store.Reserve(ctx, user, DayPlanGenerations, two); err != nil || !ok {
			t.Fatalf("reserve %d: ok %v, %v; want reserved", i, ok, err)
		}
	}
	if _, ok, err := store.Reserve(ctx, user, DayPlanGenerations, two); err != nil || ok {
		t.Fatalf("reserve 3 of 2: ok %v, %v; want refused", ok, err)
	}
	if got := countOn(t, db, user, DayPlanGenerations, "2026-12-12"); got != 2 {
		t.Errorf("count = %d, want 2", got)
	}

	// Another allowance is its own count.
	if _, ok, _ := store.Reserve(ctx, user, CustomDayPlanGenerations, two); !ok {
		t.Error("custom day plan reservation refused by the day plan's count")
	}

	// 00:00 UTC: the next day starts at 1.
	c.t = time.Date(2026, 12, 13, 0, 0, 0, 0, time.UTC)
	if _, ok, err := store.Reserve(ctx, user, DayPlanGenerations, two); err != nil || !ok {
		t.Fatalf("reserve on a new day: ok %v, %v", ok, err)
	}
	if got := countOn(t, db, user, DayPlanGenerations, "2026-12-13"); got != 1 {
		t.Errorf("new day count = %d, want 1", got)
	}

	// Unlimited and zero write nothing; zero refuses.
	other := seedUser(t, db, "")
	if _, ok, err := store.Reserve(ctx, other, DayPlanGenerations, Limit{Unlimited: true}); err != nil || !ok {
		t.Errorf("unlimited: ok %v, %v; want reserved", ok, err)
	}
	if _, ok, err := store.Reserve(ctx, other, DayPlanGenerations, Limit{Max: 0}); err != nil || ok {
		t.Errorf("limit 0: ok %v, %v; want refused", ok, err)
	}
	if got := countOn(t, db, other, DayPlanGenerations, "2026-12-13"); got != 0 {
		t.Errorf("unlimited and zero wrote count %d, want no row", got)
	}
}

// FS-Y3QMN R17: the reservation is one statement, so two reserves racing for
// the last one of the day can't both win.
func TestIntegrationAllowanceStore_ConcurrentReservesAtTheLastOne(t *testing.T) {
	db := openTestDB(t)
	store := NewAllowanceStore(db, nil)
	ctx := context.Background()

	for round := 0; round < 10; round++ {
		user := seedUser(t, db, Guest)
		if _, ok, err := store.Reserve(ctx, user, DayPlanGenerations, Limit{Max: 2}); err != nil || !ok {
			t.Fatalf("first reserve: %v, %v", ok, err)
		}
		var wg sync.WaitGroup
		results := make(chan bool, 2)
		for i := 0; i < 2; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				_, ok, err := store.Reserve(ctx, user, DayPlanGenerations, Limit{Max: 2})
				if err != nil {
					t.Errorf("reserve: %v", err)
				}
				results <- ok
			}()
		}
		wg.Wait()
		close(results)
		won := 0
		for ok := range results {
			if ok {
				won++
			}
		}
		if won != 1 {
			t.Fatalf("round %d: %d of 2 concurrent reserves at 1 of 2 won, want exactly 1", round, won)
		}
	}
}

// FS-Y3QMN R18: a give-back returns one to the reservation's own day, even
// after midnight, never below 0; an uncounted reservation gives nothing back.
func TestIntegrationAllowanceStore_GiveBack(t *testing.T) {
	db := openTestDB(t)
	c := &clock{time.Date(2026, 12, 12, 23, 59, 0, 0, time.UTC)}
	store := NewAllowanceStore(db, c.now)
	ctx := context.Background()
	user := seedUser(t, db, Guest)

	r, ok, err := store.Reserve(ctx, user, DayPlanGenerations, Limit{Max: 2})
	if err != nil || !ok {
		t.Fatalf("reserve: %v, %v", ok, err)
	}
	c.t = c.t.Add(2 * time.Minute) // the day rolls over before the give-back
	if err := store.GiveBack(ctx, r); err != nil {
		t.Fatalf("give back: %v", err)
	}
	if err := store.GiveBack(ctx, r); err != nil { // a second one floors at 0
		t.Fatalf("second give back: %v", err)
	}
	if got := countOn(t, db, user, DayPlanGenerations, "2026-12-12"); got != 0 {
		t.Errorf("reservation day count = %d, want 0", got)
	}

	unlimited, _, _ := store.Reserve(ctx, user, DayPlanGenerations, Limit{Unlimited: true})
	if err := store.GiveBack(ctx, unlimited); err != nil {
		t.Errorf("give back of an uncounted reservation: %v", err)
	}
}

// FS-Y3QMN R27 (read by slice 3): today's usage lists every allowance, with
// 0 for one not used today, and nothing from other days.
func TestIntegrationAllowanceStore_UsageToday(t *testing.T) {
	db := openTestDB(t)
	c := &clock{time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)}
	store := NewAllowanceStore(db, c.now)
	ctx := context.Background()
	user := seedUser(t, db, Guest)
	two := Limit{Max: 2}

	store.Reserve(ctx, user, DayPlanGenerations, two) // yesterday
	c.t = c.t.Add(24 * time.Hour)
	store.Reserve(ctx, user, DayPlanGenerations, two)

	got, err := store.UsageToday(ctx, user)
	if err != nil {
		t.Fatalf("UsageToday: %v", err)
	}
	want := map[Allowance]int{DayPlanGenerations: 1, CustomDayPlanGenerations: 0}
	if len(got) != len(want) || got[DayPlanGenerations] != 1 || got[CustomDayPlanGenerations] != 0 {
		t.Errorf("usage = %v, want %v", got, want)
	}
}

// FS-Y3QMN R17, R10: an operation's allowance is counted against the caller's
// role's limit from the policy: a guest's third planMyDay of the day is
// refused, and a member (unlimited) writes no ledger row.
func TestIntegrationRoleAllowances_ReserveByTheCallersRole(t *testing.T) {
	db := openTestDB(t)
	policy, err := LoadPolicy() // the shipped defaults: guest 2, member unlimited
	if err != nil {
		t.Fatal(err)
	}
	store := NewAllowanceStore(db, nil)
	allowances := NewRoleAllowances(policy, NewRoleRepository(db), store)
	ctx := context.Background()
	today := time.Now().UTC().Format(dayLayout)

	guest := seedUser(t, db, Guest)
	for i := 1; i <= 2; i++ {
		if _, ok, err := allowances.Reserve(ctx, guest, "planMyDay"); err != nil || !ok {
			t.Fatalf("guest reserve %d: ok %v, %v", i, ok, err)
		}
	}
	if _, ok, err := allowances.Reserve(ctx, guest, "planMyDay"); err != nil || ok {
		t.Fatalf("guest reserve 3 of 2: ok %v, %v; want refused", ok, err)
	}
	r, ok, err := allowances.Reserve(ctx, guest, "orderCustomDayPlan")
	if err != nil || !ok {
		t.Fatalf("guest order reserve: ok %v, %v", ok, err)
	}
	if err := allowances.GiveBack(ctx, r); err != nil {
		t.Fatalf("give back: %v", err)
	}
	if got := countOn(t, db, guest, CustomDayPlanGenerations, today); got != 0 {
		t.Errorf("order count after give-back = %d, want 0", got)
	}

	member := seedUser(t, db, Member)
	for i := 1; i <= 3; i++ {
		if _, ok, err := allowances.Reserve(ctx, member, "planMyDay"); err != nil || !ok {
			t.Fatalf("member reserve %d: ok %v, %v", i, ok, err)
		}
	}
	var rows int
	if err := db.Get(&rows, `SELECT count(*) FROM ai_allowance_usage WHERE user_id = $1`, member); err != nil {
		t.Fatal(err)
	}
	if rows != 0 {
		t.Errorf("member has %d ledger rows, want none", rows)
	}

	if _, _, err := allowances.Reserve(ctx, uuid.New(), "planMyDay"); err == nil {
		t.Error("reserve for a user with no row succeeded")
	}
}

// FS-Y3QMN R10, R17: an operation id the catalog counts no allowance for is
// an error, not a free pass, so a misspelt or renamed id can't let a limited
// role through uncounted (the handler turns it into 503). Nothing is read or
// written.
func TestRoleAllowances_Reserve_UnknownOperationIsAnError(t *testing.T) {
	roles := &countingRoles{role: Guest}
	allowances := NewRoleAllowances(fakePolicy{}, roles, NewAllowanceStore(nil, nil))

	_, ok, err := allowances.Reserve(context.Background(), uuid.New(), "planMyDya")

	if err == nil || ok {
		t.Fatalf("reserve for an uncounted operation: ok %v, err %v; want an error", ok, err)
	}
	if roles.reads != 0 {
		t.Errorf("role reads = %d, want 0", roles.reads)
	}
}
