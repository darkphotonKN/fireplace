package authgw

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"testing"
	"time"

	eventspb "github.com/darkphotonKN/fireplace/common/api/proto/events"
	commonauth "github.com/darkphotonKN/fireplace/common/auth"
	commonbroker "github.com/darkphotonKN/fireplace/common/broker"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/entitlements"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/proto"
)

const testJWTSecret = "test-secret"

// fakeRepo answers GetByID only. Refresh touches nothing else, and an embedded
// nil Repository makes any other call panic rather than pass quietly.
type fakeRepo struct {
	Repository
	user *User
	err  error
}

func (f fakeRepo) GetByID(context.Context, uuid.UUID) (*User, error) {
	return f.user, f.err
}

func mint(t *testing.T, tokenType commonauth.TokenType, userID uuid.UUID, ttl time.Duration) string {
	t.Helper()
	tok, err := commonauth.GenerateJWT(userID, tokenType, testJWTSecret, ttl)
	if err != nil {
		t.Fatalf("mint token: %v", err)
	}
	return tok
}

func TestRefresh_DeletedUser_ReturnsUnauthorized(t *testing.T) {
	notFound := fmt.Errorf("get user by id: %w", commonconstants.ErrNotFound)
	svc := NewService(fakeRepo{err: notFound}, nil, testJWTSecret, 0, 0)

	_, err := svc.Refresh(context.Background(), mint(t, commonauth.TokenTypeRefresh, uuid.New(), time.Hour))

	if !errors.Is(err, commonconstants.ErrUnauthorized) {
		t.Fatalf("want ErrUnauthorized, got %v", err)
	}
	// The difference between "deleted" and "bad token" is never exposed (R4).
	if errors.Is(err, commonconstants.ErrNotFound) {
		t.Errorf("the not-found cause must not survive into the result: %v", err)
	}
}

func TestRefresh_RepositoryFailure_StaysWrappedAndNotUnauthorized(t *testing.T) {
	outage := errors.New("connection refused")
	svc := NewService(fakeRepo{err: outage}, nil, testJWTSecret, 0, 0)

	_, err := svc.Refresh(context.Background(), mint(t, commonauth.TokenTypeRefresh, uuid.New(), time.Hour))

	if !errors.Is(err, outage) {
		t.Fatalf("want the repository error wrapped, got %v", err)
	}
	if errors.Is(err, commonconstants.ErrUnauthorized) {
		t.Errorf("an outage must not read as a rejected token: %v", err)
	}
}

func TestRefresh_BadToken_ReturnsUnauthorized(t *testing.T) {
	userID := uuid.New()
	cases := map[string]string{
		"garbage":      "not-a-jwt",
		"empty":        "",
		"expired":      mint(t, commonauth.TokenTypeRefresh, userID, -time.Minute),
		"access token": mint(t, commonauth.TokenTypeAccess, userID, time.Hour),
	}
	for name, token := range cases {
		t.Run(name, func(t *testing.T) {
			// A user exists, so only the token check can refuse.
			svc := NewService(fakeRepo{user: &User{ID: userID}}, nil, testJWTSecret, 0, 0)
			if _, err := svc.Refresh(context.Background(), token); !errors.Is(err, commonconstants.ErrUnauthorized) {
				t.Fatalf("want ErrUnauthorized, got %v", err)
			}
		})
	}
}

