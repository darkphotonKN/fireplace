package entitlements

import (
	"context"
	"errors"
	"fmt"
	"os"
	"testing"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// The role read and the allowance ledger are SQL, so they are proven against
// the local gateway database (docker compose up postgres). Skipped under
// -short or when the database is unreachable.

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

// seedUser inserts a user with role (empty: the column default), deleted
// with the test; its ledger rows go with it (ON DELETE CASCADE).
func seedUser(t *testing.T, db *sqlx.DB, role Role) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	var err error
	if role == "" {
		err = db.Get(&id, `INSERT INTO users (name, email, password) VALUES ('M', $1, 'x') RETURNING id`,
			"ent-"+uuid.NewString()[:8]+"@x.test")
	} else {
		err = db.Get(&id, `INSERT INTO users (name, role) VALUES ('Guest', $1) RETURNING id`, role)
	}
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

// FS-Y3QMN R12, R13: the role comes from the users row by id; an existing
// account defaults to member, and a missing row is ErrNotFound.
func TestIntegrationRoleRepository_Role(t *testing.T) {
	db := openTestDB(t)
	roles := NewRoleRepository(db)
	ctx := context.Background()

	if got, err := roles.Role(ctx, seedUser(t, db, "")); err != nil || got != Member {
		t.Errorf("default user: %q, %v; want member", got, err)
	}
	if got, err := roles.Role(ctx, seedUser(t, db, Guest)); err != nil || got != Guest {
		t.Errorf("guest: %q, %v; want guest", got, err)
	}
	if _, err := roles.Role(ctx, uuid.New()); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Errorf("missing user: err = %v, want ErrNotFound", err)
	}
}

// FS-Y3QMN R1, R2: the users_role_known CHECK refuses a role the gateway
// doesn't know, so a row can't hold one the policy has no entry for.
func TestIntegrationUsers_UnknownRole_IsRefused(t *testing.T) {
	db := openTestDB(t)
	for _, role := range []string{"admin", "Member", ""} {
		var id uuid.UUID
		err := db.Get(&id, `INSERT INTO users (name, role) VALUES ('X', $1) RETURNING id`, role)
		if err == nil {
			_, _ = db.Exec(`DELETE FROM users WHERE id = $1`, id)
			t.Errorf("role %q: inserted; want the users_role_known CHECK to refuse it", role)
			continue
		}
		var pqErr *pq.Error
		if !errors.As(err, &pqErr) || pqErr.Code != "23514" || pqErr.Constraint != "users_role_known" {
			t.Errorf("role %q: err = %v; want a users_role_known check violation", role, err)
		}
	}
}
