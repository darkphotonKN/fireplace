package authgw

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	commonauth "github.com/darkphotonKN/fireplace/common/auth"
	commonbroker "github.com/darkphotonKN/fireplace/common/broker"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

// TTL defaults applied when env vars are unset or unparseable.
// A safety net: docker-compose.yml sets both for the deployed stack (FS-ZESEF R11).
const (
	defaultAccessTTL  = time.Hour
	defaultRefreshTTL = 720 * time.Hour
)

type Repository interface {
	Create(ctx context.Context, u *User) error
	GetByID(ctx context.Context, id uuid.UUID) (*User, error)
	GetByEmail(ctx context.Context, email string) (*User, error)
	ListAll(ctx context.Context) ([]*User, error)
	UpdateProfile(ctx context.Context, in *UpdateProfileParams) (*User, error)
	Delete(ctx context.Context, id uuid.UUID) error

	// The guest paths (FS-Y3QMN R20–R25).
	CreateGuest(ctx context.Context, u *User) error
	CountGuestsSince(ctx context.Context, since time.Time) (int, error)
	IsGuest(ctx context.Context, id uuid.UUID) (bool, error)
	ClaimGuest(ctx context.Context, in *ClaimParams) (*User, error)
}

type service struct {
	repo       Repository
	publishCh  commonbroker.Publisher
	jwtSecret  string
	accessTTL  time.Duration
	refreshTTL time.Duration
}

// NewService constructs the auth service. accessTTL / refreshTTL come from
// the env (ACCESS_TOKEN_TTL / REFRESH_TOKEN_TTL) — caller parses them with
// time.ParseDuration. Pass 0 to fall back to the const defaults above.
func NewService(repo Repository, publishCh commonbroker.Publisher, jwtSecret string, accessTTL, refreshTTL time.Duration) *service {
	if accessTTL <= 0 {
		accessTTL = defaultAccessTTL
	}
	if refreshTTL <= 0 {
		refreshTTL = defaultRefreshTTL
	}
	return &service{
		repo:       repo,
		publishCh:  publishCh,
		jwtSecret:  jwtSecret,
		accessTTL:  accessTTL,
		refreshTTL: refreshTTL,
	}
}

// (issueTokens defined below; keeps the field references compact)

func (s *service) SignUp(ctx context.Context, in *SignUpInput) (*AuthTokens, error) {
	if in.Email == "" || in.Password == "" || in.Name == "" {
		return nil, commonconstants.ErrInvalidInput
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("auth: hash password: %w", err)
	}

	u := &User{
		Email:          in.Email,
		Name:           in.Name,
		HashedPassword: string(hashed),
	}
	if err := s.repo.Create(ctx, u); err != nil {
		return nil, fmt.Errorf("auth: sign up: %w", err)
	}

	s.PublishUserCreated(ctx, u)
	return s.issueTokens(u)
}

func (s *service) SignIn(ctx context.Context, in *SignInInput) (*AuthTokens, error) {
	u, err := s.repo.GetByEmail(ctx, in.Email)
	if err != nil {
		// Business decision: a missing account must be indistinguishable from a
		// wrong password so we don't leak which emails are registered.
		if errors.Is(err, commonconstants.ErrNotFound) {
			return nil, commonconstants.ErrUnauthorized
		}
		return nil, fmt.Errorf("auth: sign in: %w", err)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(u.HashedPassword), []byte(in.Password)); err != nil {
		return nil, commonconstants.ErrUnauthorized
	}
	return s.issueTokens(u)
}

func (s *service) Refresh(ctx context.Context, refreshToken string) (*AuthTokens, error) {
	userID, err := commonauth.ValidateRefreshToken(refreshToken, s.jwtSecret)
	if err != nil {
		return nil, commonconstants.ErrUnauthorized
	}
	u, err := s.repo.GetByID(ctx, userID)
	if err != nil {
		// Same decision as SignIn: a deleted user is indistinguishable from a bad
		// token. Anything else stays wrapped, so an outage stays a 500 and is
		// never mistaken for a rejected token.
		if errors.Is(err, commonconstants.ErrNotFound) {
			return nil, commonconstants.ErrUnauthorized
		}
		return nil, fmt.Errorf("auth: refresh: %w", err)
	}
	return s.issueTokens(u)
}

