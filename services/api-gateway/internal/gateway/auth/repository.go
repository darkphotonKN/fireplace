package authgw

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

type repository struct {
	DB *sqlx.DB
}

func NewRepository(db *sqlx.DB) *repository {
	return &repository{DB: db}
}

// wrapDBErr is the repo boundary translation point: it delegates to the shared
// WrapDBErr helper, which converts infrastructure errors (sql.ErrNoRows,
// duplicate keys, constraint violations, transient failures) into domain
// sentinels and wraps anything else with the repo name + operation for context.
// It never logs and never decides transport status.
//
// The shared helper recognises a unique violation only as pgx's error, and
// this repository runs on lib/pq, so a taken email is translated here: it is
// ErrDuplicateResource (409 ALREADY_EXISTS), for sign-up and claim alike
// (FS-Y3QMN R25), never an internal error.
func wrapDBErr(op string, err error) error {
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == "23505" {
		return fmt.Errorf("%w: %s", commonconstants.ErrDuplicateResource, op)
	}
	return commonhelpers.WrapDBErr("auth repo", op, err)
}

// A guest has no email and no password (FS-Y3QMN R3, ADR-0023), so every read
// of users goes through these column lists: NULL arrives as "", which keeps
// User's string fields and every response's email as they are. An empty hash
// never signs in (bcrypt refuses it), and `email = $1` never matches NULL.
const (
	userColumns = `id, COALESCE(email, '') AS email, name, COALESCE(password, '') AS password,
		 display_name, bio, created_at, updated_at`
	// userColumnsNoHash is for reads that never need the password hash.
	userColumnsNoHash = `id, COALESCE(email, '') AS email, name, '' AS password,
		 display_name, bio, created_at, updated_at`
)

func (r *repository) Create(ctx context.Context, u *User) error {
	query := `INSERT INTO users (name, email, password)
	          VALUES ($1, $2, $3)
	          RETURNING id, created_at, updated_at`
	err := r.DB.QueryRowContext(ctx, query, u.Name, u.Email, u.HashedPassword).
		Scan(&u.ID, &u.CreatedAt, &u.UpdatedAt)
	return wrapDBErr("create user "+u.Email, err)
}

func (r *repository) GetByID(ctx context.Context, id uuid.UUID) (*User, error) {
	var u User
	err := r.DB.GetContext(ctx, &u,
		`SELECT `+userColumns+`
		 FROM users WHERE id = $1`, id)
	if err != nil {
		return nil, wrapDBErr("get user by id "+id.String(), err)
	}
	return &u, nil
}

func (r *repository) GetByEmail(ctx context.Context, email string) (*User, error) {
	var u User
	err := r.DB.GetContext(ctx, &u,
		`SELECT `+userColumns+`
		 FROM users WHERE email = $1`, email)
	if err != nil {
		return nil, wrapDBErr("get user by email", err)
	}
	return &u, nil
}

// GetByIDs reads every user among ids in one query, in no particular order. An
// id with no user is simply absent from the result. The password hash is never
// read.
func (r *repository) GetByIDs(ctx context.Context, ids []uuid.UUID) ([]*User, error) {
	users := []*User{}
	if len(ids) == 0 {
		return users, nil
	}
	strs := make([]string, 0, len(ids))
	for _, id := range ids {
		strs = append(strs, id.String())
	}
	err := r.DB.SelectContext(ctx, &users,
		`SELECT `+userColumnsNoHash+`
		 FROM users WHERE id = ANY($1::uuid[])`, pq.Array(strs))
	if err != nil {
		return nil, wrapDBErr("get users by ids", err)
	}
	return users, nil
}

func (r *repository) ListAll(ctx context.Context) ([]*User, error) {
	var users []*User
	err := r.DB.SelectContext(ctx, &users,
		`SELECT `+userColumnsNoHash+`
		 FROM users
		 ORDER BY created_at DESC`)
	if err != nil {
		return nil, wrapDBErr("list users", err)
	}
	return users, nil
}