// The window slides: a token with almost nothing left yields a full lifetime,
// measured from the exchange, and the result can itself be exchanged (R5).
func TestRefresh_NearlyExpiredToken_IssuesFullLifetimeThatChains(t *testing.T) {
	userID := uuid.New()
	const refreshTTL = 720 * time.Hour
	svc := NewService(fakeRepo{user: &User{ID: userID}}, nil, testJWTSecret, time.Hour, refreshTTL)

	first, err := svc.Refresh(context.Background(), mint(t, commonauth.TokenTypeRefresh, userID, time.Minute))
	if err != nil {
		t.Fatalf("first exchange: %v", err)
	}

	claims, err := commonauth.ParseToken(first.RefreshToken, testJWTSecret)
	if err != nil {
		t.Fatalf("parse new refresh token: %v", err)
	}
	exp, err := claims.GetExpirationTime()
	if err != nil {
		t.Fatalf("read exp: %v", err)
	}
	if remaining := time.Until(exp.Time); remaining < refreshTTL-time.Minute || remaining > refreshTTL {
		t.Errorf("new refresh token has %v left, want about %v", remaining, refreshTTL)
	}
	if first.RefreshExpiresIn != refreshTTL {
		t.Errorf("RefreshExpiresIn: want %v, got %v", refreshTTL, first.RefreshExpiresIn)
	}
	if got, err := commonauth.ValidateRefreshToken(first.RefreshToken, testJWTSecret); err != nil || got != userID {
		t.Errorf("new refresh token: want user %s, got %s (err %v)", userID, got, err)
	}

	if _, err := svc.Refresh(context.Background(), first.RefreshToken); err != nil {
		t.Errorf("the new refresh token must itself be exchangeable: %v", err)
	}
}

func TestNewService_ZeroTTLs_FallBackToConstDefaults(t *testing.T) {
	userID := uuid.New()
	svc := NewService(fakeRepo{user: &User{ID: userID}}, nil, testJWTSecret, 0, 0)

	tokens, err := svc.Refresh(context.Background(), mint(t, commonauth.TokenTypeRefresh, userID, time.Hour))
	if err != nil {
		t.Fatalf("refresh: %v", err)
	}
	if tokens.AccessExpiresIn != time.Hour {
		t.Errorf("access fallback: want 1h, got %v", tokens.AccessExpiresIn)
	}
	if tokens.RefreshExpiresIn != 720*time.Hour {
		t.Errorf("refresh fallback: want 720h, got %v", tokens.RefreshExpiresIn)
	}
}

// emailRepo answers GetByEmail with one user, whatever the email.
type emailRepo struct {
	Repository
	user *User
}

func (f emailRepo) GetByEmail(context.Context, string) (*User, error) { return f.user, nil }

// FS-Y3QMN R3: a row with no password (a guest reads with hash "") never signs
// in, whatever password is sent, the empty one included.
func TestSignIn_NoPasswordHash_NeverAuthenticates(t *testing.T) {
	svc := NewService(emailRepo{user: &User{ID: uuid.New(), Name: "Guest"}}, nil, testJWTSecret, 0, 0)

	for _, pw := range []string{"", "anything"} {
		if _, err := svc.SignIn(context.Background(), &SignInInput{Email: "", Password: pw}); !errors.Is(err, commonconstants.ErrUnauthorized) {
			t.Errorf("SignIn(password %q) err = %v, want ErrUnauthorized", pw, err)
		}
	}
}

// --- guests (FS-Y3QMN R20–R26) -----------------------------------------------

// guestRepo keeps users in memory for the guest paths: create, count, claim
// and delete.
type guestRepo struct {
	Repository
	users      map[uuid.UUID]*User
	roles      map[uuid.UUID]string
	guestCount int // what CountGuestsSince answers
	countSince time.Time
	deleted    []uuid.UUID
	claims     int // ClaimGuest calls
}

func newGuestRepo() *guestRepo {
	return &guestRepo{users: map[uuid.UUID]*User{}, roles: map[uuid.UUID]string{}}
}

func (r *guestRepo) CreateGuest(_ context.Context, u *User) error {
	u.ID = uuid.New()
	r.users[u.ID] = u
	r.roles[u.ID] = "guest"
	return nil
}

func (r *guestRepo) CountGuestsSince(_ context.Context, since time.Time) (int, error) {
	r.countSince = since
	return r.guestCount, nil
}

func (r *guestRepo) Delete(_ context.Context, id uuid.UUID) error {
	delete(r.users, id)
	r.deleted = append(r.deleted, id)
	return nil
}

func (r *guestRepo) IsGuest(_ context.Context, id uuid.UUID) (bool, error) {
	return r.roles[id] == "guest", nil
}

