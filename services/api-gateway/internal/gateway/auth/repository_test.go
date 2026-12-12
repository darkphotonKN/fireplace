package authgw

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// The member lookups are SQL, so they are proven against the local gateway
// database (docker compose up postgres). Skipped under -short or when the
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

func seedUser(t *testing.T, db *sqlx.DB, name, email string, displayName *string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := db.Get(&id,
		`INSERT INTO users (name, email, password, display_name) VALUES ($1, $2, 'x', $3) RETURNING id`,
		name, email, displayName)
	if err != nil {
		t.Fatalf("seed user: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id = $1`, id); err != nil {
			t.Errorf("cleanup user %s: %v", id, err)
		}
	})
	return id
}

// FS-12ZMF R15, R16: one batch read answers the users that exist, without
// their password hash; an id with no user is absent.
func TestIntegrationGetByIDs_AnswersOnlyUsersThatExist(t *testing.T) {
	db := openTestDB(t)
	suffix := uuid.NewString()[:8]
	shown := "Nicky"
	a := seedUser(t, db, "Nick", "nick-"+suffix+"@x.test", &shown)
	b := seedUser(t, db, "Ana", "ana-"+suffix+"@x.test", nil)

	got, err := NewRepository(db).GetByIDs(context.Background(), []uuid.UUID{a, uuid.New(), b})
	if err != nil {
		t.Fatalf("GetByIDs: %v", err)
	}
	byID := map[uuid.UUID]*User{}
	for _, u := range got {
		byID[u.ID] = u
		if u.HashedPassword != "" {
			t.Errorf("user %s carries a password hash", u.ID)
		}
	}
	if len(got) != 2 || byID[a] == nil || byID[b] == nil {
		t.Fatalf("got %d users, want exactly %s and %s", len(got), a, b)
	}
	if byID[a].ShownName() != "Nicky" || byID[b].ShownName() != "Ana" {
		t.Errorf("names = %q, %q; want Nicky, Ana", byID[a].ShownName(), byID[b].ShownName())
	}
}

func TestIntegrationGetByIDs_NoIDs_IsEmpty(t *testing.T) {
	got, err := NewRepository(openTestDB(t)).GetByIDs(context.Background(), nil)
	if err != nil || len(got) != 0 {
		t.Fatalf("got %v, %v; want an empty result", got, err)
	}
}

// FS-12ZMF R17: the email lookup is the exact match sign-in uses, so a
// different case finds nobody.
func TestIntegrationGetByEmail_IsAnExactMatch(t *testing.T) {
	db := openTestDB(t)
	email := "case-" + uuid.NewString()[:8] + "@x.test"
	id := seedUser(t, db, "Case", email, nil)
	repo := NewRepository(db)

	u, err := repo.GetByEmail(context.Background(), email)
	if err != nil || u.ID != id {
		t.Fatalf("exact: got %v, %v; want %s", u, err, id)
	}
	if _, err := repo.GetByEmail(context.Background(), "CASE-"+email[5:]); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Errorf("different case: err = %v, want ErrNotFound", err)
	}
}

// Service.Refresh turns this into a 401 for a deleted user (FS-ZESEF R4), and
// only the real query can show that a missing row arrives as ErrNotFound.
func TestIntegrationGetByID_MissingUser_IsNotFound(t *testing.T) {
	_, err := NewRepository(openTestDB(t)).GetByID(context.Background(), uuid.New())
	if !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

// seedGuest inserts a guest row: role guest, no email, no password
// (FS-Y3QMN R1, ADR-0023).
func seedGuest(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := db.Get(&id, `INSERT INTO users (name, role) VALUES ('Guest', 'guest') RETURNING id`); err != nil {
		t.Fatalf("seed guest: %v", err)
	}
	t.Cleanup(func() {
		if _, err := db.Exec(`DELETE FROM users WHERE id = $1`, id); err != nil {
			t.Errorf("cleanup guest %s: %v", id, err)
		}
	})
	return id
}

// FS-Y3QMN R1, R3: guests (NULL email and password) coexist, and every read
// of users answers them with email "" and no password hash, rather than
// failing the scan.
func TestIntegrationUsersReads_GuestRow_ReadsWithEmptyEmail(t *testing.T) {
	db := openTestDB(t)
	a := seedGuest(t, db)
	b := seedGuest(t, db) // a second NULL email: UNIQUE allows it
	repo := NewRepository(db)
	ctx := context.Background()

	u, err := repo.GetByID(ctx, a)
	if err != nil {
		t.Fatalf("GetByID(guest): %v", err)
	}
	if u.Email != "" || u.HashedPassword != "" || u.Name != "Guest" {
		t.Errorf("GetByID(guest) = email %q, hash %q, name %q; want \"\", \"\", Guest", u.Email, u.HashedPassword, u.Name)
	}

	got, err := repo.GetByIDs(ctx, []uuid.UUID{a, b})
	if err != nil || len(got) != 2 {
		t.Fatalf("GetByIDs(guests) = %d users, %v; want 2", len(got), err)
	}
	for _, g := range got {
		if g.Email != "" {
			t.Errorf("GetByIDs: guest %s email %q, want \"\"", g.ID, g.Email)
		}
	}

	all, err := repo.ListAll(ctx)
	if err != nil {
		t.Fatalf("ListAll with guests present: %v", err)
	}
	seen := 0
	for _, g := range all {
		if g.ID == a || g.ID == b {
			seen++
		}
	}
	if seen != 2 {
		t.Errorf("ListAll listed %d of the 2 guests", seen)
	}

	var role string
	if err := db.Get(&role, `SELECT role FROM users WHERE id = $1`, seedUser(t, db, "M", "m-"+uuid.NewString()[:8]+"@x.test", nil)); err != nil || role != "member" {
		t.Errorf("a user inserted without a role: role %q, %v; want member", role, err)
	}
}

// FS-Y3QMN R3: an email lookup never reaches a guest, so sign-in and adding a
// plan member by email can't either.
func TestIntegrationGetByEmail_EmptyEmail_NeverMatchesAGuest(t *testing.T) {
	db := openTestDB(t)
	seedGuest(t, db)

	if _, err := NewRepository(db).GetByEmail(context.Background(), ""); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("GetByEmail(\"\") err = %v, want ErrNotFound", err)
	}
}

