package insights

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/google/uuid"
)

type stubPlans struct{}

func (stubPlans) GetPlanContext(ctx context.Context, planID, userID uuid.UUID) (*PlanContext, error) {
	return &PlanContext{Focus: "Learn Go"}, nil
}

// countingPlans is a PlanGateway that counts its calls: building a prompt
// starts with one, so a read that asks has started a generation.
type countingPlans struct{ asked int }

func (c *countingPlans) GetPlanContext(ctx context.Context, planID, userID uuid.UUID) (*PlanContext, error) {
	c.asked++
	return &PlanContext{Focus: "Learn Go"}, nil
}

// memVideoStore is a VideoStore over maps. Refresh spends are counted per
// user and day, capped at VideoRefreshCap like the Postgres store.
type memVideoStore struct {
	byPlan map[uuid.UUID][]Video
	saves  int
	spent  map[string]int
}

func newMemVideoStore() *memVideoStore {
	return &memVideoStore{byPlan: map[uuid.UUID][]Video{}, spent: map[string]int{}}
}

func refreshKey(userID uuid.UUID, day time.Time) string {
	return userID.String() + "/" + day.Format(time.DateOnly)
}

func (m *memVideoStore) SpendRefresh(ctx context.Context, userID uuid.UUID, day time.Time) error {
	k := refreshKey(userID, day)
	if m.spent[k] >= VideoRefreshCap {
		return ErrVideoRefreshLimitReached
	}
	m.spent[k]++
	return nil
}

func (m *memVideoStore) ReturnRefresh(ctx context.Context, userID uuid.UUID, day time.Time) error {
	if k := refreshKey(userID, day); m.spent[k] > 0 {
		m.spent[k]--
	}
	return nil
}

// spentToday is how many refreshes userID has spent on the server's UTC day.
func (m *memVideoStore) spentToday(userID uuid.UUID) int {
	return m.spent[refreshKey(userID, time.Now().UTC())]
}

func (m *memVideoStore) GetVideos(ctx context.Context, planID uuid.UUID) ([]Video, error) {
	return m.byPlan[planID], nil
}

func (m *memVideoStore) SaveVideos(ctx context.Context, planID uuid.UUID, videos []Video) error {
	m.saves++
	m.byPlan[planID] = videos
	return nil
}

// callRecorder is a ContentGenerator that keeps the Call of every request.
type callRecorder struct {
	out   string
	err   error
	calls []ai.Call
}

func (r *callRecorder) Generate(ctx context.Context, call ai.Call, prompt string) (string, error) {
	r.calls = append(r.calls, call)
	return r.out, r.err
}

type stubVideos struct {
	asked int
	err   error
}

func (s *stubVideos) FindVideos(ctx context.Context, terms []string) ([]Video, error) {
	s.asked++
	if s.err != nil {
		return nil, s.err
	}
	return []Video{{Title: "v"}}, nil
}

// Every legacy model call names its ledger kind, plan and user, so the
// metered generator can record it (FS-02JBZ R31, A4).
func TestService_LegacyGeneratorsAttributeTheirCalls(t *testing.T) {
	planID, userID := uuid.New(), uuid.New()
	tests := []struct {
		name      string
		run       func(s *Service) error
		gen       func(checklist, terms *callRecorder) *callRecorder
		wantKind  ai.Kind
		wantCalls int
	}{
		{"single checklist suggestion", func(s *Service) error {
			_, err := s.GenerateSuggestion(context.Background(), planID, userID)
			return err
		}, func(c, _ *callRecorder) *callRecorder { return c }, ai.KindChecklistSuggestion, 1},
		{"video search terms", func(s *Service) error {
			_, err := s.RefreshSuggestedVideos(context.Background(), planID, userID)
			return err
		}, func(_, v *callRecorder) *callRecorder { return v }, ai.KindVideoTerms, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			checklist, terms := &callRecorder{out: "Do it"}, &callRecorder{out: "go tutorial"}
			svc := NewService(stubPlans{}, checklist, terms, &stubVideos{}, newMemVideoStore(), nil, nil, nil)

			if err := tt.run(svc); err != nil {
				t.Fatal(err)
			}

			got := tt.gen(checklist, terms).calls
			want := ai.Call{Kind: tt.wantKind, PlanID: planID, UserID: userID}
			if len(got) != tt.wantCalls {
				t.Fatalf("calls = %d, want %d", len(got), tt.wantCalls)
			}
			for _, c := range got {
				if c != want {
					t.Fatalf("call = %+v, want %+v", c, want)
				}
			}
		})
	}
}

