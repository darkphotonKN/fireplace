package insights

import (
	"context"
	"errors"
	"fmt"
	"os"
	"reflect"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq" // registers the postgres driver
)

// The video store is proven against the insights test database (postgres-test,
// ADR-0010 §5), connecting as the APP role so the default privileges are proven
// too. Skipped under -short, when the database is unreachable, or when
// plan_video_suggestions has not been migrated there.

func testEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func openVideoStoreTestDB(t *testing.T) *sqlx.DB {
	t.Helper()
	if testing.Short() {
		t.Skip("needs the insights test database; run without -short")
	}
	dsn := fmt.Sprintf(
		"host=%s port=%s user=%s password=%s dbname=%s sslmode=disable",
		testEnv("TEST_DB_HOST", "localhost"), testEnv("TEST_DB_PORT", "6500"),
		testEnv("TEST_DB_USER", "fireplace_insights_app"), testEnv("TEST_DB_PASSWORD", "app"),
		testEnv("TEST_DB_NAME", "fireplace_insights_test"),
	)
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("insights test database unreachable (%v)", err)
	}
	t.Cleanup(func() { db.Close() })

	var exists bool
	if err := db.Get(&exists, `SELECT to_regclass('public.plan_video_suggestions') IS NOT NULL`); err != nil || !exists {
		t.Skip("plan_video_suggestions not migrated in the test database")
	}
	return db
}

func TestVideoStore_SaveReplacesAndGetReturnsTheLastSet(t *testing.T) {
	db := openVideoStoreTestDB(t)
	store := NewVideoStore(db)
	ctx := context.Background()
	planID := uuid.New()
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM plan_video_suggestions WHERE plan_id = $1`, planID); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})

	none, err := store.GetVideos(ctx, planID)
	if err != nil {
		t.Fatal(err)
	}
	if len(none) != 0 {
		t.Fatalf("nothing stored: videos = %v, want none", none)
	}

	first := []Video{{Title: "a", URL: "https://youtu.be/a", Description: "d"}}
	second := []Video{
		{Title: "b", URL: "https://youtu.be/b", Source: "youtube", Type: "video"},
		{Title: "c", URL: "https://youtu.be/c"},
	}
	for _, set := range [][]Video{first, second} {
		if err := store.SaveVideos(ctx, planID, set); err != nil {
			t.Fatal(err)
		}
	}

	got, err := store.GetVideos(ctx, planID)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, second) {
		t.Fatalf("videos = %#v, want the last set %#v", got, second)
	}
}

// The refresh counter allows VideoRefreshCap spends per user and day, refuses
// the next without counting it, gives one back on ReturnRefresh, and starts
// again on the next day.
func TestVideoStore_RefreshSpendsAreCappedPerUserPerDay(t *testing.T) {
	db := openVideoStoreTestDB(t)
	var exists bool
	if err := db.Get(&exists, `SELECT to_regclass('public.video_refresh_counters') IS NOT NULL`); err != nil || !exists {
		t.Skip("video_refresh_counters not migrated in the test database")
	}
	store := NewVideoStore(db)
	ctx := context.Background()
	user := uuid.New()
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM video_refresh_counters WHERE user_id = $1`, user); err != nil {
			t.Errorf("cleanup: %v", err)
		}
	})
	today := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)

	for i := range VideoRefreshCap {
		if err := store.SpendRefresh(ctx, user, today); err != nil {
			t.Fatalf("spend %d: %v", i+1, err)
		}
	}
	if err := store.SpendRefresh(ctx, user, today); !errors.Is(err, ErrVideoRefreshLimitReached) {
		t.Fatalf("spend %d = %v, want ErrVideoRefreshLimitReached", VideoRefreshCap+1, err)
	}
	if err := store.ReturnRefresh(ctx, user, today); err != nil {
		t.Fatal(err)
	}
	if err := store.SpendRefresh(ctx, user, today); err != nil {
		t.Fatalf("spend after a return = %v, want it allowed", err)
	}
	if err := store.SpendRefresh(ctx, user, today.AddDate(0, 0, 1)); err != nil {
		t.Fatalf("spend on the next day = %v, want it allowed", err)
	}
}
