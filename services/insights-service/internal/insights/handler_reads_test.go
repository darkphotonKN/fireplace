package insights

import (
	"context"
	"testing"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	"github.com/google/uuid"
)

// RPC classes under ADR-0019: only an explicit generation may reach the model;
// a read never does (clause 2), and a write changes stored state without one.
const (
	rpcRead     = "read"
	rpcGenerate = "generate"
	rpcWrite    = "write"
)

// rpcClasses classifies every InsightsService RPC. A new RPC must be added
// here, and a new read RPC must also get a case in
// TestHandler_ReadRPCsNeverReachAGenerator.
var rpcClasses = map[string]string{
	"GenerateSuggestion": rpcGenerate,
	// ADR-0019 clause 2: the plan page reads its stored videos on load;
	// only the user's Refresh videos press generates.
	"GetSuggestedVideos":     rpcRead,
	"RefreshSuggestedVideos": rpcGenerate,
	"PlanMyDay":              rpcGenerate,
	"GetDayPlan":             rpcRead,
	"TickDayPlanEntry":       rpcWrite,
	"UntickDayPlanEntry":     rpcWrite,
	"SetItemRevisions":       rpcWrite,
	// FS-02JBZ R103: saving the day plan setting never draws.
	"SetDayPlanSettings": rpcWrite,
	// FS-KK5FT R5: saving the daily reset never draws and never carries.
	"SetDayPlanReset": rpcWrite,
	// FS-PGG2N R44: a model call made only on the user's press.
	"SummarizeNote": rpcGenerate,
	// FS-QVWTD R15: the custom day plan never draws, on read or write.
	"GetCustomDayPlan":         rpcRead,
	"ListDayPlanCandidates":    rpcRead,
	"AddCustomDayPlanEntry":    rpcWrite,
	"RemoveCustomDayPlanEntry": rpcWrite,
	// FS-BQ6GA R4: Order my day is a model call made only on the user's
	// press; R19, R24: a skip and a focus style save never draw.
	"OrderCustomDayPlan": rpcGenerate,
	"SkipDayPlanEntry":   rpcWrite,
	"SetFocusStyle":      rpcWrite,
	// FS-9UZD3 R12: removing a generated entry never draws.
	"RemoveDayPlanEntry": rpcWrite,
}

// FS-02JBZ R92, A2: the daily brief's RPCs are gone; every RPC left is
// classified, so no read slips in unasserted.
func TestInsightsService_EveryRPCIsClassifiedAndTheBriefIsGone(t *testing.T) {
	served := map[string]bool{}
	for _, m := range pb.InsightsService_ServiceDesc.Methods {
		served[m.MethodName] = true
		if _, ok := rpcClasses[m.MethodName]; !ok {
			t.Errorf("RPC %s is not classified as read, generate or write", m.MethodName)
		}
	}
	for name := range rpcClasses {
		if !served[name] {
			t.Errorf("classified RPC %s is not served", name)
		}
	}
	// SuggestVideos generated on every plan page load (ADR-0019 clause 2).
	for _, gone := range []string{"GetDailyBrief", "RefreshDailyBrief", "SuggestVideos"} {
		if served[gone] {
			t.Errorf("RPC %s is still served (FS-02JBZ R92)", gone)
		}
	}
}

// generatorTrap is an InsightsService whose every method is a generation; a
// read that reaches it has called the model.
type generatorTrap struct{ calls int }

func (g *generatorTrap) GenerateSuggestion(context.Context, uuid.UUID, uuid.UUID) (string, error) {
	g.calls++
	return "", nil
}

func (g *generatorTrap) RefreshSuggestedVideos(context.Context, uuid.UUID, uuid.UUID) ([]Video, error) {
	g.calls++
	return nil, nil
}

// GetSuggestedVideos is the trap's one read: it counts nothing, so a read RPC
// passes only by reaching it. That the service's read never generates is
// TestService_GetSuggestedVideosNeverGenerates.
func (g *generatorTrap) GetSuggestedVideos(context.Context, uuid.UUID, uuid.UUID) ([]Video, error) {
	return nil, nil
}

// ADR-0019 clause 2, FS-02JBZ A1: a read RPC reaches only the read side of the
// services behind it, never a generator. dayplan.Service.GetDayPlan itself
// never generates (dayplan's TestGetDayPlan_NothingStored_IsNotPlannedAndNeverGenerates).
func TestHandler_ReadRPCsNeverReachAGenerator(t *testing.T) {
	reads := map[string]func(h *Handler) error{
		"GetSuggestedVideos": func(h *Handler) error {
			_, err := h.GetSuggestedVideos(context.Background(), &pb.GetSuggestedVideosRequest{
				PlanId: uuid.NewString(), UserId: uuid.NewString(),
			})
			return err
		},
		"GetDayPlan": func(h *Handler) error {
			_, err := h.GetDayPlan(context.Background(), &pb.GetDayPlanRequest{
				PlanId: uuid.NewString(), UserId: uuid.NewString(), Date: "2026-10-25",
			})
			return err
		},
		"GetCustomDayPlan": func(h *Handler) error {
			_, err := h.GetCustomDayPlan(context.Background(), &pb.GetCustomDayPlanRequest{
				PlanId: uuid.NewString(), UserId: uuid.NewString(), Date: "2026-10-25",
			})
			return err
		},
		"ListDayPlanCandidates": func(h *Handler) error {
			_, err := h.ListDayPlanCandidates(context.Background(), &pb.ListDayPlanCandidatesRequest{
				PlanId: uuid.NewString(), UserId: uuid.NewString(),
			})
			return err
		},
	}
	for name, class := range rpcClasses {
		if class == rpcRead && reads[name] == nil {
			t.Errorf("read RPC %s has no case here", name)
		}
	}
	for name, call := range reads {
		t.Run(name, func(t *testing.T) {
			gens, dayPlans, notes := &generatorTrap{}, &fakeDayPlans{}, &fakeNoteSummaries{}

			if err := call(NewHandler(gens, dayPlans, notes)); err != nil {
				t.Fatalf("%s: %v", name, err)
			}

			if gens.calls != 0 || dayPlans.drew || notes.calls != 0 {
				t.Fatalf("%s reached a generator (insights calls %d, PlanMyDay %v, SummarizeNote %d)",
					name, gens.calls, dayPlans.drew, notes.calls)
			}
		})
	}
}
