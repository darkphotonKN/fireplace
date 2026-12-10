package drawingboard

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// The compare-and-set and the table's rules are SQL, so they are proven
// against the local gateway database (docker compose up postgres, migrated).
// Skipped under -short or when the database is unreachable.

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
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Errorf("close db: %v", err)
		}
	})
	return db
}

// newUser is an account row, deleted after the test; its board goes with it
// through the cascade (R14).
func newUser(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := db.Get(&id,
		`INSERT INTO users (name, email, password) VALUES ('board test', $1, 'x') RETURNING id`,
		uuid.NewString()+"@drawingboard.test"); err != nil {
		t.Fatalf("insert user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id = $1`, id); err != nil {
			t.Errorf("cleanup user %s: %v", id, err)
		}
	})
	return id
}

func rows(t *testing.T, db *sqlx.DB, userID uuid.UUID) int {
	t.Helper()
	var n int
	if err := db.Get(&n, `SELECT count(*) FROM drawing_boards WHERE user_id = $1`, userID); err != nil {
		t.Fatalf("count: %v", err)
	}
	return n
}

// xmin is the id of the transaction that last wrote the account's board row,
// so a save that wrote nothing leaves it as it was.
func xmin(t *testing.T, db *sqlx.DB, userID uuid.UUID) string {
	t.Helper()
	var x string
	if err := db.Get(&x, `SELECT xmin::text FROM drawing_boards WHERE user_id = $1`, userID); err != nil {
		t.Fatalf("xmin: %v", err)
	}
	return x
}

// R12, R13, R15, R16, R17: no row reads as absent; a save from 0 creates
// version 1; a save from the current version bumps it and updated_at; the same
// document at the current version writes nothing and answers the row as it is; a stale version, lower, higher
// or 0 with a row, is ErrVersionConflict and writes nothing. Clearing removes
// the row with or without one, and the next save starts from 0 again.
func TestIntegrationRepository_CompareAndSet(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	userID := newUser(t, db)

	if _, ok, err := repo.Get(ctx, userID); err != nil || ok {
		t.Fatalf("Get with no row = ok %v, err %v; want absent", ok, err)
	}

	first, err := repo.Save(ctx, userID, []byte(`{"shapes":[]}`), 0)
	if err != nil || first.Version != 1 || string(first.Document) != `{"shapes":[]}` || first.UpdatedAt == nil || first.Link != nil {
		t.Fatalf("Save from 0 = %+v, %v; want the document at version 1, unlinked", first, err)
	}
	second, err := repo.Save(ctx, userID, []byte(`{"shapes":[1]}`), 1)
	if err != nil || second.Version != 2 || second.UpdatedAt.Before(*first.UpdatedAt) {
		t.Fatalf("Save from 1 = %+v, %v; want version 2", second, err)
	}
	before := xmin(t, db, userID)
	same, err := repo.Save(ctx, userID, []byte(`{"shapes":[1]}`), 2)
	if err != nil || same.Version != 2 || !same.UpdatedAt.Equal(*second.UpdatedAt) {
		t.Fatalf("unchanged Save = %+v, %v; want version 2 and updated_at kept", same, err)
	}
	if after := xmin(t, db, userID); after != before {
		t.Fatalf("unchanged Save rewrote the row (xmin %s -> %s), want nothing written", before, after)
	}

	for _, stale := range []int64{0, 1, 3} {
		if _, err := repo.Save(ctx, userID, []byte(`{"stale":true}`), stale); !errors.Is(err, ErrVersionConflict) {
			t.Fatalf("Save from %d = %v, want ErrVersionConflict", stale, err)
		}
	}
	got, ok, err := repo.Get(ctx, userID)
	if err != nil || !ok || string(got.Document) != `{"shapes":[1]}` || got.Version != 2 || got.UpdatedAt == nil {
		t.Fatalf("Get = %+v, ok %v, err %v; want the second document at 2", got, ok, err)
	}

	for range 2 { // with a row, then without one
		if err := repo.Delete(ctx, userID); err != nil {
			t.Fatalf("Delete = %v", err)
		}
		if n := rows(t, db, userID); n != 0 {
			t.Fatalf("%d rows after Delete, want 0", n)
		}
	}
	if _, err := repo.Save(ctx, userID, []byte(`{"old":true}`), 2); !errors.Is(err, ErrVersionConflict) {
		t.Fatalf("Save from the cleared board's version = %v, want ErrVersionConflict", err)
	}
	if again, err := repo.Save(ctx, userID, []byte(`{}`), 0); err != nil || again.Version != 1 {
		t.Fatalf("Save from 0 after Delete = %+v, %v; want version 1", again, err)
	}
}