func (r *guestRepo) ClaimGuest(_ context.Context, in *ClaimParams) (*User, error) {
	r.claims++
	u, ok := r.users[in.ID]
	if !ok || r.roles[in.ID] != "guest" {
		return nil, commonconstants.ErrForbidden
	}
	for _, other := range r.users {
		if other.Email == in.Email {
			return nil, commonconstants.ErrDuplicateResource
		}
	}
	u.Name, u.Email, u.HashedPassword = in.Name, in.Email, in.HashedPassword
	r.roles[in.ID] = "member"
	return u, nil
}

// fakeGuestPlans records the plan made for a guest, or fails.
type fakeGuestPlans struct {
	err      error
	owner    uuid.UUID
	ctxUser  uuid.UUID
	name     string
	planType string
	planID   uuid.UUID
}

func (f *fakeGuestPlans) CreatePlan(ctx context.Context, owner uuid.UUID, name, planType string) (uuid.UUID, error) {
	f.owner, f.name, f.planType = owner, name, planType
	f.ctxUser, _ = auth.UserIDFromCtx(ctx)
	if f.err != nil {
		return uuid.Nil, f.err
	}
	f.planID = uuid.New()
	return f.planID, nil
}

type bounds entitlements.GuestBounds

func (b bounds) GuestBounds() entitlements.GuestBounds { return entitlements.GuestBounds(b) }

// recordingPublisher records the routing keys published, the user each
// user.deleted names, and whether any publish ran on a dead context.
type recordingPublisher struct {
	keys        []string
	deleted     []uuid.UUID
	deadCtxKeys []string
}

func (p *recordingPublisher) PublishWithContext(ctx context.Context, _, key string, msg commonbroker.Message) error {
	p.keys = append(p.keys, key)
	if ctx.Err() != nil {
		p.deadCtxKeys = append(p.deadCtxKeys, key)
	}
	if key == commonconstants.UserDeleted {
		var ev eventspb.UserDeletedEvent
		if err := proto.Unmarshal(msg.Body, &ev); err != nil {
			return err
		}
		p.deleted = append(p.deleted, uuid.MustParse(ev.Id))
	}
	return nil
}

var noon = time.Date(2026, 12, 12, 12, 0, 0, 0, time.UTC)

func newGuests(repo *guestRepo, plans GuestPlans, b bounds) *Guests {
	svc := NewService(repo, &recordingPublisher{}, testJWTSecret, time.Hour, 720*time.Hour)
	now := func() time.Time { return noon }
	return NewGuests(svc, plans, b, NewGuestLimiter(now), now)
}

func TestCreateGuest_MakesTheGuestItsPlanAndTokens(t *testing.T) {
	repo, plans := newGuestRepo(), &fakeGuestPlans{}
	g := newGuests(repo, plans, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})

	got, err := g.CreateGuest(context.Background(), "1.1.1.1")
	if err != nil {
		t.Fatalf("CreateGuest: %v", err)
	}
	u := repo.users[got.User.ID]
	if u == nil || u.Name != "Guest" || u.Email != "" || u.HashedPassword != "" {
		t.Fatalf("guest row = %+v, want name Guest, no email, no password", u)
	}
	// The plan is the guest's own, made as the guest (ADR-0001).
	if plans.owner != u.ID || plans.ctxUser != u.ID || plans.name != "My free plan" || plans.planType != "project" {
		t.Errorf("plan made for owner %s as %s, %q/%q; want the guest, \"My free plan\", project",
			plans.owner, plans.ctxUser, plans.name, plans.planType)
	}
	if got.PlanID != plans.planID {
		t.Errorf("PlanID = %s, want %s", got.PlanID, plans.planID)
	}
	if id, err := commonauth.ValidateRefreshToken(got.RefreshToken, testJWTSecret); err != nil || id != u.ID {
		t.Errorf("refresh token for %s (%v), want the guest", id, err)
	}
	if got.AccessExpiresIn != time.Hour || got.RefreshExpiresIn != 720*time.Hour {
		t.Errorf("lifetimes %v/%v, want sign-in's", got.AccessExpiresIn, got.RefreshExpiresIn)
	}
	if pub := g.svc.publishCh.(*recordingPublisher); !slices.Equal(pub.keys, []string{commonconstants.UserCreated}) {
		t.Errorf("published %v, want one user.created", pub.keys)
	}
	// The global bound counts from 00:00 UTC of the server's day.
	if want := time.Date(2026, 12, 12, 0, 0, 0, 0, time.UTC); !repo.countSince.Equal(want) {
		t.Errorf("counted guests since %v, want %v", repo.countSince, want)
	}
}

