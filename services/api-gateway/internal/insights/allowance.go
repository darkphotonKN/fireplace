package insights

import (
	"context"
	"errors"
	"log/slog"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	"github.com/google/uuid"
)

// Allowances bounds a role's counted generations per server UTC day
// (FS-Y3QMN R17, R18, ADR-0024 Decision 5), on top of insights' own caps; the
// smaller wins. It only bounds a generation the caller already asked for and
// never makes one (R19, ADR-0019). *entitlements.RoleAllowances satisfies it.
type Allowances interface {
	// Reserve takes one of the caller's allowance for operationID. false
	// means none is left today and nothing was counted. Under an unlimited
	// limit it reserves without counting.
	Reserve(ctx context.Context, userID uuid.UUID, operationID string) (entitlements.Reservation, bool, error)
	// GiveBack returns a reservation to its own day's count, never below 0.
	GiveBack(ctx context.Context, r entitlements.Reservation) error
}

// allowanceHold is one reservation taken before an insights call, to keep or
// give back once the call has answered. With no Allowances it counts nothing.
type allowanceHold struct {
	allowances Allowances
	r          entitlements.Reservation
	op         string
}

// giveBackTimeout bounds a give-back once it no longer follows the request's
// cancellation, so a hung ledger can't hold the response open.
const giveBackTimeout = 3 * time.Second

// reserveAllowance runs after the plan-access check and before the insights
// call (R17). None left is 429 ALLOWANCE_EXHAUSTED; a caller with no users
// row is 401 UNAUTHENTICATED (R13); a ledger that can't answer is 503, so a
// generation is never served uncounted (fail closed).
func reserveAllowance(ctx context.Context, allowances Allowances, op, operationID, words string, userID uuid.UUID) (allowanceHold, error) {
	h := allowanceHold{allowances: allowances, op: op}
	if allowances == nil {
		return h, nil
	}
	r, ok, err := allowances.Reserve(ctx, userID, operationID)
	switch {
	case errors.Is(err, commonconstants.ErrNotFound):
		// A valid token for an account that no longer exists.
		slog.WarnContext(ctx, "allowance: no user row", "op", operationID, "user_id", userID)
		return h, apierr.ProblemFor(op, commonconstants.ErrUnauthorized)
	case err != nil:
		slog.ErrorContext(ctx, "allowance: reserve failed", "op", operationID, "user_id", userID, "err", err)
		return h, entitlements.Unavailable(op)
	}
	if !ok {
		return h, apierr.RoleRefusal(op, errcode.AllowanceExhausted,
			"today's "+words+" allowance for this account is used; it resets at 00:00 UTC")
	}
	h.r = r
	return h, nil
}

// settle keeps the reservation when something was generated and otherwise
// gives it back (R18). A failed give-back is logged, never returned: the
// caller loses at most one allowance for the day. It outlives the request's
// cancellation, so a caller who hangs up still gets theirs back, but only for
// giveBackTimeout.
func (h allowanceHold) settle(ctx context.Context, generated bool) {
	if h.allowances == nil || generated {
		return
	}
	giveBackCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), giveBackTimeout)
	defer cancel()
	if err := h.allowances.GiveBack(giveBackCtx, h.r); err != nil {
		slog.ErrorContext(ctx, "allowance: give back failed", "op", h.op, "err", err)
	}
}
