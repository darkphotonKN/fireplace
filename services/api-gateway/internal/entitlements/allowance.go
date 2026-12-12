package entitlements

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// AllowanceStore is the per-role AI allowance ledger, ai_allowance_usage
// (FS-Y3QMN R17, R18, ADR-0024 Decision 5): one count per user, allowance and
// server UTC day, the same day boundary as insights' caps. It only bounds a
// generation the caller already asked for; it never makes one (ADR-0019).
type AllowanceStore struct {
	db  *sqlx.DB
	now func() time.Time
}

// NewAllowanceStore keeps its ledger in db; now (nil: time.Now) picks the UTC
// day.
func NewAllowanceStore(db *sqlx.DB, now func() time.Time) *AllowanceStore {
	if now == nil {
		now = time.Now
	}
	return &AllowanceStore{db: db, now: now}
}

// Reservation is one counted use, to give back if nothing was generated.
// At is when it was taken; a reservation under an unlimited limit counts
// nothing and gives nothing back.
type Reservation struct {
	At        time.Time
	userID    uuid.UUID
	allowance Allowance
	day       string
	counted   bool
}

const dayLayout = "2006-01-02"

// Reserve counts one use of allowance for today while the count is under
// limit, in one statement, so concurrent reserves can't overshoot it. false
// means the limit is reached and nothing was counted. An unlimited limit
// reserves without counting.
func (s *AllowanceStore) Reserve(ctx context.Context, userID uuid.UUID, allowance Allowance, limit Limit) (Reservation, bool, error) {
	at := s.now().UTC()
	r := Reservation{At: at, userID: userID, allowance: allowance, day: at.Format(dayLayout)}
	if limit.Unlimited {
		return r, true, nil
	}
	// The WHERE on the insert keeps a limit of 0 from counting a first use;
	// the one on the update holds the row lock, so a racing reserve sees the
	// winner's count.
	var count int
	err := s.db.QueryRowContext(ctx, `
		INSERT INTO ai_allowance_usage (user_id, allowance, day, count)
		SELECT $1, $2, $3::date, 1 WHERE $4 > 0
		ON CONFLICT (user_id, allowance, day)
		DO UPDATE SET count = ai_allowance_usage.count + 1
		WHERE ai_allowance_usage.count < $4
		RETURNING count`, userID, allowance, r.day, limit.Max).Scan(&count)
	if errors.Is(err, sql.ErrNoRows) {
		return Reservation{}, false, nil
	}
	if err != nil {
		return Reservation{}, false, commonhelpers.WrapDBErr("entitlements repo", "reserve "+string(allowance), err)
	}
	r.counted = true
	return r, true, nil
}

// GiveBack returns a reservation to its own day's count (which may be
// yesterday by now), never below 0.
func (s *AllowanceStore) GiveBack(ctx context.Context, r Reservation) error {
	if !r.counted {
		return nil
	}
	_, err := s.db.ExecContext(ctx, `
		UPDATE ai_allowance_usage SET count = GREATEST(count - 1, 0)
		WHERE user_id = $1 AND allowance = $2 AND day = $3::date`, r.userID, r.allowance, r.day)
	return commonhelpers.WrapDBErr("entitlements repo", "give back "+string(r.allowance), err)
}

// UsageToday is today's count of every allowance in the catalog, 0 for one
// not used today.
func (s *AllowanceStore) UsageToday(ctx context.Context, userID uuid.UUID) (map[Allowance]int, error) {
	rows := []struct {
		Allowance Allowance `db:"allowance"`
		Count     int       `db:"count"`
	}{}
	err := s.db.SelectContext(ctx, &rows, `
		SELECT allowance, count FROM ai_allowance_usage
		WHERE user_id = $1 AND day = $2::date`, userID, s.now().UTC().Format(dayLayout))
	if err != nil {
		return nil, commonhelpers.WrapDBErr("entitlements repo", "read usage", err)
	}
	usage := map[Allowance]int{}
	for _, a := range Allowances() {
		usage[a] = 0
	}
	for _, row := range rows {
		if _, known := usage[row.Allowance]; known {
			usage[row.Allowance] = row.Count
		}
	}
	return usage, nil
}

// RoleAllowances counts an operation's allowance against the caller's role's
// limit (FS-Y3QMN R10, R17): the role read from users, the limit from the
// policy, the count in the ledger. It satisfies the insights handlers' seam.
type RoleAllowances struct {
	policy Policy
	roles  RoleReader
	store  *AllowanceStore
}

func NewRoleAllowances(policy Policy, roles RoleReader, store *AllowanceStore) *RoleAllowances {
	return &RoleAllowances{policy: policy, roles: roles, store: store}
}

// Reserve takes one of userID's allowance for operationID; false means none
// is left today. An unlimited role reserves without counting. An operation
// the catalog counts no allowance for is an error, never a free pass (fail
// closed): a misspelt or renamed id must not serve a limited role uncounted.
// A missing user row is ErrNotFound.
func (a *RoleAllowances) Reserve(ctx context.Context, userID uuid.UUID, operationID string) (Reservation, bool, error) {
	allowance, counted := AllowanceFor(operationID)
	if !counted {
		return Reservation{}, false, fmt.Errorf("entitlements: no allowance counts operation %q", operationID)
	}
	role, err := a.roles.Role(ctx, userID)
	if err != nil {
		return Reservation{}, false, err
	}
	return a.store.Reserve(ctx, userID, allowance, a.policy.Limit(role, allowance))
}

// GiveBack returns r to its own day's count, never below 0.
func (a *RoleAllowances) GiveBack(ctx context.Context, r Reservation) error {
	return a.store.GiveBack(ctx, r)
}