// R22: all or nothing. A failed plan create deletes the guest and answers
// the plan's failure, with no tokens.
func TestCreateGuest_PlanCreateFails_LeavesNoGuest(t *testing.T) {
	repo := newGuestRepo()
	down := status.Error(codes.Unavailable, "plan-service down")
	g := newGuests(repo, &fakeGuestPlans{err: down}, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})

	got, err := g.CreateGuest(context.Background(), "1.1.1.1")
	if got != nil || status.Code(err) != codes.Unavailable {
		t.Fatalf("CreateGuest = %v, %v; want no session and the plan's Unavailable", got, err)
	}
	if len(repo.users) != 0 || len(repo.deleted) != 1 {
		t.Errorf("%d guest rows remain, %d deleted; want none remaining", len(repo.users), len(repo.deleted))
	}

	// The plan may exist anyway (an ambiguous failure after plan-service
	// committed): user.deleted for the guest lets its owners cascade it.
	if pub := g.svc.publishCh.(*recordingPublisher); !slices.Equal(pub.deleted, repo.deleted) {
		t.Errorf("published user.deleted for %v, want the deleted guest %v", pub.deleted, repo.deleted)
	}

	// The failed attempt didn't use the IP's allowance.
	g.plans = &fakeGuestPlans{}
	for i := 0; i < 3; i++ {
		if _, err := g.CreateGuest(context.Background(), "1.1.1.1"); err != nil {
			t.Fatalf("creation %d after a failed one: %v", i+1, err)
		}
	}
}

// R22: a plan create that fails ambiguously, the caller gone before
// plan-service answered, may have committed the plan. The guest is still
// deleted and user.deleted still published, on a context that outlives the
// request, so plan-service and insights-service delete what it owned.
func TestCreateGuest_RequestCancelledDuringPlanCreate_PublishesUserDeleted(t *testing.T) {
	repo := newGuestRepo()
	ctx, cancel := context.WithCancel(context.Background())
	plans := &cancellingGuestPlans{cancel: cancel}
	g := newGuests(repo, plans, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})

	if _, err := g.CreateGuest(ctx, "1.1.1.1"); status.Code(err) != codes.Canceled {
		t.Fatalf("CreateGuest err = %v, want the plan's Canceled", err)
	}
	pub := g.svc.publishCh.(*recordingPublisher)
	if len(repo.deleted) != 1 || !slices.Equal(pub.deleted, []uuid.UUID{plans.owner}) {
		t.Fatalf("deleted %v, published user.deleted for %v; want both the guest %s", repo.deleted, pub.deleted, plans.owner)
	}
	if len(pub.deadCtxKeys) != 0 {
		t.Errorf("published %v on the cancelled request's context, want a context that outlives it", pub.deadCtxKeys)
	}
}

// cancellingGuestPlans is a plan create whose caller goes away mid-call: it
// cancels the request and answers Canceled, as a cancelled gRPC call does.
type cancellingGuestPlans struct {
	cancel context.CancelFunc
	owner  uuid.UUID
}

func (c *cancellingGuestPlans) CreatePlan(_ context.Context, owner uuid.UUID, _, _ string) (uuid.UUID, error) {
	c.owner = owner
	c.cancel()
	return uuid.Nil, status.Error(codes.Canceled, "context canceled")
}

