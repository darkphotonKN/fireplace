package insights

import (
	"context"
	"errors"
	"reflect"
	"testing"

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

// memVideoStore is a VideoStore over a map.
type memVideoStore struct {
	byPlan map[uuid.UUID][]Video
	saves  int
}

func newMemVideoStore() *memVideoStore { return &memVideoStore{byPlan: map[uuid.UUID][]Video{}} }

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

type stubVideos struct{ asked int }

func (s *stubVideos) FindVideos(ctx context.Context, terms []string) ([]Video, error) {
	s.asked++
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
