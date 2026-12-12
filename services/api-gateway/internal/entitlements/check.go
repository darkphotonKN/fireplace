package entitlements

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
)

// Check is the feature check (FS-Y3QMN R12–R14, R16): a huma middleware in the
// protected chain, after authentication and before the handler, so before
// body validation, plan access and any downstream call.
type Check struct {
	policy Policy
	roles  RoleReader
}

func NewCheck(policy Policy, roles RoleReader) *Check {
	return &Check{policy: policy, roles: roles}
}

// Middleware lets an operation the catalog doesn't gate straight through,
// reading nothing. For a gated one it reads the caller's role and refuses
// with 403 FEATURE_NOT_IN_ROLE when the policy has the feature off. It fails
// closed: no identity or no user row is 401, a failed role read (or a nil
// Check, or a context with no operation) is 503.
func (c *Check) Middleware(ctx huma.Context, next func(huma.Context)) {
	op := ctx.Operation()
	if op == nil {
		// Without an operation the check can't tell gated from ungated.
		slog.ErrorContext(ctx.Context(), "feature check: no operation on the context")
		write(ctx, Unavailable("unknown operation"))
		return
	}
	feature, gated := FeatureFor(op.OperationID)
	if !gated {
		next(ctx)
		return
	}
	opID := op.OperationID
	if c == nil || c.policy == nil || c.roles == nil {
		slog.ErrorContext(ctx.Context(), "feature check: no policy or role reader wired", "op", opID)
		write(ctx, Unavailable(opID))
		return
	}

	userID, ok := auth.UserIDFromCtx(ctx.Context())
	if !ok {
		write(ctx, apierr.ProblemFor(opID, apierr.ErrNoIdentity()))
		return
	}
	role, err := c.roles.Role(ctx.Context(), userID)
	switch {
	case errors.Is(err, commonconstants.ErrNotFound):
		// A valid token for an account that no longer exists.
		slog.WarnContext(ctx.Context(), "feature check: no user row", "op", opID, "user_id", userID)
		write(ctx, apierr.ProblemFor(opID, commonconstants.ErrUnauthorized))
		return
	case err != nil:
		slog.ErrorContext(ctx.Context(), "feature check: role read failed", "op", opID, "user_id", userID, "err", err)
		write(ctx, Unavailable(opID))
		return
	}

	if !c.policy.FeatureOn(role, feature) {
		slog.InfoContext(ctx.Context(), "feature check: refused", "op", opID, "user_id", userID,
			"role", role, "feature", feature)
		write(ctx, apierr.RoleRefusal(opID, errcode.FeatureNotInRole,
			words(feature)+" is a member feature, and this account doesn't include it"))
		return
	}
	next(ctx)
}

// Unavailable is the 503 SERVICE_UNAVAILABLE problem for opID, sent when a
// role or allowance can't be read: the request fails closed, never served
// unchecked or uncounted.
func Unavailable(opID string) *apierr.Problem {
	return &apierr.Problem{
		Type:   "about:blank",
		Title:  http.StatusText(http.StatusServiceUnavailable),
		Status: http.StatusServiceUnavailable,
		Detail: opID + ": temporarily unavailable",
		Code:   errcode.ServiceUnavailable,
		Errors: []*huma.ErrorDetail{},
	}
}

// write sends p as problem+json and ends the request; the handler never runs.
func write(ctx huma.Context, p *apierr.Problem) {
	body, err := json.Marshal(p)
	if err != nil {
		body = []byte(`{"code":"INTERNAL_ERROR","errors":[]}`)
	}
	ctx.SetHeader("Content-Type", "application/problem+json")
	ctx.SetStatus(p.Status)
	_, _ = ctx.BodyWriter().Write(body)
}
