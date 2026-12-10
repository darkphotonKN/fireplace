package dayplan

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// The day plan setting's storage against the insights test database (R95).
// Skipped as openTestDB skips, and when day_plan_settings has not been
// migrated there.

func openSettingsDB(t *testing.T) *sqlx.DB {
	t.Helper()
	db := openTestDB(t)
	var exists bool
	if err := db.Get(&exists, `SELECT to_regclass('public.day_plan_settings') IS NOT NULL`); err != nil || !exists {
		t.Skip("day_plan_settings not migrated in the test database")
	}
	return db
}

// settingsPlan is a fresh plan id whose settings rows are removed after the test.
func settingsPlan(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	planID := uuid.New()
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM day_plan_settings WHERE plan_id = $1`, planID); err != nil {
			t.Errorf("cleanup day_plan_settings: %v", err)
		}
	})
	return planID
}

func TestSettingsRepositoryIntegration_NeverSavedThenSavedReplacedAndCleared(t *testing.T) {
	db := openSettingsDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	planID, userID := settingsPlan(t, db), uuid.New()

	got, err := repo.DayPlanSettings(ctx, planID, userID)
	if err != nil || got.Asked || got.DailyMinutes != nil {
		t.Fatalf("never saved = %+v, %v; want not asked, no minutes", got, err)
	}

	for _, want := range []*int{ptr(120), ptr(720), nil, ptr(30)} {
		saved, err := repo.SaveDayPlanSettings(ctx, planID, userID, want)
		if err != nil {
			t.Fatalf("SaveDayPlanSettings(%v): %v", want, err)
		}
		read, err := repo.DayPlanSettings(ctx, planID, userID)
		if err != nil {
			t.Fatal(err)
		}
		for name, s := range map[string]Settings{"saved": saved, "read": read} {
			if !s.Asked || !equalMinutes(s.DailyMinutes, want) {
				t.Fatalf("%s after saving %v = %+v; want asked with those minutes", name, deref(want), s)
			}
		}
	}
}

func TestSettingsRepositoryIntegration_EachMemberOfASharedPlanHasTheirOwn(t *testing.T) {
	db := openSettingsDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	planID, owner, member := settingsPlan(t, db), uuid.New(), uuid.New()

	if _, err := repo.SaveDayPlanSettings(ctx, planID, owner, ptr(180)); err != nil {
		t.Fatal(err)
	}

	got, err := repo.DayPlanSettings(ctx, planID, member)
	if err != nil || got.Asked || got.DailyMinutes != nil {
		t.Fatalf("member's setting = %+v, %v; want untouched by the owner's save", got, err)
	}
}

// The migration's CHECK refuses what R94 does, whoever writes it.
func TestSettingsMigrationIntegration_CheckRefusesOffStepAndOutOfRange(t *testing.T) {
	db := openSettingsDB(t)
	planID := settingsPlan(t, db)

	for _, minutes := range []int{0, 29, 45, 721, 750} {
		if _, err := db.Exec(`INSERT INTO day_plan_settings (plan_id, user_id, daily_minutes) VALUES ($1, $2, $3)`,
			planID, uuid.New(), minutes); err == nil {
			t.Errorf("daily_minutes %d was stored, want the CHECK to refuse it", minutes)
		}
	}
	for _, minutes := range []any{30, 90, 720, nil} {
		if _, err := db.Exec(`INSERT INTO day_plan_settings (plan_id, user_id, daily_minutes) VALUES ($1, $2, $3)`,
			planID, uuid.New(), minutes); err != nil {
			t.Errorf("daily_minutes %v refused: %v", minutes, err)
		}
	}
}

func equalMinutes(a, b *int) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

func deref(m *int) any {
	if m == nil {
		return nil
	}
	return *m
}

// FS-KK5FT R2, §Change R47: the daily reset's storage, keep included, per
// (plan, user), apart from the hours. Skipped when migration 000017 has not
// run.

func openResetDB(t *testing.T) *sqlx.DB {
	t.Helper()
	db := openSettingsDB(t)
	var exists bool
	if err := db.Get(&exists, `
		SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'day_plan_resets' AND column_name = 'keep_entries')`); err != nil || !exists {
		t.Skip("day_plan_resets.keep_entries not migrated in the test database")
	}
	return db
}

// resetPlan is a fresh plan id whose reset and settings rows are removed after the test.
func resetPlan(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	planID := settingsPlan(t, db)
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM day_plan_resets WHERE plan_id = $1`, planID); err != nil {
			t.Errorf("cleanup day_plan_resets: %v", err)
		}
	})
	return planID
}