// R21: over either bound → ErrGuestLimitReached, nothing created.
func TestCreateGuest_OverABound_IsRefused(t *testing.T) {
	t.Run("per IP", func(t *testing.T) {
		repo := newGuestRepo()
		g := newGuests(repo, &fakeGuestPlans{}, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})
		for i := 0; i < 3; i++ {
			if _, err := g.CreateGuest(context.Background(), "1.1.1.1"); err != nil {
				t.Fatalf("creation %d: %v", i+1, err)
			}
		}
		if _, err := g.CreateGuest(context.Background(), "1.1.1.1"); !errors.Is(err, ErrGuestLimitReached) {
			t.Fatalf("fourth creation err = %v, want ErrGuestLimitReached", err)
		}
		if len(repo.users) != 3 {
			t.Errorf("%d guests, want 3", len(repo.users))
		}
	})
	t.Run("per day", func(t *testing.T) {
		repo := newGuestRepo()
		repo.guestCount = 100
		g := newGuests(repo, &fakeGuestPlans{}, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})
		if _, err := g.CreateGuest(context.Background(), "1.1.1.1"); !errors.Is(err, ErrGuestLimitReached) {
			t.Fatalf("101st guest err = %v, want ErrGuestLimitReached", err)
		}
		if len(repo.users) != 0 {
			t.Errorf("%d guests made, want none", len(repo.users))
		}
		// Refused by the global bound: the IP's slot was given back.
		repo.guestCount = 0
		for i := 0; i < 3; i++ {
			if _, err := g.CreateGuest(context.Background(), "1.1.1.1"); err != nil {
				t.Fatalf("creation %d: %v", i+1, err)
			}
		}
	})
}

// R24, R25: a claim validates as sign-up does, makes the row a member with a
// password that signs in, and returns fresh tokens for the same id.
func TestClaimGuest(t *testing.T) {
	repo := newGuestRepo()
	g := newGuests(repo, &fakeGuestPlans{}, bounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100})
	ctx := context.Background()
	guest, err := g.CreateGuest(ctx, "1.1.1.1")
	if err != nil {
		t.Fatalf("CreateGuest: %v", err)
	}
	id := guest.User.ID

	for name, in := range map[string]ClaimInput{
		"no name":     {Email: "a@b.test", Password: "pw"},
		"no email":    {Name: "Ana", Password: "pw"},
		"no password": {Name: "Ana", Email: "a@b.test"},
	} {
		if _, err := g.ClaimGuest(ctx, id, in); !errors.Is(err, commonconstants.ErrInvalidInput) {
			t.Errorf("%s: err = %v, want ErrInvalidInput", name, err)
		}
	}

	got, err := g.ClaimGuest(ctx, id, ClaimInput{Name: "Ana", Email: "a@b.test", Password: "pw"})
	if err != nil {
		t.Fatalf("ClaimGuest: %v", err)
	}
	if got.User.ID != id || got.User.Email != "a@b.test" || got.User.Name != "Ana" || repo.roles[id] != "member" {
		t.Errorf("claimed user %+v role %s; want the same id, Ana, a@b.test, member", got.User, repo.roles[id])
	}
	if uid, err := commonauth.ValidateRefreshToken(got.RefreshToken, testJWTSecret); err != nil || uid != id {
		t.Errorf("refresh token for %s (%v), want %s", uid, err, id)
	}
	if bcrypt.CompareHashAndPassword([]byte(repo.users[id].HashedPassword), []byte("pw")) != nil {
		t.Error("the stored password is not a bcrypt hash of the one given")
	}

	// A member is refused on a role read, before the password is hashed: the
	// claim's write, and the bcrypt it needs, are never reached.
	repo.claims = 0
	if _, err := g.ClaimGuest(ctx, id, ClaimInput{Name: "Ana", Email: "c@d.test", Password: "pw"}); !errors.Is(err, commonconstants.ErrForbidden) {
		t.Errorf("claim by a member err = %v, want ErrForbidden", err)
	}
	if repo.claims != 0 {
		t.Errorf("a member's claim reached the write %d times, want refused before hashing", repo.claims)
	}
}