func TestService_BudgetExhaustionReachesTheCaller(t *testing.T) {
	refused := &callRecorder{err: ai.ErrBudgetExhausted}
	videos := &stubVideos{}
	store := newMemVideoStore()
	planID := uuid.New()
	kept := []Video{{Title: "found last time"}}
	store.byPlan[planID] = kept
	svc := NewService(stubPlans{}, refused, refused, videos, store, nil, nil, nil)
	ctx := context.Background()

	if _, err := svc.GenerateSuggestion(ctx, uuid.New(), uuid.New()); !errors.Is(err, ai.ErrBudgetExhausted) {
		t.Fatalf("suggestion err = %v, want ErrBudgetExhausted", err)
	}
	if _, err := svc.RefreshSuggestedVideos(ctx, planID, uuid.New()); !errors.Is(err, ai.ErrBudgetExhausted) {
		t.Fatalf("videos err = %v, want ErrBudgetExhausted", err)
	}
	if videos.asked != 0 {
		t.Fatal("the video finder ran after the search terms were refused")
	}
	if store.saves != 0 || !reflect.DeepEqual(store.byPlan[planID], kept) {
		t.Fatalf("stored videos = %v after %d saves, want the last set kept", store.byPlan[planID], store.saves)
	}
}

// ADR-0019 clause 2: the plan page's read of its videos returns what is
// stored, or nothing, and never asks plan-service for a prompt, the model for
// search terms or the finder for videos.
func TestService_GetSuggestedVideosNeverGenerates(t *testing.T) {
	stored := []Video{{Title: "Go concurrency", URL: "https://youtu.be/abc"}}
	tests := []struct {
		name   string
		stored []Video
		want   []Video
	}{
		{"nothing stored is an empty list", nil, []Video{}},
		{"stored videos are returned as stored", stored, stored},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plans, checklist, terms, finder := &countingPlans{}, &callRecorder{}, &callRecorder{out: "go"}, &stubVideos{}
			store := newMemVideoStore()
			planID := uuid.New()
			if tt.stored != nil {
				store.byPlan[planID] = tt.stored
			}
			svc := NewService(plans, checklist, terms, finder, store, nil, nil, nil)

			got, err := svc.GetSuggestedVideos(context.Background(), planID, uuid.New())
			if err != nil {
				t.Fatal(err)
			}

			if got == nil || !reflect.DeepEqual(got, tt.want) {
				t.Fatalf("videos = %#v, want %#v", got, tt.want)
			}
			if plans.asked != 0 || len(checklist.calls) != 0 || len(terms.calls) != 0 || finder.asked != 0 {
				t.Fatalf("read generated: plan context %d, model %d, finder %d",
					plans.asked, len(checklist.calls)+len(terms.calls), finder.asked)
			}
		})
	}
}

// ADR-0019 clause 1: Refresh videos is the press that spends. It generates the
// terms once, finds the videos, stores them for the plan in place of the last
// set, and the next read serves them without generating again.
func TestService_RefreshSuggestedVideosStoresWhatTheNextReadServes(t *testing.T) {
	terms, finder, store := &callRecorder{out: "go tutorial\n\ngo channels\n"}, &stubVideos{}, newMemVideoStore()
	planID, userID := uuid.New(), uuid.New()
	store.byPlan[planID] = []Video{{Title: "stale"}}
	svc := NewService(stubPlans{}, &callRecorder{}, terms, finder, store, nil, nil, nil)
	ctx := context.Background()

	refreshed, err := svc.RefreshSuggestedVideos(ctx, planID, userID)
	if err != nil {
		t.Fatal(err)
	}
	read, err := svc.GetSuggestedVideos(ctx, planID, userID)
	if err != nil {
		t.Fatal(err)
	}

	want := []Video{{Title: "v"}}
	if !reflect.DeepEqual(refreshed, want) || !reflect.DeepEqual(read, want) {
		t.Fatalf("refreshed = %v, read = %v, want both %v", refreshed, read, want)
	}
	if len(terms.calls) != 1 || finder.asked != 1 || store.saves != 1 {
		t.Fatalf("model %d, finder %d, saves %d; want 1 each", len(terms.calls), finder.asked, store.saves)
	}
}