// FS-Y3QMN R20, R21: CreateGuest makes a guest row, and CountGuestsSince
// counts guests made since a UTC instant, not members.
func TestIntegrationCreateGuest_IsCountedSinceTheDayStarts(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	since := time.Now().UTC().Add(-time.Minute)

	before, err := repo.CountGuestsSince(ctx, since)
	if err != nil {
		t.Fatalf("CountGuestsSince: %v", err)
	}
	u := &User{Name: "Guest"}
	if err := repo.CreateGuest(ctx, u); err != nil {
		t.Fatalf("CreateGuest: %v", err)
	}
	t.Cleanup(func() { _ = repo.Delete(context.Background(), u.ID) })
	seedUser(t, db, "M", "m-"+uuid.NewString()[:8]+"@x.test", nil)

	var role string
	var email, password *string
	if err := db.QueryRow(`SELECT role, email, password FROM users WHERE id = $1`, u.ID).Scan(&role, &email, &password); err != nil {
		t.Fatalf("read guest: %v", err)
	}
	if role != "guest" || email != nil || password != nil {
		t.Errorf("guest row = role %q, email %v, password %v; want guest, NULL, NULL", role, email, password)
	}

	after, err := repo.CountGuestsSince(ctx, since)
	if err != nil || after != before+1 {
		t.Errorf("count since a minute ago = %d (%v), want %d", after, err, before+1)
	}
	if later, _ := repo.CountGuestsSince(ctx, time.Now().UTC().Add(time.Minute)); later != 0 {
		t.Errorf("count since a minute ahead = %d, want 0", later)
	}
}

// FS-Y3QMN R24, R25: a claim turns the guest into a member in place; a taken
// email leaves it a guest; of two racing claims exactly one wins.
func TestIntegrationClaimGuest(t *testing.T) {
	db := openTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]

	t.Run("taken email", func(t *testing.T) {
		taken := "taken-" + suffix + "@x.test"
		seedUser(t, db, "T", taken, nil)
		id := seedGuest(t, db)
		_, err := repo.ClaimGuest(ctx, &ClaimParams{ID: id, Name: "A", Email: taken, HashedPassword: "h"})
		if !errors.Is(err, commonconstants.ErrDuplicateResource) {
			t.Fatalf("err = %v, want ErrDuplicateResource", err)
		}
		var role string
		if err := db.Get(&role, `SELECT role FROM users WHERE id = $1`, id); err != nil || role != "guest" {
			t.Errorf("role = %q (%v), want guest", role, err)
		}
	})

	t.Run("is guest", func(t *testing.T) {
		for name, tc := range map[string]struct {
			id   uuid.UUID
			want bool
		}{
			"guest":   {seedGuest(t, db), true},
			"member":  {seedUser(t, db, "M", "m-"+suffix+"@x.test", nil), false},
			"no user": {uuid.New(), false},
		} {
			if got, err := repo.IsGuest(ctx, tc.id); err != nil || got != tc.want {
				t.Errorf("%s: IsGuest = %v, %v; want %v", name, got, err, tc.want)
			}
		}
	})

	t.Run("race", func(t *testing.T) {
		id := seedGuest(t, db)
		errs := make(chan error, 2)
		for i := 0; i < 2; i++ {
			go func(i int) {
				_, err := repo.ClaimGuest(ctx, &ClaimParams{
					ID: id, Name: "A", Email: fmt.Sprintf("race%d-%s@x.test", i, suffix), HashedPassword: "h",
				})
				errs <- err
			}(i)
		}
		var won, forbidden int
		for i := 0; i < 2; i++ {
			switch err := <-errs; {
			case err == nil:
				won++
			case errors.Is(err, commonconstants.ErrForbidden):
				forbidden++
			default:
				t.Errorf("unexpected err %v", err)
			}
		}
		if won != 1 || forbidden != 1 {
			t.Fatalf("%d won, %d forbidden; want one of each", won, forbidden)
		}
		u, err := repo.GetByID(ctx, id)
		if err != nil || u.HashedPassword != "h" || u.Name != "A" {
			t.Errorf("claimed row = %+v (%v), want name A with the hash", u, err)
		}
		var role string
		if err := db.Get(&role, `SELECT role FROM users WHERE id = $1`, id); err != nil || role != "member" {
			t.Errorf("role = %q (%v), want member", role, err)
		}
	})
}
