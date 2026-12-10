package planlayout

import (
	"context"
	"fmt"
	"os"
	"reflect"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// The repository is SQL, so it is proven against the local gateway database
// (docker compose up postgres, migrated). Skipped under -short or when the
// database is unreachable.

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

func seedUser(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := db.Get(&id,
		`INSERT INTO users (name, email, password) VALUES ('Layout', $1, 'x') RETURNING id`,
		"layout-"+uuid.NewString()[:8]+"@x.test")
	if err != nil {
		t.Fatalf("seed user: %v", err)
	}
	t.Cleanup(func() { db.Exec(`DELETE FROM users WHERE id = $1`, id) })
	return id
}

func rowCount(t *testing.T, db *sqlx.DB, userID uuid.UUID) int {
	t.Helper()
	var n int
	if err := db.Get(&n, `SELECT count(*) FROM plan_layouts WHERE user_id = $1`, userID); err != nil {
		t.Fatalf("count: %v", err)
	}
	return n
}

// FS-QMRB1 R6, R11: no row reads as absent; an upsert stores the document and
// a second one replaces it, so the user keeps one row; users are separate.
func TestIntegrationRepository_UpsertReplacesPerUser(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	me, other := seedUser(t, db), seedUser(t, db)

	if _, ok, err := repo.Get(ctx, me); err != nil || ok {
		t.Fatalf("Get with no row = ok %v, err %v; want absent", ok, err)
	}

	first := normalised(Layout{
		Rows:   []Row{{Section: DayPlan, Widgets: []string{Pomodoro}, Side: SideLeft}, {Section: Items}, {Section: Schedule}},
		Hidden: []string{Videos},
	})
	stored, err := repo.Upsert(ctx, me, first)
	if err != nil {
		t.Fatalf("Upsert: %v", err)
	}
	if !reflect.DeepEqual(stored, first) {
		t.Fatalf("Upsert answered %+v, want %+v", stored, first)
	}
	if _, err := repo.Upsert(ctx, other, Default()); err != nil {
		t.Fatalf("other user's Upsert: %v", err)
	}
	if _, err := repo.Upsert(ctx, me, Default()); err != nil {
		t.Fatalf("second Upsert: %v", err)
	}

	got, ok, err := repo.Get(ctx, me)
	if err != nil || !ok {
		t.Fatalf("Get = ok %v, err %v", ok, err)
	}
	if !reflect.DeepEqual(*got, Default()) {
		t.Fatalf("Get = %+v, want the second write", *got)
	}
	if n := rowCount(t, db, me); n != 1 {
		t.Fatalf("user has %d rows, want 1", n)
	}
}

// FS-QMRB1 R6, Edge States (user deleted): the row goes with the user.
func TestIntegrationRepository_DeletingTheUserDeletesTheRow(t *testing.T) {
	db := openTestDB(t)
	me := seedUser(t, db)
	if _, err := NewRepository(db).Upsert(context.Background(), me, Default()); err != nil {
		t.Fatalf("Upsert: %v", err)
	}

	if _, err := db.Exec(`DELETE FROM users WHERE id = $1`, me); err != nil {
		t.Fatalf("delete user: %v", err)
	}
	if n := rowCount(t, db, me); n != 0 {
		t.Fatalf("%d layout rows outlived their user", n)
	}
}