// A person gets VideoRefreshCap refreshes a UTC day across all their plans, so
// one account cannot spend the platform's token budget on videos. The next is
// refused before the model is asked, and the stored set is untouched.
func TestService_RefreshSuggestedVideosIsCappedPerUserPerDay(t *testing.T) {
	terms, finder, store := &callRecorder{out: "go"}, &stubVideos{}, newMemVideoStore()
	svc := NewService(stubPlans{}, &callRecorder{}, terms, finder, store, nil, nil, nil)
	ctx := context.Background()
	user, planA, planB := uuid.New(), uuid.New(), uuid.New()

	for i := range VideoRefreshCap {
		plan := planA
		if i%2 == 1 {
			plan = planB // a second plan does not reset the count
		}
		if _, err := svc.RefreshSuggestedVideos(ctx, plan, user); err != nil {
			t.Fatalf("refresh %d: %v", i+1, err)
		}
	}
	kept := store.byPlan[planA]
	calls, saves := len(terms.calls), store.saves

	_, err := svc.RefreshSuggestedVideos(ctx, planA, user)
	if !errors.Is(err, ErrVideoRefreshLimitReached) {
		t.Fatalf("refresh %d = %v, want ErrVideoRefreshLimitReached", VideoRefreshCap+1, err)
	}
	if len(terms.calls) != calls || finder.asked != VideoRefreshCap || store.saves != saves {
		t.Fatalf("over the cap: %d new model calls, finder %d, %d new saves; want none",
			len(terms.calls)-calls, finder.asked, store.saves-saves)
	}
	if !reflect.DeepEqual(store.byPlan[planA], kept) {
		t.Fatalf("stored videos = %v, want %v kept", store.byPlan[planA], kept)
	}

	if _, err := svc.RefreshSuggestedVideos(ctx, planA, uuid.New()); err != nil {
		t.Fatalf("another member's refresh = %v, want it allowed: the cap is per person", err)
	}
}

// A refresh that stores nothing (the token budget refused, the model or the
// finder failed) gives its spend back, so failures never use up the cap. A
// plan the caller can't read spends nothing.
func TestService_AFailedRefreshDoesNotCount(t *testing.T) {
	ctx := context.Background()
	user, plan := uuid.New(), uuid.New()
	cases := map[string]*Service{}

	refusedStore := newMemVideoStore()
	cases["budget refused"] = NewService(stubPlans{}, &callRecorder{}, &callRecorder{err: ai.ErrBudgetExhausted}, &stubVideos{}, refusedStore, nil, nil, nil)
	finderStore := newMemVideoStore()
	cases["finder failed"] = NewService(stubPlans{}, &callRecorder{}, &callRecorder{out: "go"}, &stubVideos{err: errors.New("youtube down")}, finderStore, nil, nil, nil)
	missingStore := newMemVideoStore()
	cases["plan not found"] = NewService(missingPlans{}, &callRecorder{}, &callRecorder{out: "go"}, &stubVideos{}, missingStore, nil, nil, nil)
	stores := map[string]*memVideoStore{"budget refused": refusedStore, "finder failed": finderStore, "plan not found": missingStore}

	for name, svc := range cases {
		t.Run(name, func(t *testing.T) {
			for range VideoRefreshCap + 1 {
				if _, err := svc.RefreshSuggestedVideos(ctx, plan, user); err == nil || errors.Is(err, ErrVideoRefreshLimitReached) {
					t.Fatalf("refresh = %v, want the failure itself", err)
				}
			}
			if got := stores[name].spentToday(user); got != 0 {
				t.Fatalf("spent = %d after failed refreshes, want 0", got)
			}
		})
	}
}

type missingPlans struct{}

func (missingPlans) GetPlanContext(ctx context.Context, planID, userID uuid.UUID) (*PlanContext, error) {
	return nil, errors.New("plan not found")
}