func TestResetRepositoryIntegration_DefaultThenSavedAndReplacedPerMemberApartFromTheHours(t *testing.T) {
	db := openResetDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	planID, owner, member := resetPlan(t, db), uuid.New(), uuid.New()

	if got, err := repo.DayPlanReset(ctx, planID, owner); err != nil || got != DefaultReset {
		t.Fatalf("never saved = %+v, %v; want the default", got, err)
	}
	for _, want := range []Reset{{Enabled: false, Hour: 4}, {Enabled: true, Hour: 12, Keep: true}, {Enabled: false, Hour: 0, Keep: true}, {Enabled: true, Hour: 3}} {
		saved, err := repo.SaveDayPlanReset(ctx, planID, owner, want)
		if err != nil {
			t.Fatalf("SaveDayPlanReset(%+v): %v", want, err)
		}
		read, err := repo.DayPlanReset(ctx, planID, owner)
		if err != nil || saved != want || read != want {
			t.Fatalf("saved %+v read %+v, %v; want %+v", saved, read, err, want)
		}
	}
	if got, err := repo.DayPlanReset(ctx, planID, member); err != nil || got != DefaultReset {
		t.Fatalf("member's reset = %+v, %v; want untouched by the owner's save", got, err)
	}
	if s, err := repo.DayPlanSettings(ctx, planID, owner); err != nil || s.Asked {
		t.Fatalf("hours = %+v, %v; a reset save must not ask the hours", s, err)
	}
	if _, err := repo.SaveDayPlanSettings(ctx, planID, member, ptr(60)); err != nil {
		t.Fatal(err)
	}
	if got, err := repo.DayPlanReset(ctx, planID, member); err != nil || got != DefaultReset {
		t.Fatalf("member's reset after an hours save = %+v, %v; want the default", got, err)
	}
}

// Migration 000017: a row written without keep_entries, as every row before
// it was, reads keep off.
func TestResetMigrationIntegration_ARowWithoutKeepReadsKeepOff(t *testing.T) {
	db := openResetDB(t)
	planID, userID := resetPlan(t, db), uuid.New()
	if _, err := db.Exec(`INSERT INTO day_plan_resets (plan_id, user_id, enabled, reset_hour) VALUES ($1, $2, true, 5)`, planID, userID); err != nil {
		t.Fatal(err)
	}

	got, err := NewRepository(db).DayPlanReset(context.Background(), planID, userID)

	if err != nil || got != (Reset{Enabled: true, Hour: 5, Keep: false}) {
		t.Fatalf("reset = %+v, %v; want on at 5, keep off", got, err)
	}
}

// The migration's CHECK refuses what ErrResetHourInvalid does, whoever writes it.
func TestResetMigrationIntegration_CheckRefusesAnHourOutsideZeroToTwelve(t *testing.T) {
	db := openResetDB(t)
	planID := resetPlan(t, db)

	for _, hour := range []int{-1, 13, 23, 24} {
		if _, err := db.Exec(`INSERT INTO day_plan_resets (plan_id, user_id, enabled, reset_hour) VALUES ($1, $2, true, $3)`,
			planID, uuid.New(), hour); err == nil {
			t.Errorf("reset_hour %d was stored, want the CHECK to refuse it", hour)
		}
	}
	for _, hour := range []int{0, 6, 12} {
		if _, err := db.Exec(`INSERT INTO day_plan_resets (plan_id, user_id, enabled, reset_hour) VALUES ($1, $2, false, $3)`,
			planID, uuid.New(), hour); err != nil {
			t.Errorf("reset_hour %d refused: %v", hour, err)
		}
	}
}

// Migration 000018 (FS-BQ6GA R23): one focus style per user, and the CHECK
// refuses what is not one of the four, whoever writes it. Skipped when it has
// not run.
func TestFocusStyleMigrationIntegration_OneRowPerUserAndOnlyTheFourStyles(t *testing.T) {
	db := openTestDB(t)
	var migrated bool
	if err := db.Get(&migrated, `SELECT to_regclass('public.day_plan_focus_styles') IS NOT NULL`); err != nil || !migrated {
		t.Skip("day_plan_focus_styles not migrated in the test database")
	}
	var users []uuid.UUID
	insert := func(style string) (uuid.UUID, error) {
		userID := uuid.New()
		users = append(users, userID)
		_, err := db.Exec(`INSERT INTO day_plan_focus_styles (user_id, focus_style) VALUES ($1, $2)`, userID, style)
		return userID, err
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM day_plan_focus_styles WHERE user_id = ANY($1)`, pq.Array(users)); err != nil {
			t.Errorf("cleanup day_plan_focus_styles: %v", err)
		}
	})

	for _, style := range []string{"", "Path", "list", "up-next"} {
		if _, err := insert(style); err == nil {
			t.Errorf("focus_style %q was stored, want the CHECK to refuse it", style)
		}
	}
	for _, style := range []FocusStyle{FocusStyleSpotlight, FocusStyleUpNext, FocusStylePath, FocusStyleDeck} {
		if _, err := insert(string(style)); err != nil {
			t.Errorf("focus_style %q refused: %v", style, err)
		}
	}
	userID, err := insert(string(DefaultFocusStyle))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`INSERT INTO day_plan_focus_styles (user_id, focus_style) VALUES ($1, 'deck')`, userID); err == nil {
		t.Errorf("a second row for one user was stored, want one per user")
	}
}