func (r *repository) UpdateProfile(ctx context.Context, in *UpdateProfileParams) (*User, error) {
	set := []string{}
	args := []any{in.ID}
	pos := 2

	if in.Name != nil {
		set = append(set, fmt.Sprintf("name = $%d", pos))
		args = append(args, *in.Name)
		pos++
	}
	if in.DisplayName != nil {
		set = append(set, fmt.Sprintf("display_name = $%d", pos))
		args = append(args, *in.DisplayName)
		pos++
	}
	if in.Bio != nil {
		set = append(set, fmt.Sprintf("bio = $%d", pos))
		args = append(args, *in.Bio)
		pos++
	}

	if len(set) == 0 {
		return r.GetByID(ctx, in.ID)
	}

	query := "UPDATE users SET " + strings.Join(set, ", ") + ", updated_at = NOW() WHERE id = $1"
	if _, err := r.DB.ExecContext(ctx, query, args...); err != nil {
		return nil, wrapDBErr("update profile "+in.ID.String(), err)
	}
	return r.GetByID(ctx, in.ID)
}

func (r *repository) Delete(ctx context.Context, id uuid.UUID) error {
	res, err := r.DB.ExecContext(ctx, `DELETE FROM users WHERE id = $1`, id)
	if err != nil {
		return wrapDBErr("delete user "+id.String(), err)
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return commonconstants.ErrNotFound
	}
	return nil
}

// CreateGuest inserts a guest (FS-Y3QMN R20, ADR-0023): role guest, no email,
// no password. u.Name is the name it gets; id and times are filled in.
func (r *repository) CreateGuest(ctx context.Context, u *User) error {
	err := r.DB.QueryRowContext(ctx,
		`INSERT INTO users (name, role) VALUES ($1, 'guest')
		 RETURNING id, created_at, updated_at`, u.Name).
		Scan(&u.ID, &u.CreatedAt, &u.UpdatedAt)
	return wrapDBErr("create guest", err)
}

// CountGuestsSince counts the rows with role guest created at or after since
// (FS-Y3QMN R21). created_at is a TIMESTAMP without zone, written by
// CURRENT_TIMESTAMP in the session's zone, so it is read back in that zone
// before it is compared with since.
func (r *repository) CountGuestsSince(ctx context.Context, since time.Time) (int, error) {
	var n int
	err := r.DB.GetContext(ctx, &n,
		`SELECT COUNT(*) FROM users
		 WHERE role = 'guest'
		   AND created_at AT TIME ZONE current_setting('TimeZone') >= $1`, since)
	return n, wrapDBErr("count guests", err)
}

// IsGuest reports whether id is a guest now (FS-Y3QMN R25). A missing user
// is not one. It only lets a claim refuse a non-guest before hashing; the
// claim's own conditional UPDATE still decides.
func (r *repository) IsGuest(ctx context.Context, id uuid.UUID) (bool, error) {
	var ok bool
	err := r.DB.GetContext(ctx, &ok,
		`SELECT EXISTS (SELECT 1 FROM users WHERE id = $1 AND role = 'guest')`, id)
	return ok, wrapDBErr("is guest "+id.String(), err)
}

// ClaimGuest makes a guest a member in one statement (FS-Y3QMN R24, R25),
// only while the row's role is guest: of two racing claims, the second finds
// a member and changes nothing. No row changed is ErrForbidden; a taken email
// is ErrDuplicateResource, and the row stays a guest.
func (r *repository) ClaimGuest(ctx context.Context, in *ClaimParams) (*User, error) {
	var u User
	err := r.DB.GetContext(ctx, &u,
		`UPDATE users
		 SET name = $2, email = $3, password = $4, role = 'member', updated_at = NOW()
		 WHERE id = $1 AND role = 'guest'
		 RETURNING `+userColumnsNoHash, in.ID, in.Name, in.Email, in.HashedPassword)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("%w: %s is not a guest", commonconstants.ErrForbidden, in.ID)
	}
	if err != nil {
		return nil, wrapDBErr("claim guest "+in.ID.String(), err)
	}
	return &u, nil
}