// R12: the compare and the write are one statement, so two saves from the same
// version can't both win, whether they insert the first row or update one.
func TestIntegrationRepository_ConcurrentSavesOneWins(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()

	for _, from := range []int64{0, 1} {
		t.Run(fmt.Sprintf("from %d", from), func(t *testing.T) {
			userID := newUser(t, db)
			if from == 1 {
				if _, err := repo.Save(ctx, userID, []byte(`{"seed":true}`), 0); err != nil {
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
					_, errs[i] = repo.Save(ctx, userID, fmt.Appendf(nil, `{"racer":%d}`, i), from)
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
		})
	}
}

// R14, R18: a whole link reads back; a partial one is refused by the table;
// a save keeps the link; deleting the account deletes the board.
func TestIntegrationRepository_LinkAndCascade(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	userID := newUser(t, db)

	if _, err := repo.Save(ctx, userID, []byte(`{}`), 0); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if _, err := db.Exec(`UPDATE drawing_boards SET linked_plan_id = $2 WHERE user_id = $1`,
		userID, uuid.New()); err == nil {
		t.Fatal("a partial link was stored; want the CHECK to refuse it")
	}

	link := Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 3, BoardVersion: 1}
	if _, err := db.Exec(`UPDATE drawing_boards SET linked_plan_id = $2, linked_item_id = $3,
		linked_copy_version = $4, linked_board_version = $5 WHERE user_id = $1`,
		userID, link.PlanID, link.ItemID, link.CopyVersion, link.BoardVersion); err != nil {
		t.Fatalf("set link: %v", err)
	}
	saved, err := repo.Save(ctx, userID, []byte(`{"after":"link"}`), 1)
	if err != nil || saved.Link == nil || *saved.Link != link {
		t.Fatalf("Save over a linked board = %+v, %v; want the link %+v kept", saved, err, link)
	}
	if got, _, _ := repo.Get(ctx, userID); got == nil || got.Link == nil || *got.Link != link {
		t.Fatalf("Get = %+v; want the link %+v", got, link)
	}

	if _, err := db.Exec(`DELETE FROM users WHERE id = $1`, userID); err != nil {
		t.Fatalf("delete user: %v", err)
	}
	if n := rows(t, db, userID); n != 0 {
		t.Fatalf("%d board rows after the account was deleted, want 0", n)
	}
}

// R28, R29, R30, R33, R75: the link-only read answers nil with no row or no
// link, else the link Get answers. A new copy's link write sets the link
// whatever it was; an update's advances it only while it is still the link
// the update started from, else nothing is written. With no row nothing is
// written either.
func TestIntegrationRepository_WriteLinkAndGetLink(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	userID := newUser(t, db)

	first := Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 1, BoardVersion: 1}
	if err := repo.WriteLink(ctx, userID, first, nil); !errors.Is(err, ErrLinkNotWritten) {
		t.Fatalf("WriteLink with no row = %v, want ErrLinkNotWritten", err)
	}
	if got, err := repo.GetLink(ctx, userID); err != nil || got != nil {
		t.Fatalf("GetLink with no row = %+v, %v; want nil", got, err)
	}
	if _, err := repo.Save(ctx, userID, []byte(`{}`), 0); err != nil {
		t.Fatalf("seed: %v", err)
	}
	if got, err := repo.GetLink(ctx, userID); err != nil || got != nil {
		t.Fatalf("GetLink unlinked = %+v, %v; want nil", got, err)
	}

	if err := repo.WriteLink(ctx, userID, first, nil); err != nil {
		t.Fatalf("WriteLink new copy: %v", err)
	}
	moved := Link{PlanID: uuid.New(), ItemID: uuid.New(), CopyVersion: 1, BoardVersion: 1}
	if err := repo.WriteLink(ctx, userID, moved, nil); err != nil {
		t.Fatalf("WriteLink second copy: %v", err)
	}

	advanced := moved
	advanced.CopyVersion, advanced.BoardVersion = 2, 3
	if err := repo.WriteLink(ctx, userID, advanced, &first); !errors.Is(err, ErrLinkNotWritten) {
		t.Fatalf("advancing a link that moved = %v, want ErrLinkNotWritten", err)
	}
	if err := repo.WriteLink(ctx, userID, advanced, &moved); err != nil {
		t.Fatalf("advancing the current link: %v", err)
	}

	got, err := repo.GetLink(ctx, userID)
	if err != nil || got == nil || *got != advanced {
		t.Fatalf("GetLink = %+v, %v; want %+v", got, err, advanced)
	}
	if b, _, _ := repo.Get(ctx, userID); b == nil || b.Link == nil || *b.Link != *got || b.Version != 1 {
		t.Fatalf("Get = %+v; want the same link and the board's version untouched", b)
	}
}

// R75: the link read never loads the document; it selects the four link
// columns and nothing else.
func TestRepository_LinkReadSelectsOnlyTheLinkColumns(t *testing.T) {
	want := "SELECT linked_plan_id, linked_item_id, linked_copy_version, linked_board_version FROM drawing_boards WHERE user_id = $1"
	if got := strings.Join(strings.Fields(selectLink), " "); got != want {
		t.Fatalf("link read = %q, want %q", got, want)
	}
}
