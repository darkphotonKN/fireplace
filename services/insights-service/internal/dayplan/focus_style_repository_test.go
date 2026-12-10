package dayplan

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// The focus style's storage (day_plan_focus_styles) against the insights test
// database (FS-BQ6GA R23): one row per user, no plan in the key. Skipped as
// openTestDB skips, and when the table has not been migrated there.

func openFocusStyleDB(t *testing.T) *sqlx.DB {
	t.Helper()
	db := openTestDB(t)
	var exists bool
	if err := db.Get(&exists, `SELECT to_regclass('public.day_plan_focus_styles') IS NOT NULL`); err != nil || !exists {
		t.Skip("day_plan_focus_styles not migrated in the test database")
	}
	return db
}

// focusStyleUser is a fresh user id whose focus style row is removed after the
// test.
func focusStyleUser(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	userID := uuid.New()
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM day_plan_focus_styles WHERE user_id = $1`, userID); err != nil {
			t.Errorf("cleanup day_plan_focus_styles: %v", err)
		}
	})
	return userID
}

func TestFocusStyleRepositoryIntegration_NeverSavedIsPathThenEachSaveReplacesTheLast(t *testing.T) {
	db := openFocusStyleDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	userID := focusStyleUser(t, db)

	got, err := repo.FocusStyle(ctx, userID)
	if err != nil || got != DefaultFocusStyle {
		t.Fatalf("never saved = %q, %v; want %q", got, err, DefaultFocusStyle)
	}

	for _, want := range []FocusStyle{FocusStyleDeck, FocusStyleSpotlight, FocusStyleUpNext, FocusStylePath} {
		saved, err := repo.SaveFocusStyle(ctx, userID, want)
		if err != nil || saved != want {
			t.Fatalf("SaveFocusStyle(%q) = %q, %v", want, saved, err)
		}
		if read, err := repo.FocusStyle(ctx, userID); err != nil || read != want {
			t.Fatalf("read after saving %q = %q, %v", want, read, err)
		}
	}
	var rows int
	if err := db.Get(&rows, `SELECT COUNT(*) FROM day_plan_focus_styles WHERE user_id = $1`, userID); err != nil || rows != 1 {
		t.Fatalf("rows for the user = %d, %v; want one", rows, err)
	}
}

func TestFocusStyleRepositoryIntegration_EachUserHasTheirOwn(t *testing.T) {
	db := openFocusStyleDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	owner, member := focusStyleUser(t, db), focusStyleUser(t, db)

	if _, err := repo.SaveFocusStyle(ctx, owner, FocusStyleDeck); err != nil {
		t.Fatal(err)
	}

	if got, err := repo.FocusStyle(ctx, member); err != nil || got != DefaultFocusStyle {
		t.Fatalf("another user's style = %q, %v; want untouched by the save", got, err)
	}
}

// The table's CHECK refuses what the service would: a style outside the four
// never reaches a row, whoever writes it.
func TestFocusStyleRepositoryIntegration_TheTableRefusesAnUnknownStyle(t *testing.T) {
	db := openFocusStyleDB(t)
	userID := focusStyleUser(t, db)

	if _, err := NewRepository(db).SaveFocusStyle(context.Background(), userID, "cards"); err == nil {
		t.Fatal("saved an unknown style")
	}
}