func (s *service) GetUser(ctx context.Context, id uuid.UUID) (*User, error) {
	u, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("auth: get user: %w", err)
	}
	return u, nil
}

func (s *service) ListUsers(ctx context.Context) ([]*User, error) {
	users, err := s.repo.ListAll(ctx)
	if err != nil {
		return nil, fmt.Errorf("auth: list users: %w", err)
	}
	return users, nil
}

func (s *service) UpdateProfile(ctx context.Context, in *UpdateProfileParams) (*User, error) {
	if in.Name != nil && *in.Name == "" {
		return nil, fmt.Errorf("%w: name cannot be empty", commonconstants.ErrInvalidInput)
	}
	u, err := s.repo.UpdateProfile(ctx, in)
	if err != nil {
		return nil, fmt.Errorf("auth: update profile: %w", err)
	}
	s.PublishUserUpdated(ctx, u)
	return u, nil
}

func (s *service) DeleteUser(ctx context.Context, id uuid.UUID) error {
	if err := s.repo.Delete(ctx, id); err != nil {
		return fmt.Errorf("auth: delete user: %w", err)
	}
	s.PublishUserDeleted(ctx, id)
	return nil
}

func (s *service) issueTokens(u *User) (*AuthTokens, error) {
	access, err := commonauth.GenerateJWT(u.ID, commonauth.TokenTypeAccess, s.jwtSecret, s.accessTTL)
	if err != nil {
		return nil, fmt.Errorf("auth: issue access token: %w", err)
	}
	refresh, err := commonauth.GenerateJWT(u.ID, commonauth.TokenTypeRefresh, s.jwtSecret, s.refreshTTL)
	if err != nil {
		return nil, fmt.Errorf("auth: issue refresh token: %w", err)
	}
	return &AuthTokens{
		User:             u,
		AccessToken:      access,
		RefreshToken:     refresh,
		AccessExpiresIn:  s.accessTTL,
		RefreshExpiresIn: s.refreshTTL,
	}, nil
}

// --- guests (FS-Y3QMN R20–R26, ADR-0023) ---------------------------------

// GuestPlanName and GuestPlanType are the one plan a guest gets (R20).
const (
	GuestPlanName = "My free plan"
	GuestPlanType = "project"
	guestName     = "Guest"
)

// ErrGuestLimitReached is a guest creation refused by a bound (R21).
var ErrGuestLimitReached = errors.New("auth: too many new guests")

// GuestPlans makes the guest's plan through plan-service's existing
// CreatePlan. Declared here and satisfied in config, so this package doesn't
// import the plan gateway.
type GuestPlans interface {
	CreatePlan(ctx context.Context, owner uuid.UUID, name, planType string) (uuid.UUID, error)
}

// GuestPolicy is the part of the role policy guest creation reads: its two
// bounds (R21). entitlements.Policy satisfies it.
type GuestPolicy interface {
	GuestBounds() entitlements.GuestBounds
}

// Guests makes guests and turns them into members. It shares the auth
// service's repository, tokens and events, so a guest's session is exactly a
// signed-in one.
type Guests struct {
	svc     *service
	plans   GuestPlans
	policy  GuestPolicy
	limiter *GuestLimiter
	now     func() time.Time
}

// NewGuests builds the guest paths on svc. now (nil: time.Now) picks the UTC
// day the global bound counts.
func NewGuests(svc *service, plans GuestPlans, policy GuestPolicy, limiter *GuestLimiter, now func() time.Time) *Guests {
	if now == nil {
		now = time.Now
	}
	return &Guests{svc: svc, plans: plans, policy: policy, limiter: limiter, now: now}
}

