package entitlements

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// Entitlements is what the caller's role may do today (FS-Y3QMN R27): every
// catalog feature and limit key, so the client learns a new key without a
// contract change. It is read-only: nothing here writes or generates.
type Entitlements struct {
	Role     Role               `json:"role" enum:"guest,member" doc:"The caller's role"`
	Features map[Feature]bool   `json:"features" doc:"Every feature key: on or off for the role"`
	Limits   map[Allowance]*int `json:"limits" doc:"Every limit key: the role's number per server UTC day, or null for unlimited"`
	Usage    map[Allowance]int  `json:"usage" doc:"Every limit key: how many of it the caller has used on day"`
	Day      string             `json:"day" format:"date" doc:"The server's UTC date the usage is for" example:"2026-12-12"`
}

// Reader is the seam getEntitlements depends on; *Lookup satisfies it.
type Reader interface {
	For(ctx context.Context, userID uuid.UUID) (*Entitlements, error)
}

// UsageReader answers today's count of every allowance; *AllowanceStore
// satisfies it.
type UsageReader interface {
	UsageToday(ctx context.Context, userID uuid.UUID) (map[Allowance]int, error)
}

// Lookup assembles a caller's entitlements from the policy, the role read and
// the allowance ledger.
type Lookup struct {
	policy Policy
	roles  RoleReader
	usage  UsageReader
	now    func() time.Time
}

// NewLookup reads with now (nil: time.Now) for the day it reports; use the
// ledger's clock so the day and the usage agree.
func NewLookup(policy Policy, roles RoleReader, usage UsageReader, now func() time.Time) *Lookup {
	if now == nil {
		now = time.Now
	}
	return &Lookup{policy: policy, roles: roles, usage: usage, now: now}
}

// For is userID's entitlements. A missing user row is ErrNotFound.
func (l *Lookup) For(ctx context.Context, userID uuid.UUID) (*Entitlements, error) {
	day := l.now().UTC().Format(dayLayout)
	role, err := l.roles.Role(ctx, userID)
	if err != nil {
		return nil, err
	}
	usage, err := l.usage.UsageToday(ctx, userID)
	if err != nil {
		return nil, err
	}
	e := &Entitlements{
		Role:     role,
		Features: map[Feature]bool{},
		Limits:   map[Allowance]*int{},
		Usage:    map[Allowance]int{},
		Day:      day,
	}
	for _, f := range Features() {
		e.Features[f] = l.policy.FeatureOn(role, f)
	}
	for _, a := range Allowances() {
		e.Limits[a] = nil // unlimited
		if limit := l.policy.Limit(role, a); !limit.Unlimited {
			e.Limits[a] = &limit.Max
		}
		e.Usage[a] = usage[a]
	}
	return e, nil
}

type EntitlementsOutput struct {
	Body *Entitlements
}

// RegisterEntitlementsOperations registers getEntitlements. It is ungated
// (R9): it reads the role itself, to report it.
func RegisterEntitlementsOperations(api huma.API, r Reader,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	huma.Register(api, huma.Operation{
		OperationID: "getEntitlements",
		Method:      http.MethodGet,
		Path:        "/api/me/entitlements",
		Middlewares: huma.Middlewares{protect},
		Security:    secured,
		Summary:     "What the caller's role may do today",
		Description: "The caller's role, every feature key on or off for it, every daily " +
			"limit (null when unlimited), today's usage of each, and the server's UTC date " +
			"that usage is for. The server stays the authority: a gated operation still " +
			"answers 403 FEATURE_NOT_IN_ROLE or 429 ALLOWANCE_EXHAUSTED on its own.",
		Errors: []int{http.StatusUnauthorized, http.StatusServiceUnavailable},
	}, func(ctx context.Context, _ *struct{}) (*EntitlementsOutput, error) {
		const op = "get entitlements"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if r == nil {
			return nil, Unavailable(op)
		}
		e, err := r.For(ctx, userID)
		switch {
		case errors.Is(err, commonconstants.ErrNotFound):
			return nil, apierr.ProblemFor(op, commonconstants.ErrUnauthorized)
		case err != nil:
			slog.ErrorContext(ctx, "get entitlements failed", "user_id", userID, "err", err)
			return nil, Unavailable(op)
		}
		return &EntitlementsOutput{Body: e}, nil
	})
}
