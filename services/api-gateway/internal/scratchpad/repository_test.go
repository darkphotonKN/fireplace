package scratchpad

import (
	"context"
	"errors"
	"fmt"
	"os"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// The compare-and-set is SQL, so it is proven against the local gateway
// database (docker compose up postgres, migrated). Skipped under -short or
// when the database is unreachable.

func env(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func openTestDB(t *testing.T) *sqlx.DB {
	t.Helper()
	if testing.Short() {
		t.Skip("needs the gateway database; run without -short")
	}
	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		env("DB_HOST", "localhost"), env("DB_PORT", "5500"),
		env("DB_USER", "fireplace_gateway_app"), env("DB_PASSWORD", "app"),
		env("DB_NAME", "fireplace_gateway"),
	)
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("gateway database unreachable (%v)", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// newPlan is a plan id with its row cleaned up after the test. No plan row is
// needed: plan_id has no FK (R19).
func newPlan(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	t.Cleanup(func() { db.Exec(`DELETE FROM plan_scratchpads WHERE plan_id = $1`, id) })
	return id
}

func stored(t *testing.T, db *sqlx.DB, planID uuid.UUID) (string, int64, int) {
	t.Helper()
	var rows []struct {
		Text    string `db:"text"`
		Version int64  `db:"version"`
	}
	if err := db.Select(&rows, `SELECT text, version FROM plan_scratchpads WHERE plan_id = $1`, planID); err != nil {
		t.Fatalf("select: %v", err)
	}
	if len(rows) == 0 {
		return "", 0, 0
	}
	return rows[0].Text, rows[0].Version, len(rows)
}

// R20, R22, R23: no row reads as absent; a save from 0 creates version 1; a
// save from the current version bumps it and sets updated_at; the same text at
// the current version answers the row unchanged; a stale version, lower,
// higher or 0 with a row, is ErrVersionConflict and writes nothing.
func TestIntegrationRepository_CompareAndSet(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	planID := newPlan(t, db)

	if _, ok, err := repo.Get(ctx, planID); err != nil || ok {
		t.Fatalf("Get with no row = ok %v, err %v; want absent", ok, err)
	}

	first, err := repo.Save(ctx, planID, "  first\n", 0)
	if err != nil || first.Version != 1 || first.Text != "  first\n" || first.UpdatedAt == nil {
		t.Fatalf("Save from 0 = %+v, %v; want the text at version 1", first, err)
	}
	second, err := repo.Save(ctx, planID, "second", 1)
	if err != nil || second.Version != 2 || second.UpdatedAt.Before(*first.UpdatedAt) {
		t.Fatalf("Save from 1 = %+v, %v; want version 2", second, err)
	}
	same, err := repo.Save(ctx, planID, "second", 2)
	if err != nil || same.Version != 2 || !same.UpdatedAt.Equal(*second.UpdatedAt) {
		t.Fatalf("unchanged Save = %+v, %v; want version 2 and updated_at kept", same, err)
	}

	for _, stale := range []int64{0, 1, 3} {
		if _, err := repo.Save(ctx, planID, "stale", stale); !errors.Is(err, ErrVersionConflict) {
			t.Fatalf("Save from %d = %v, want ErrVersionConflict", stale, err)
		}
	}
	if text, v, n := stored(t, db, planID); text != "second" || v != 2 || n != 1 {
		t.Fatalf("stored %q at %d in %d rows, want second at 2 in one row", text, v, n)
	}

	got, ok, err := repo.Get(ctx, planID)
	if err != nil || !ok || got.Text != "second" || got.Version != 2 || got.UpdatedAt == nil {
		t.Fatalf("Get = %+v, ok %v, err %v", got, ok, err)
	}
}

// R22: the compare and the write are one statement, so two saves from the same
// version can't both win, whether they insert the first row or update one.
func TestIntegrationRepository_ConcurrentSavesOneWins(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()

	for _, from := range []int64{0, 1} {
		t.Run(fmt.Sprintf("from %d", from), func(t *testing.T) {
			planID := newPlan(t, db)
			if from == 1 {
				if _, err := repo.Save(ctx, planID, "seed", 0); err != nil {
					t.Fatalf("seed: %v", err)
				}
			}

			const racers = 8
			var wg sync.WaitGroup
			errs := make([]error, racers)
			start := make(chan struct{})
			for i := range racers {
				wg.Add(1)
				go func() {
					defer wg.Done()
					<-start
					_, errs[i] = repo.Save(ctx, planID, fmt.Sprintf("racer %d", i), from)
				}()
			}
			close(start)
			wg.Wait()

			won := 0
			for _, err := range errs {
				switch {
				case err == nil:
					won++
				case !errors.Is(err, ErrVersionConflict):
					t.Fatalf("a losing save answered %v, want ErrVersionConflict", err)
				}
			}
			if won != 1 {
				t.Fatalf("%d saves from version %d won, want exactly 1", won, from)
			}
			if _, v, n := stored(t, db, planID); v != from+1 || n != 1 {
				t.Fatalf("stored version %d in %d rows, want %d in one row", v, n, from+1)
			}
		})
	}
}