// CreateGuest makes a guest for a caller at clientIP (R20–R22): the per-IP
// bound, then the global per-day bound, then the users row, its token pair,
// and its plan, made as the guest. If the plan can't be made the row is
// deleted and the plan's error returned, so no guest is left without its
// plan. A creation that doesn't happen doesn't count toward the IP's bound.
func (g *Guests) CreateGuest(ctx context.Context, clientIP string) (*GuestTokens, error) {
	b := g.policy.GuestBounds()
	slot, ok := g.limiter.take(clientIP, b.MaxNewPerIPPerHour)
	if !ok {
		return nil, ErrGuestLimitReached
	}
	created := false
	defer func() {
		if !created {
			g.limiter.giveBack(clientIP, slot)
		}
	}()

	now := g.now().UTC()
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, time.UTC)
	n, err := g.svc.repo.CountGuestsSince(ctx, today)
	if err != nil {
		return nil, fmt.Errorf("auth: create guest: %w", err)
	}
	if n >= b.MaxNewPerDay {
		return nil, ErrGuestLimitReached
	}

	u := &User{Name: guestName}
	if err := g.svc.repo.CreateGuest(ctx, u); err != nil {
		return nil, fmt.Errorf("auth: create guest: %w", err)
	}
	tokens, err := g.svc.issueTokens(u)
	if err != nil {
		g.undo(ctx, u.ID)
		return nil, err
	}
	// As the guest: identity rides the context (ADR-0001) as well as the
	// owner argument.
	planID, err := g.plans.CreatePlan(auth.WithUserID(ctx, u.ID), u.ID, GuestPlanName, GuestPlanType)
	if err != nil {
		g.undo(ctx, u.ID)
		return nil, fmt.Errorf("auth: create guest plan: %w", err)
	}

	created = true
	g.svc.PublishUserCreated(ctx, u)
	return &GuestTokens{AuthTokens: *tokens, PlanID: planID}, nil
}

// undo deletes a guest whose creation failed and, as DeleteUser does,
// publishes user.deleted: a plan create that failed ambiguously (a deadline,
// a cancelled caller) may have committed the plan anyway, and plan-service
// and insights-service delete what the guest owned on that event. It runs
// even if the request was cancelled; a failure is logged, never returned
// over the original error.
func (g *Guests) undo(ctx context.Context, id uuid.UUID) {
	ctx = context.WithoutCancel(ctx)
	if err := g.svc.repo.Delete(ctx, id); err != nil {
		slog.ErrorContext(ctx, "create guest: delete the half-made guest", "user_id", id, "err", err)
		return
	}
	g.svc.PublishUserDeleted(ctx, id)
}

// ClaimGuest makes the guest id a member with sign-up's fields and
// validation (R24, R25), keeping its id, and issues a fresh token pair. A
// caller that isn't a guest is ErrForbidden; a taken email is
// ErrDuplicateResource.
//
// A caller that is already no guest is refused on a role read, before the
// bcrypt hash is paid for. The read only short-cuts: the repository's
// conditional UPDATE still decides, so of two racing claims that both read
// guest, exactly one wins.
func (g *Guests) ClaimGuest(ctx context.Context, id uuid.UUID, in ClaimInput) (*AuthTokens, error) {
	if in.Email == "" || in.Password == "" || in.Name == "" {
		return nil, commonconstants.ErrInvalidInput
	}
	isGuest, err := g.svc.repo.IsGuest(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("auth: claim guest: %w", err)
	}
	if !isGuest {
		return nil, fmt.Errorf("%w: %s is not a guest", commonconstants.ErrForbidden, id)
	}
	hashed, err := bcrypt.GenerateFromPassword([]byte(in.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("auth: hash password: %w", err)
	}
	u, err := g.svc.repo.ClaimGuest(ctx, &ClaimParams{
		ID: id, Name: in.Name, Email: in.Email, HashedPassword: string(hashed),
	})
	if err != nil {
		return nil, fmt.Errorf("auth: claim guest: %w", err)
	}
	return g.svc.issueTokens(u)
}
