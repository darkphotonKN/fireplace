package authgw

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/danielgtaylor/huma/v2/adapters/humagin"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// SERIALIZED guest operations (FS-Y3QMN R20–R26, §API surface): making a
// guest (public) and claiming one (the guest's own bearer token).

// GuestsClient is the seam these operations depend on; *Guests satisfies it.
type GuestsClient interface {
	CreateGuest(ctx context.Context, clientIP string) (*GuestTokens, error)
	ClaimGuest(ctx context.Context, id uuid.UUID, in ClaimInput) (*AuthTokens, error)
}

func RegisterGuestOperations(api huma.API, c GuestsClient,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	huma.Register(api, huma.Operation{
		OperationID:   "createGuest",
		Method:        http.MethodPost,
		Path:          "/api/guest",
		DefaultStatus: http.StatusCreated,
		Middlewares:   huma.Middlewares{withClientIP},
		Summary:       "Try Fireplace without an account",
		Description: "Makes a guest: an account with no email or password, named \"Guest\", " +
			"with one plan, \"My free plan\". Returns its token pair, as sign-in does, and the " +
			"plan's id. Bounded per client IP per rolling hour and per server UTC day; over " +
			"either is 429 GUEST_LIMIT_REACHED, and signing up is the way on. Expiry fields " +
			"are in NANOSECONDS.",
		Errors: []int{http.StatusTooManyRequests, http.StatusServiceUnavailable},
	}, func(ctx context.Context, _ *struct{}) (*CreateGuestOutput, error) {
		ip, _ := ctx.Value(clientIPKey{}).(string)
		t, err := c.CreateGuest(ctx, ip)
		if errors.Is(err, ErrGuestLimitReached) {
			return nil, apierr.RoleRefusal("create guest", errcode.GuestLimitReached,
				"no more trial accounts can be made right now; sign up free to start instead")
		}
		if err != nil {
			return nil, apierr.ProblemFor("create guest", err)
		}
		return &CreateGuestOutput{Body: guestSessionFrom(t)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "claimGuest",
		Method:      http.MethodPost,
		Path:        "/api/guest/claim",
		Middlewares: huma.Middlewares{protect},
		Security:    secured,
		Summary:     "Turn the caller's guest account into a member",
		Description: "The guest signs up in place: the same account, so its plan and " +
			"everything in it are kept, gets the name, email and password given and becomes " +
			"a member. Validated as sign-up is. Returns a fresh token pair, as sign-in does. " +
			"403 when the caller isn't a guest; 409 when the email is taken (the account " +
			"stays a guest).",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden,
			http.StatusConflict, http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *ClaimGuestInput) (*ClaimGuestOutput, error) {
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor("claim guest", apierr.ErrNoIdentity())
		}
		t, err := c.ClaimGuest(ctx, userID, ClaimInput{
			Name: in.Body.Name, Email: in.Body.Email, Password: in.Body.Password,
		})
		if err != nil {
			return nil, apierr.ProblemFor("claim guest", err)
		}
		return &ClaimGuestOutput{Body: authResponseFromProto(tokensToProto(t))}, nil
	})
}

type clientIPKey struct{}

// withClientIP hands the handler gin's ClientIP, which the per-IP bound counts
// by (FS-Y3QMN R21).
func withClientIP(ctx huma.Context, next func(huma.Context)) {
	next(huma.WithValue(ctx, clientIPKey{}, humagin.Unwrap(ctx).ClientIP()))
}
