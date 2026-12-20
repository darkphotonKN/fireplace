package insights

import (
	"context"
	"fmt"
	"testing"
	"time"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/dayplan"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

type fakeDayPlans struct {
	plan    dayplan.DayPlan
	err     error
	gotPlan uuid.UUID
	gotUser uuid.UUID
	gotDate string
	// drew records that PlanMyDay, not GetDayPlan, was called.
	drew bool

	entry    dayplan.Entry
	gotEntry uuid.UUID
	gotItem  *uuid.UUID
	unticked bool

	gotEnabled *bool

	settings    dayplan.Settings
	gotMinutes  *int
	setSettings bool
	gotReset    dayplan.Reset
	setReset    bool

	custom   dayplan.CustomDayPlan
	pickable []dayplan.PickableItem
	gotQ     string
	removed  bool

	outcome dayplan.OrderOutcome
	ordered bool

	gotFocusStyle dayplan.FocusStyle
	setFocusStyle bool

	skipped bool

	removedGenerated bool
}

func (f *fakeDayPlans) OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.OrderOutcome, dayplan.CustomDayPlan, error) {
	f.ordered = true
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.outcome, f.custom, f.err
}

func (f *fakeDayPlans) GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.CustomDayPlan, error) {
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.custom, f.err
}

func (f *fakeDayPlans) AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (dayplan.CustomDayPlan, error) {
	f.gotPlan, f.gotUser, f.gotDate, f.gotItem = planID, userID, date, &itemID
	return f.custom, f.err
}

func (f *fakeDayPlans) RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.removed = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.err
}

func (f *fakeDayPlans) ListPickableItems(ctx context.Context, planID, userID uuid.UUID, q string) ([]dayplan.PickableItem, error) {
	f.gotPlan, f.gotUser, f.gotQ = planID, userID, q
	return f.pickable, f.err
}

func (f *fakeDayPlans) GetDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.DayPlan, error) {
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.plan, f.err
}

func (f *fakeDayPlans) PlanMyDay(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.DayPlan, error) {
	f.drew = true
	f.gotPlan, f.gotUser, f.gotDate = planID, userID, date
	return f.plan, f.err
}

func (f *fakeDayPlans) TickEntry(ctx context.Context, entryID, userID uuid.UUID, itemID *uuid.UUID) (dayplan.Entry, error) {
	f.gotEntry, f.gotUser, f.gotItem = entryID, userID, itemID
	return f.entry, f.err
}

func (f *fakeDayPlans) UntickEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.unticked = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.err
}

func (f *fakeDayPlans) SetItemRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error {
	f.gotPlan, f.gotUser, f.gotItem, f.gotEnabled = planID, userID, &itemID, &enabled
	return f.err
}

func TestHandlerPlanMyDay_MapsThePlannedDayPlan(t *testing.T) {
	planID, userID, item, parent, newParent := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	entryA, entryB := uuid.New(), uuid.New()
	generatedAt := time.Date(2026, 10, 25, 9, 0, 0, 0, time.UTC)
	minutes := 45
	plans := &fakeDayPlans{plan: dayplan.DayPlan{
		Key:     guided.DayKey{PlanID: planID, UserID: userID, Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)},
		Planned: true, Source: dayplan.SourceAI, GeneratedAt: generatedAt, RefreshesRemaining: 2,
		Groups: []dayplan.Group{{Label: "Graphs", Entries: []dayplan.Entry{
			{ID: entryA, Kind: dayplan.EntryExistingItem, ItemID: &item, ParentItemID: &parent, Text: "Solve 3 BFS problems", Reason: "due", Minutes: &minutes},
			{ID: entryB, Kind: dayplan.EntryNewStep, ParentItemID: &newParent, Text: "Do knapsack", Reason: "start"},
		}}},
	}}
	h := NewHandler(nil, plans, nil)

	resp, err := h.PlanMyDay(context.Background(), &pb.PlanMyDayRequest{PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25"})

	if err != nil {
		t.Fatalf("PlanMyDay: %v", err)
	}
	if !plans.drew || plans.gotPlan != planID || plans.gotUser != userID || plans.gotDate != "2026-10-25" {
		t.Fatalf("service drew %v with plan %s user %s date %q", plans.drew, plans.gotPlan, plans.gotUser, plans.gotDate)
	}
	p := resp.GetDayPlan()
	if p.GetPlanId() != planID.String() || p.GetDate() != "2026-10-25" || p.GetStatus() != "planned" || p.GetSource() != "ai" ||
		!p.GetGeneratedAt().AsTime().Equal(generatedAt) || p.GetRefreshesRemaining() != 2 || len(p.GetGroups()) != 1 {
		t.Fatalf("day plan = %v", p)
	}
	g := p.GetGroups()[0]
	a, b := g.GetEntries()[0], g.GetEntries()[1]
	if g.GetLabel() != "Graphs" || a.GetId() != entryA.String() || a.GetKind() != "existing_item" || a.GetItemId() != item.String() ||
		a.GetParentItemId() != parent.String() || a.GetMinutes() != 45 || a.Revision != nil || a.GetTicked() {
		t.Fatalf("existing entry = %v", a)
	}
	if b.GetKind() != "new_step" || b.ItemId != nil || b.GetParentItemId() != newParent.String() || b.Minutes != nil {
		t.Fatalf("new step entry = %v", b)
	}
}

func TestHandlerGetDayPlan_NotPlannedHasNoSourceNoDrawTimeAndNoGroups(t *testing.T) {
	planID, userID := uuid.New(), uuid.New()
	plans := &fakeDayPlans{plan: dayplan.DayPlan{
		Key: guided.DayKey{PlanID: planID, UserID: userID, Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}, Groups: []dayplan.Group{}, RefreshesRemaining: 3,
	}}
	h := NewHandler(nil, plans, nil)

	resp, err := h.GetDayPlan(context.Background(), &pb.GetDayPlanRequest{PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25"})

	if err != nil {
		t.Fatalf("GetDayPlan: %v", err)
	}
	p := resp.GetDayPlan()
	if plans.drew || p.GetStatus() != "not_planned" || p.Source != nil || p.GeneratedAt != nil || len(p.GetGroups()) != 0 || p.GetRefreshesRemaining() != 3 {
		t.Fatalf("day plan = %v, want not_planned with nothing drawn", p)
	}
}

func TestHandlerDayPlan_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		badPlan  bool
		wantCode codes.Code
		wantErr  errcode.Code
	}{
		{"date out of range", fmt.Errorf("x: %w", guided.ErrDateOutOfRange), false, codes.InvalidArgument, errcode.BriefDateOutOfRange},
		{"refresh limit reached", fmt.Errorf("x: %w", guided.ErrRefreshLimitReached), false, codes.ResourceExhausted, errcode.BriefRefreshLimitReached},
		{"plan not found", fmt.Errorf("x: %w", commonconstants.ErrNotFound), false, codes.NotFound, ""},
		{"malformed plan id", nil, true, codes.InvalidArgument, ""},
	}
	for _, tt := range tests {
		for op, call := range map[string]func(h *Handler, planID string) error{
			"GetDayPlan": func(h *Handler, planID string) error {
				_, err := h.GetDayPlan(context.Background(), &pb.GetDayPlanRequest{PlanId: planID, UserId: uuid.NewString(), Date: "2026-10-25"})
				return err
			},
			"PlanMyDay": func(h *Handler, planID string) error {
				_, err := h.PlanMyDay(context.Background(), &pb.PlanMyDayRequest{PlanId: planID, UserId: uuid.NewString(), Date: "2026-10-25"})
				return err
			},
		} {
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				planID := uuid.NewString()
				if tt.badPlan {
					planID = "nope"
				}
				err := call(NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil), planID)

				if status.Code(err) != tt.wantCode {
					t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
				}
				code, ok := commongrpc.DomainCode(err)
				if tt.wantErr != "" && (!ok || code != tt.wantErr) {
					t.Fatalf("domain code = %q (ok %v), want %q", code, ok, tt.wantErr)
				}
				if tt.wantErr == "" && ok {
					t.Fatalf("unexpected domain code %q", code)
				}
			})
		}
	}
}

func TestHandlerTickDayPlanEntry_ForwardsTheCallAndMapsTheTickedEntry(t *testing.T) {
	entryID, userID, item, parent := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	plans := &fakeDayPlans{entry: dayplan.Entry{
		ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, ParentItemID: &parent,
		Text: "Solve the climbing stairs problem", Reason: "start", Ticked: true,
	}}
	h := NewHandler(nil, plans, nil)
	itemStr := item.String()

	resp, err := h.TickDayPlanEntry(context.Background(), &pb.TickDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String(), ItemId: &itemStr})

	if err != nil {
		t.Fatalf("TickDayPlanEntry: %v", err)
	}
	if plans.gotEntry != entryID || plans.gotUser != userID || plans.gotItem == nil || *plans.gotItem != item {
		t.Fatalf("service got entry %s user %s item %v", plans.gotEntry, plans.gotUser, plans.gotItem)
	}
	e := resp.GetEntry()
	if e.GetId() != entryID.String() || e.GetKind() != "existing_item" || e.GetItemId() != item.String() || !e.GetTicked() {
		t.Fatalf("entry = %v, want the ticked entry", e)
	}

	if _, err := h.TickDayPlanEntry(context.Background(), &pb.TickDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()}); err != nil {
		t.Fatal(err)
	}
	if plans.gotItem != nil {
		t.Fatalf("item = %v, want none forwarded when none is sent", plans.gotItem)
	}
}

func TestHandlerUntickDayPlanEntry_ForwardsTheCall(t *testing.T) {
	entryID, userID := uuid.New(), uuid.New()
	plans := &fakeDayPlans{}

	_, err := NewHandler(nil, plans, nil).UntickDayPlanEntry(context.Background(), &pb.UntickDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()})

	if err != nil || !plans.unticked || plans.gotEntry != entryID || plans.gotUser != userID {
		t.Fatalf("untick err %v, service unticked %v entry %s user %s", err, plans.unticked, plans.gotEntry, plans.gotUser)
	}
}

func TestHandlerDayTicks_MapErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		bad      string
		wantCode codes.Code
		wantErr  errcode.Code
	}{
		{"not tickable", fmt.Errorf("x: %w", dayplan.ErrEntryNotTickable), "", codes.FailedPrecondition, errcode.DayPlanEntryNotTickable},
		{"date out of range", fmt.Errorf("x: %w", guided.ErrDateOutOfRange), "", codes.InvalidArgument, errcode.BriefDateOutOfRange},
		{"entry not found", fmt.Errorf("x: %w", dayplan.ErrEntryNotFound), "", codes.NotFound, ""},
		{"malformed entry id", nil, "entry", codes.InvalidArgument, ""},
		{"malformed user id", nil, "user", codes.InvalidArgument, ""},
		{"malformed item id", nil, "item", codes.InvalidArgument, ""},
	}
	for _, tt := range tests {
		for op, call := range map[string]func(h *Handler, entryID, userID string, itemID *string) error{
			"Tick": func(h *Handler, entryID, userID string, itemID *string) error {
				_, err := h.TickDayPlanEntry(context.Background(), &pb.TickDayPlanEntryRequest{EntryId: entryID, UserId: userID, ItemId: itemID})
				return err
			},
			"Untick": func(h *Handler, entryID, userID string, _ *string) error {
				_, err := h.UntickDayPlanEntry(context.Background(), &pb.UntickDayPlanEntryRequest{EntryId: entryID, UserId: userID})
				return err
			},
		} {
			if op == "Untick" && (tt.bad == "item" || tt.wantErr == errcode.DayPlanEntryNotTickable) {
				continue
			}
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				entryID, userID := uuid.NewString(), uuid.NewString()
				var itemID *string
				switch tt.bad {
				case "entry":
					entryID = "nope"
				case "user":
					userID = "nope"
				case "item":
					itemID = ptrTo("nope")
				}
				err := call(NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil), entryID, userID, itemID)

				if status.Code(err) != tt.wantCode {
					t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
				}
				code, ok := commongrpc.DomainCode(err)
				if tt.wantErr != "" && (!ok || code != tt.wantErr) {
					t.Fatalf("domain code = %q (ok %v), want %q", code, ok, tt.wantErr)
				}
				if tt.wantErr == "" && ok {
					t.Fatalf("unexpected domain code %q", code)
				}
			})
		}
	}
}

func ptrTo[T any](v T) *T { return &v }

func TestHandlerTickDayPlanEntry_MapsRevisionAndRevisionsSwitch(t *testing.T) {
	entryID, item := uuid.New(), uuid.New()
	h := NewHandler(nil, &fakeDayPlans{entry: dayplan.Entry{
		ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, Text: "x", Reason: "y", Ticked: true,
		Revision: ptrTo(2), RevisionsEnabled: ptrTo(false),
	}}, nil)

	resp, err := h.TickDayPlanEntry(context.Background(), &pb.TickDayPlanEntryRequest{EntryId: entryID.String(), UserId: uuid.NewString()})

	if err != nil {
		t.Fatal(err)
	}
	if e := resp.GetEntry(); e.Revision == nil || e.GetRevision() != 2 || e.RevisionsEnabled == nil || e.GetRevisionsEnabled() {
		t.Fatalf("entry = %v, want revision 2 and revisions_enabled false", e)
	}

	h = NewHandler(nil, &fakeDayPlans{entry: dayplan.Entry{ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, Text: "x", Reason: "y"}}, nil)
	resp, err = h.TickDayPlanEntry(context.Background(), &pb.TickDayPlanEntryRequest{EntryId: entryID.String(), UserId: uuid.NewString()})
	if err != nil {
		t.Fatal(err)
	}
	if e := resp.GetEntry(); e.RevisionsEnabled != nil {
		t.Fatalf("entry = %v, want revisions_enabled unset when the service leaves it unset", e)
	}
}

func TestHandlerSetItemRevisions_ForwardsTheCall(t *testing.T) {
	planID, userID, item := uuid.New(), uuid.New(), uuid.New()
	plans := &fakeDayPlans{}

	_, err := NewHandler(nil, plans, nil).SetItemRevisions(context.Background(), &pb.SetItemRevisionsRequest{
		PlanId: planID.String(), UserId: userID.String(), ItemId: item.String(), Enabled: true,
	})

	if err != nil || plans.gotPlan != planID || plans.gotUser != userID || plans.gotItem == nil || *plans.gotItem != item ||
		plans.gotEnabled == nil || !*plans.gotEnabled {
		t.Fatalf("err %v; service got plan %s user %s item %v enabled %v", err, plans.gotPlan, plans.gotUser, plans.gotItem, plans.gotEnabled)
	}
}

func TestHandlerSetItemRevisions_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		req      func(*pb.SetItemRevisionsRequest)
		wantCode codes.Code
	}{
		{"item not in the plan", fmt.Errorf("x: %w", dayplan.ErrItemNotFound), nil, codes.NotFound},
		{"plan not accessible", fmt.Errorf("x: %w", commonconstants.ErrNotFound), nil, codes.NotFound},
		{"malformed plan id", nil, func(r *pb.SetItemRevisionsRequest) { r.PlanId = "nope" }, codes.InvalidArgument},
		{"malformed user id", nil, func(r *pb.SetItemRevisionsRequest) { r.UserId = "nope" }, codes.InvalidArgument},
		{"malformed item id", nil, func(r *pb.SetItemRevisionsRequest) { r.ItemId = "nope" }, codes.InvalidArgument},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := &pb.SetItemRevisionsRequest{PlanId: uuid.NewString(), UserId: uuid.NewString(), ItemId: uuid.NewString()}
			if tt.req != nil {
				tt.req(req)
			}
			_, err := NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil).SetItemRevisions(context.Background(), req)

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
		})
	}
}

func (f *fakeDayPlans) SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (dayplan.Settings, error) {
	f.gotPlan, f.gotUser, f.gotMinutes, f.setSettings = planID, userID, dailyMinutes, true
	return f.settings, f.err
}

// FS-02JBZ R101: the setting is mapped onto both day plan responses, in
// every status; unset minutes stay unset on the wire.
func TestHandlerDayPlan_MapsTheSettings(t *testing.T) {
	key := guided.DayKey{PlanID: uuid.New(), UserID: uuid.New(), Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}
	tests := []struct {
		name        string
		settings    dayplan.Settings
		wantAsked   bool
		wantMinutes *int32
	}{
		{"never asked", dayplan.Settings{}, false, nil},
		{"asked, no budget", dayplan.Settings{Asked: true}, true, nil},
		{"asked, 2 hours", dayplan.Settings{Asked: true, DailyMinutes: ptrTo(120)}, true, ptrTo(int32(120))},
	}
	for _, tt := range tests {
		for _, planned := range []bool{false, true} {
			p := dayplan.DayPlan{Key: key, Planned: planned, Groups: []dayplan.Group{}, Settings: tt.settings}
			if planned {
				p.Source, p.GeneratedAt = dayplan.SourceAI, key.Date
			}
			h := NewHandler(nil, &fakeDayPlans{plan: p}, nil)
			get, err := h.GetDayPlan(context.Background(), &pb.GetDayPlanRequest{PlanId: key.PlanID.String(), UserId: key.UserID.String(), Date: "2026-10-25"})
			if err != nil {
				t.Fatal(err)
			}
			draw, err := h.PlanMyDay(context.Background(), &pb.PlanMyDayRequest{PlanId: key.PlanID.String(), UserId: key.UserID.String(), Date: "2026-10-25"})
			if err != nil {
				t.Fatal(err)
			}
			for op, got := range map[string]*pb.DayPlan{"GetDayPlan": get.GetDayPlan(), "PlanMyDay": draw.GetDayPlan()} {
				s := got.GetSettings()
				if s == nil || s.GetAsked() != tt.wantAsked || !equalInt32(s.DailyMinutes, tt.wantMinutes) {
					t.Fatalf("%s %s (planned %v): settings = %v, want asked %v minutes %v", op, tt.name, planned, s, tt.wantAsked, tt.wantMinutes)
				}
			}
		}
	}
}

func TestHandlerSetDayPlanSettings_ForwardsTheCallAndMapsTheSavedSetting(t *testing.T) {
	for _, minutes := range []*int32{ptrTo(int32(90)), nil} {
		planID, userID := uuid.New(), uuid.New()
		saved := dayplan.Settings{Asked: true}
		if minutes != nil {
			saved.DailyMinutes = ptrTo(int(*minutes))
		}
		plans := &fakeDayPlans{settings: saved}

		resp, err := NewHandler(nil, plans, nil).SetDayPlanSettings(context.Background(), &pb.SetDayPlanSettingsRequest{
			PlanId: planID.String(), UserId: userID.String(), DailyMinutes: minutes,
		})

		if err != nil || !plans.setSettings || plans.gotPlan != planID || plans.gotUser != userID {
			t.Fatalf("err %v; service called %v with plan %s user %s", err, plans.setSettings, plans.gotPlan, plans.gotUser)
		}
		if (minutes == nil) != (plans.gotMinutes == nil) || (minutes != nil && int32(*plans.gotMinutes) != *minutes) {
			t.Fatalf("service got minutes %v, want %v", plans.gotMinutes, minutes)
		}
		s := resp.GetSettings()
		if !s.GetAsked() || !equalInt32(s.DailyMinutes, minutes) {
			t.Fatalf("settings = %v, want asked with minutes %v", s, minutes)
		}
	}
}

func TestHandlerSetDayPlanSettings_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		req      func(*pb.SetDayPlanSettingsRequest)
		wantCode codes.Code
	}{
		{"daily minutes invalid", fmt.Errorf("x: %w", dayplan.ErrDailyMinutesInvalid), nil, codes.InvalidArgument},
		{"plan not accessible", fmt.Errorf("x: %w", commonconstants.ErrNotFound), nil, codes.NotFound},
		{"malformed plan id", nil, func(r *pb.SetDayPlanSettingsRequest) { r.PlanId = "nope" }, codes.InvalidArgument},
		{"malformed user id", nil, func(r *pb.SetDayPlanSettingsRequest) { r.UserId = "nope" }, codes.InvalidArgument},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := &pb.SetDayPlanSettingsRequest{PlanId: uuid.NewString(), UserId: uuid.NewString(), DailyMinutes: ptrTo(int32(120))}
			if tt.req != nil {
				tt.req(req)
			}
			_, err := NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil).SetDayPlanSettings(context.Background(), req)

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
		})
	}
}

// R105: a gRPC caller other than the gateway sending an off-step or
// out-of-range value is refused with InvalidArgument by the real service,
// before anything is read or stored.
func TestHandlerSetDayPlanSettings_TheRealServiceRefusesOffStepWithInvalidArgument(t *testing.T) {
	svc := dayplan.NewService(nil, nil, guided.SnippetSource{}, dayplan.Stores{})
	h := NewHandler(nil, svc, nil)
	for _, minutes := range []int32{0, 29, 45, 721, 750} {
		_, err := h.SetDayPlanSettings(context.Background(), &pb.SetDayPlanSettingsRequest{
			PlanId: uuid.NewString(), UserId: uuid.NewString(), DailyMinutes: &minutes,
		})

		if status.Code(err) != codes.InvalidArgument {
			t.Fatalf("%d: code = %s, want InvalidArgument (err %v)", minutes, status.Code(err), err)
		}
	}
}

func equalInt32(a, b *int32) bool {
	return (a == nil && b == nil) || (a != nil && b != nil && *a == *b)
}

func TestHandlerCustomDayPlan_ForwardsTheCallsAndMapsThePlan(t *testing.T) {
	planID, userID, item, parent, entryID := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	revision, enabled := 2, true
	plans := &fakeDayPlans{custom: dayplan.CustomDayPlan{
		Key: guided.DayKey{PlanID: planID, UserID: userID, Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}, Planned: true,
		Entries: []dayplan.Entry{{
			ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, ParentItemID: &parent,
			Text: "Solve 3 BFS problems", Revision: &revision, Ticked: true, RevisionsEnabled: &enabled,
		}},
	}}
	h := NewHandler(nil, plans, nil)

	resp, err := h.AddCustomDayPlanEntry(context.Background(), &pb.AddCustomDayPlanEntryRequest{
		PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25", ItemId: item.String(),
	})

	if err != nil {
		t.Fatalf("AddCustomDayPlanEntry: %v", err)
	}
	if plans.gotPlan != planID || plans.gotUser != userID || plans.gotDate != "2026-10-25" || plans.gotItem == nil || *plans.gotItem != item {
		t.Fatalf("service got plan %s user %s date %q item %v", plans.gotPlan, plans.gotUser, plans.gotDate, plans.gotItem)
	}
	p := resp.GetPlan()
	if p.GetPlanId() != planID.String() || p.GetDate() != "2026-10-25" || p.GetStatus() != "planned" || len(p.GetEntries()) != 1 {
		t.Fatalf("plan = %v", p)
	}
	e := p.GetEntries()[0]
	if e.GetId() != entryID.String() || e.GetKind() != "existing_item" || e.GetItemId() != item.String() || e.GetParentItemId() != parent.String() ||
		e.GetReason() != "" || e.Minutes != nil || e.GetRevision() != 2 || !e.GetTicked() || !e.GetRevisionsEnabled() {
		t.Fatalf("entry = %v", e)
	}

	plans.custom = dayplan.CustomDayPlan{Key: plans.custom.Key, Entries: []dayplan.Entry{}}
	read, err := h.GetCustomDayPlan(context.Background(), &pb.GetCustomDayPlanRequest{PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25"})
	if err != nil || read.GetPlan().GetStatus() != "not_planned" || read.GetPlan().GetEntries() == nil || len(read.GetPlan().GetEntries()) != 0 {
		t.Fatalf("read = %v err %v, want not_planned with no entries", read, err)
	}

	if _, err := h.RemoveCustomDayPlanEntry(context.Background(), &pb.RemoveCustomDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()}); err != nil ||
		!plans.removed || plans.gotEntry != entryID || plans.gotUser != userID {
		t.Fatalf("remove err %v, service removed %v entry %s user %s", err, plans.removed, plans.gotEntry, plans.gotUser)
	}
}

func TestHandlerOrderCustomDayPlan_ForwardsTheCallAndMapsTheOutcomeAndThePlan(t *testing.T) {
	planID, userID, item, entryID := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	plans := &fakeDayPlans{outcome: dayplan.OrderOrdered, custom: dayplan.CustomDayPlan{
		Key: guided.DayKey{PlanID: planID, UserID: userID, Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}, Planned: true,
		Entries:         []dayplan.Entry{{ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, Text: "Buy groceries", Reason: "Cooking needs them."}},
		OrdersRemaining: 3,
	}}
	h := NewHandler(nil, plans, nil)

	resp, err := h.OrderCustomDayPlan(context.Background(), &pb.OrderCustomDayPlanRequest{PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25"})

	if err != nil {
		t.Fatalf("OrderCustomDayPlan: %v", err)
	}
	if !plans.ordered || plans.gotPlan != planID || plans.gotUser != userID || plans.gotDate != "2026-10-25" {
		t.Fatalf("service ordered %v with plan %s user %s date %q", plans.ordered, plans.gotPlan, plans.gotUser, plans.gotDate)
	}
	p := resp.GetPlan()
	if resp.GetOutcome() != "ordered" || p.GetStatus() != "planned" || p.GetOrdersRemaining() != 3 || len(p.GetEntries()) != 1 ||
		p.GetEntries()[0].GetId() != entryID.String() || p.GetEntries()[0].GetReason() != "Cooking needs them." {
		t.Fatalf("response = %v, want ordered with the plan, its whys and 3 orders left", resp)
	}

	plans.outcome, plans.custom = dayplan.OrderKept, dayplan.CustomDayPlan{Key: plans.custom.Key, Entries: []dayplan.Entry{}, OrdersRemaining: dayplan.MaxOrders}
	kept, err := h.OrderCustomDayPlan(context.Background(), &pb.OrderCustomDayPlanRequest{PlanId: planID.String(), UserId: userID.String(), Date: "2026-10-25"})
	if err != nil || kept.GetOutcome() != "kept" || kept.GetPlan().GetStatus() != "not_planned" || kept.GetPlan().GetOrdersRemaining() != 5 {
		t.Fatalf("kept = %v err %v, want kept, not_planned, 5 orders left", kept, err)
	}
}

func TestHandlerOrderCustomDayPlan_TheCapIsResourceExhaustedWithDayPlanOrderLimit(t *testing.T) {
	h := NewHandler(nil, &fakeDayPlans{err: fmt.Errorf("x: %w", dayplan.ErrOrderLimitReached)}, nil)

	_, err := h.OrderCustomDayPlan(context.Background(), &pb.OrderCustomDayPlanRequest{PlanId: uuid.NewString(), UserId: uuid.NewString(), Date: "2026-10-25"})

	if status.Code(err) != codes.ResourceExhausted {
		t.Fatalf("code = %s, want ResourceExhausted (err %v)", status.Code(err), err)
	}
	if code, ok := commongrpc.DomainCode(err); !ok || code != errcode.DayPlanOrderLimit {
		t.Fatalf("domain code = %q (ok %v), want DAY_PLAN_ORDER_LIMIT", code, ok)
	}
}

func TestHandlerListDayPlanCandidates_ForwardsQAndMapsParents(t *testing.T) {
	planID, userID, top, child := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	plans := &fakeDayPlans{pickable: []dayplan.PickableItem{
		{ItemID: top, Text: "Graphs"},
		{ItemID: child, Text: "Solve 3 BFS problems", ParentItemID: &top, ParentText: "Graphs"},
	}}
	h := NewHandler(nil, plans, nil)

	resp, err := h.ListDayPlanCandidates(context.Background(), &pb.ListDayPlanCandidatesRequest{PlanId: planID.String(), UserId: userID.String(), Q: ptrTo("bfs")})

	if err != nil || plans.gotPlan != planID || plans.gotUser != userID || plans.gotQ != "bfs" {
		t.Fatalf("err %v, service got plan %s user %s q %q", err, plans.gotPlan, plans.gotUser, plans.gotQ)
	}
	cs := resp.GetCandidates()
	if len(cs) != 2 || cs[0].GetItemId() != top.String() || cs[0].ParentItemId != nil || cs[0].ParentText != nil ||
		cs[1].GetParentItemId() != top.String() || cs[1].GetParentText() != "Graphs" || cs[1].GetText() != "Solve 3 BFS problems" {
		t.Fatalf("candidates = %v", cs)
	}

	plans.pickable = nil
	none, err := h.ListDayPlanCandidates(context.Background(), &pb.ListDayPlanCandidatesRequest{PlanId: planID.String(), UserId: userID.String()})
	if err != nil || plans.gotQ != "" || none.GetCandidates() == nil {
		t.Fatalf("no q: err %v q %q candidates %v, want an empty list", err, plans.gotQ, none.GetCandidates())
	}
}

func TestHandlerCustomDayPlan_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		wantCode codes.Code
		wantErr  errcode.Code
	}{
		{"full", fmt.Errorf("x: %w", dayplan.ErrCustomDayPlanFull), codes.FailedPrecondition, errcode.CustomDayPlanFull},
		{"not pickable", fmt.Errorf("x: %w", dayplan.ErrItemNotPickable), codes.FailedPrecondition, errcode.DayPlanItemNotPickable},
		{"date out of range", fmt.Errorf("x: %w", guided.ErrDateOutOfRange), codes.InvalidArgument, errcode.BriefDateOutOfRange},
		{"not found", fmt.Errorf("x: %w", commonconstants.ErrNotFound), codes.NotFound, ""},
	}
	ctx, id := context.Background(), uuid.NewString()
	ops := map[string]func(h *Handler, id string) error{
		"Get": func(h *Handler, id string) error {
			_, err := h.GetCustomDayPlan(ctx, &pb.GetCustomDayPlanRequest{PlanId: id, UserId: uuid.NewString(), Date: "2026-10-25"})
			return err
		},
		"Add": func(h *Handler, id string) error {
			_, err := h.AddCustomDayPlanEntry(ctx, &pb.AddCustomDayPlanEntryRequest{PlanId: id, UserId: uuid.NewString(), Date: "2026-10-25", ItemId: uuid.NewString()})
			return err
		},
		"Remove": func(h *Handler, id string) error {
			_, err := h.RemoveCustomDayPlanEntry(ctx, &pb.RemoveCustomDayPlanEntryRequest{EntryId: id, UserId: uuid.NewString()})
			return err
		},
		"Order": func(h *Handler, id string) error {
			_, err := h.OrderCustomDayPlan(ctx, &pb.OrderCustomDayPlanRequest{PlanId: id, UserId: uuid.NewString(), Date: "2026-10-25"})
			return err
		},
		"Candidates": func(h *Handler, id string) error {
			_, err := h.ListDayPlanCandidates(ctx, &pb.ListDayPlanCandidatesRequest{PlanId: id, UserId: uuid.NewString()})
			return err
		},
	}
	for op, call := range ops {
		for _, tt := range tests {
			t.Run(op+"/"+tt.name, func(t *testing.T) {
				err := call(NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil), id)

				if status.Code(err) != tt.wantCode {
					t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
				}
				code, ok := commongrpc.DomainCode(err)
				if (tt.wantErr != "" && (!ok || code != tt.wantErr)) || (tt.wantErr == "" && ok) {
					t.Fatalf("domain code = %q (ok %v), want %q", code, ok, tt.wantErr)
				}
			})
		}
		t.Run(op+"/malformed id", func(t *testing.T) {
			if err := call(NewHandler(nil, &fakeDayPlans{}, nil), "nope"); status.Code(err) != codes.InvalidArgument {
				t.Fatalf("code = %s, want InvalidArgument", status.Code(err))
			}
		})
	}
	bad := &pb.AddCustomDayPlanEntryRequest{PlanId: id, UserId: uuid.NewString(), Date: "2026-10-25", ItemId: "nope"}
	if _, err := NewHandler(nil, &fakeDayPlans{}, nil).AddCustomDayPlanEntry(ctx, bad); status.Code(err) != codes.InvalidArgument {
		t.Fatalf("malformed item id: code = %s, want InvalidArgument", status.Code(err))
	}
}

func (f *fakeDayPlans) SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (dayplan.Settings, error) {
	f.gotPlan, f.gotUser, f.gotReset, f.setReset = planID, userID, dayplan.Reset{Enabled: enabled, Hour: hour, Keep: keep}, true
	return f.settings, f.err
}

// FS-KK5FT R6, R29, §Change R60: the reset, keep included, is filled on every
// DayPlanSettings the handler maps, the hours save's response included.
func TestHandlerDayPlan_MapsTheResetOnEverySetting(t *testing.T) {
	key := guided.DayKey{PlanID: uuid.New(), UserID: uuid.New(), Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}
	for _, reset := range []dayplan.Reset{dayplan.DefaultReset, {Enabled: false, Hour: 7}, {Enabled: true, Hour: 3, Keep: true}} {
		settings := dayplan.Settings{Asked: true, Reset: reset}
		plans := &fakeDayPlans{plan: dayplan.DayPlan{Key: key, Groups: []dayplan.Group{}, Settings: settings}, settings: settings}
		h := NewHandler(nil, plans, nil)
		planID, userID := key.PlanID.String(), key.UserID.String()

		get, err := h.GetDayPlan(context.Background(), &pb.GetDayPlanRequest{PlanId: planID, UserId: userID, Date: "2026-10-25"})
		if err != nil {
			t.Fatal(err)
		}
		draw, err := h.PlanMyDay(context.Background(), &pb.PlanMyDayRequest{PlanId: planID, UserId: userID, Date: "2026-10-25"})
		if err != nil {
			t.Fatal(err)
		}
		hours, err := h.SetDayPlanSettings(context.Background(), &pb.SetDayPlanSettingsRequest{PlanId: planID, UserId: userID})
		if err != nil {
			t.Fatal(err)
		}
		for op, s := range map[string]*pb.DayPlanSettings{
			"GetDayPlan": get.GetDayPlan().GetSettings(), "PlanMyDay": draw.GetDayPlan().GetSettings(), "SetDayPlanSettings": hours.GetSettings(),
		} {
			if s.GetResetEnabled() != reset.Enabled || s.GetResetHour() != int32(reset.Hour) || s.GetResetKeepTodos() != reset.Keep {
				t.Fatalf("%s: reset %v at %d keep %v, want %+v", op, s.GetResetEnabled(), s.GetResetHour(), s.GetResetKeepTodos(), reset)
			}
		}
	}
}

// keep_todos absent is false (proto3's zero value, §Change R48).
func TestHandlerSetDayPlanReset_ForwardsTheCallAndMapsTheWholeSetting(t *testing.T) {
	for _, keep := range []bool{false, true} {
		planID, userID := uuid.New(), uuid.New()
		saved := dayplan.Settings{Asked: true, DailyMinutes: ptrTo(120), Reset: dayplan.Reset{Enabled: true, Hour: 4, Keep: keep}}
		plans := &fakeDayPlans{settings: saved}
		req := &pb.SetDayPlanResetRequest{PlanId: planID.String(), UserId: userID.String(), Enabled: true, Hour: 4}
		if keep {
			req.KeepTodos = true
		}

		resp, err := NewHandler(nil, plans, nil).SetDayPlanReset(context.Background(), req)

		if err != nil || !plans.setReset || plans.gotPlan != planID || plans.gotUser != userID || plans.gotReset != saved.Reset {
			t.Fatalf("keep %v: err %v; service called %v with plan %s user %s reset %+v", keep, err, plans.setReset, plans.gotPlan, plans.gotUser, plans.gotReset)
		}
		s := resp.GetSettings()
		if !s.GetAsked() || !equalInt32(s.DailyMinutes, ptrTo(int32(120))) || !s.GetResetEnabled() || s.GetResetHour() != 4 || s.GetResetKeepTodos() != keep {
			t.Fatalf("keep %v: settings = %v, want the hours and the reset on at 4 with keep %v", keep, s, keep)
		}
	}
}

func TestHandlerSetDayPlanReset_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		req      func(*pb.SetDayPlanResetRequest)
		wantCode codes.Code
	}{
		{"reset hour invalid", fmt.Errorf("x: %w", dayplan.ErrResetHourInvalid), nil, codes.InvalidArgument},
		{"plan not accessible", fmt.Errorf("x: %w", commonconstants.ErrNotFound), nil, codes.NotFound},
		{"malformed plan id", nil, func(r *pb.SetDayPlanResetRequest) { r.PlanId = "nope" }, codes.InvalidArgument},
		{"malformed user id", nil, func(r *pb.SetDayPlanResetRequest) { r.UserId = "nope" }, codes.InvalidArgument},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := &pb.SetDayPlanResetRequest{PlanId: uuid.NewString(), UserId: uuid.NewString(), Hour: 4}
			if tt.req != nil {
				tt.req(req)
			}
			_, err := NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil).SetDayPlanReset(context.Background(), req)

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
		})
	}
}

// R4: any gRPC caller sending an hour outside 0–12 is refused with
// InvalidArgument by the real service, before anything is read or stored.
func TestHandlerSetDayPlanReset_TheRealServiceRefusesAnHourOutsideZeroToTwelve(t *testing.T) {
	h := NewHandler(nil, dayplan.NewService(nil, nil, guided.SnippetSource{}, dayplan.Stores{}), nil)
	for _, hour := range []int32{-1, 13, 23, 24} {
		_, err := h.SetDayPlanReset(context.Background(), &pb.SetDayPlanResetRequest{
			PlanId: uuid.NewString(), UserId: uuid.NewString(), Enabled: true, Hour: hour,
		})

		if status.Code(err) != codes.InvalidArgument {
			t.Fatalf("%d: code = %s, want InvalidArgument (err %v)", hour, status.Code(err), err)
		}
	}
}

func (f *fakeDayPlans) SetFocusStyle(ctx context.Context, userID uuid.UUID, style dayplan.FocusStyle) (dayplan.FocusStyle, error) {
	f.gotUser, f.gotFocusStyle, f.setFocusStyle = userID, style, true
	return style, f.err
}

// FS-BQ6GA R25: the focus style is filled on every DayPlanSettings the
// handler maps, both reads and both setting saves.
func TestHandlerDayPlan_MapsTheFocusStyleOnEverySetting(t *testing.T) {
	key := guided.DayKey{PlanID: uuid.New(), UserID: uuid.New(), Date: time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)}
	for _, style := range []dayplan.FocusStyle{dayplan.FocusStylePath, dayplan.FocusStyleDeck} {
		settings := dayplan.Settings{Reset: dayplan.DefaultReset, FocusStyle: style}
		plans := &fakeDayPlans{plan: dayplan.DayPlan{Key: key, Groups: []dayplan.Group{}, Settings: settings}, settings: settings}
		h := NewHandler(nil, plans, nil)
		ctx, planID, userID := context.Background(), key.PlanID.String(), key.UserID.String()

		get, err := h.GetDayPlan(ctx, &pb.GetDayPlanRequest{PlanId: planID, UserId: userID, Date: "2026-10-25"})
		if err != nil {
			t.Fatal(err)
		}
		draw, err := h.PlanMyDay(ctx, &pb.PlanMyDayRequest{PlanId: planID, UserId: userID, Date: "2026-10-25"})
		if err != nil {
			t.Fatal(err)
		}
		hours, err := h.SetDayPlanSettings(ctx, &pb.SetDayPlanSettingsRequest{PlanId: planID, UserId: userID})
		if err != nil {
			t.Fatal(err)
		}
		reset, err := h.SetDayPlanReset(ctx, &pb.SetDayPlanResetRequest{PlanId: planID, UserId: userID, Enabled: true})
		if err != nil {
			t.Fatal(err)
		}
		for op, s := range map[string]*pb.DayPlanSettings{
			"GetDayPlan": get.GetDayPlan().GetSettings(), "PlanMyDay": draw.GetDayPlan().GetSettings(),
			"SetDayPlanSettings": hours.GetSettings(), "SetDayPlanReset": reset.GetSettings(),
		} {
			if s.GetFocusStyle() != string(style) {
				t.Fatalf("%s: focus_style = %q, want %q", op, s.GetFocusStyle(), style)
			}
		}
	}
}

// FS-BQ6GA R24: the caller's user id and the style are forwarded, with no
// plan, and the stored style comes back.
func TestHandlerSetFocusStyle_ForwardsTheCallAndMapsTheStoredStyle(t *testing.T) {
	userID := uuid.New()
	plans := &fakeDayPlans{}

	resp, err := NewHandler(nil, plans, nil).SetFocusStyle(context.Background(), &pb.SetFocusStyleRequest{UserId: userID.String(), FocusStyle: "up_next"})

	if err != nil || !plans.setFocusStyle || plans.gotUser != userID || plans.gotFocusStyle != dayplan.FocusStyleUpNext {
		t.Fatalf("err %v; service called %v with user %s style %q", err, plans.setFocusStyle, plans.gotUser, plans.gotFocusStyle)
	}
	if resp.GetFocusStyle() != "up_next" {
		t.Fatalf("focus_style = %q, want up_next", resp.GetFocusStyle())
	}
}

func TestHandlerSetFocusStyle_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		userID   string
		wantCode codes.Code
	}{
		{"style invalid", fmt.Errorf("x: %w", dayplan.ErrFocusStyleInvalid), uuid.NewString(), codes.InvalidArgument},
		{"malformed user id", nil, "nope", codes.InvalidArgument},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plans := &fakeDayPlans{err: tt.svcErr}
			_, err := NewHandler(nil, plans, nil).SetFocusStyle(context.Background(), &pb.SetFocusStyleRequest{UserId: tt.userID, FocusStyle: "path"})

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
		})
	}
}

// FS-BQ6GA R24: any gRPC caller sending a style outside the four is refused
// with InvalidArgument by the real service, before anything is stored (its
// stores are nil here, so reaching one would panic).
func TestHandlerSetFocusStyle_TheRealServiceRefusesAnUnknownStyle(t *testing.T) {
	h := NewHandler(nil, dayplan.NewService(nil, nil, guided.SnippetSource{}, dayplan.Stores{}), nil)
	for _, style := range []string{"", "cards", "PATH"} {
		_, err := h.SetFocusStyle(context.Background(), &pb.SetFocusStyleRequest{UserId: uuid.NewString(), FocusStyle: style})

		if status.Code(err) != codes.InvalidArgument {
			t.Fatalf("%q: code = %s, want InvalidArgument (err %v)", style, status.Code(err), err)
		}
	}
}

func (f *fakeDayPlans) SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (dayplan.Entry, error) {
	f.skipped = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.entry, f.err
}

// FS-BQ6GA R16, R17: the caller's entry and user id are forwarded, and the
// entry comes back with skipped_at; an entry never skipped has none.
func TestHandlerSkipDayPlanEntry_ForwardsTheCallAndMapsSkippedAt(t *testing.T) {
	entryID, userID, item := uuid.New(), uuid.New(), uuid.New()
	at := time.Date(2026, 10, 25, 9, 15, 0, 0, time.UTC)
	plans := &fakeDayPlans{entry: dayplan.Entry{ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item, Text: "x", Ticked: true, SkippedAt: &at}}

	resp, err := NewHandler(nil, plans, nil).SkipDayPlanEntry(context.Background(), &pb.SkipDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()})

	if err != nil || !plans.skipped || plans.gotEntry != entryID || plans.gotUser != userID {
		t.Fatalf("err %v; service skipped %v entry %s user %s", err, plans.skipped, plans.gotEntry, plans.gotUser)
	}
	if e := resp.GetEntry(); e.GetId() != entryID.String() || !e.GetTicked() || e.SkippedAt == nil || !e.GetSkippedAt().AsTime().Equal(at) {
		t.Fatalf("entry = %v, want the ticked entry with skipped_at %s", e, at)
	}
	if e := toPBEntry(dayplan.Entry{ID: entryID, Kind: dayplan.EntryExistingItem, ItemID: &item}); e.SkippedAt != nil {
		t.Fatalf("unskipped entry = %v, want no skipped_at", e)
	}
}

func TestHandlerSkipDayPlanEntry_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		entryID  string
		userID   string
		wantCode codes.Code
		wantErr  errcode.Code
	}{
		{"entry not found", fmt.Errorf("x: %w", dayplan.ErrEntryNotFound), uuid.NewString(), uuid.NewString(), codes.NotFound, ""},
		{"plan not reachable", fmt.Errorf("x: %w", commonconstants.ErrNotFound), uuid.NewString(), uuid.NewString(), codes.NotFound, ""},
		{"date out of range", fmt.Errorf("x: %w", guided.ErrDateOutOfRange), uuid.NewString(), uuid.NewString(), codes.InvalidArgument, errcode.BriefDateOutOfRange},
		{"malformed entry id", nil, "nope", uuid.NewString(), codes.InvalidArgument, ""},
		{"malformed user id", nil, uuid.NewString(), "nope", codes.InvalidArgument, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := NewHandler(nil, &fakeDayPlans{err: tt.svcErr}, nil).SkipDayPlanEntry(context.Background(), &pb.SkipDayPlanEntryRequest{EntryId: tt.entryID, UserId: tt.userID})

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
			code, ok := commongrpc.DomainCode(err)
			if tt.wantErr != "" && (!ok || code != tt.wantErr) {
				t.Fatalf("domain code = %q (ok %v), want %q", code, ok, tt.wantErr)
			}
			if tt.wantErr == "" && ok {
				t.Fatalf("unexpected domain code %q", code)
			}
		})
	}
}

func (f *fakeDayPlans) RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	f.removedGenerated = true
	f.gotEntry, f.gotUser = entryID, userID
	return f.err
}

// FS-9UZD3 R12: the caller's entry and user id are forwarded, and nothing
// comes back.
func TestHandlerRemoveDayPlanEntry_ForwardsTheCall(t *testing.T) {
	entryID, userID := uuid.New(), uuid.New()
	plans := &fakeDayPlans{}

	_, err := NewHandler(nil, plans, nil).RemoveDayPlanEntry(context.Background(), &pb.RemoveDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()})

	if err != nil || !plans.removedGenerated || plans.removed || plans.gotEntry != entryID || plans.gotUser != userID {
		t.Fatalf("err %v; service removed %v (custom %v) entry %s user %s", err, plans.removedGenerated, plans.removed, plans.gotEntry, plans.gotUser)
	}
}

// FS-9UZD3 R13: the refusals are the custom remove's on the wire.
func TestHandlerRemoveDayPlanEntry_MapsErrors(t *testing.T) {
	tests := []struct {
		name     string
		svcErr   error
		entryID  string
		userID   string
		wantCode codes.Code
		wantErr  errcode.Code
	}{
		{"entry not found", fmt.Errorf("x: %w", dayplan.ErrEntryNotFound), uuid.NewString(), uuid.NewString(), codes.NotFound, ""},
		{"plan not reachable", fmt.Errorf("x: %w", commonconstants.ErrNotFound), uuid.NewString(), uuid.NewString(), codes.NotFound, ""},
		{"date out of range", fmt.Errorf("x: %w", guided.ErrDateOutOfRange), uuid.NewString(), uuid.NewString(), codes.InvalidArgument, errcode.BriefDateOutOfRange},
		{"malformed entry id", nil, "nope", uuid.NewString(), codes.InvalidArgument, ""},
		{"malformed user id", nil, uuid.NewString(), "nope", codes.InvalidArgument, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			plans := &fakeDayPlans{err: tt.svcErr}
			_, err := NewHandler(nil, plans, nil).RemoveDayPlanEntry(context.Background(), &pb.RemoveDayPlanEntryRequest{EntryId: tt.entryID, UserId: tt.userID})

			if status.Code(err) != tt.wantCode {
				t.Fatalf("code = %s, want %s (err %v)", status.Code(err), tt.wantCode, err)
			}
			code, ok := commongrpc.DomainCode(err)
			if tt.wantErr != "" && (!ok || code != tt.wantErr) {
				t.Fatalf("domain code = %q (ok %v), want %q", code, ok, tt.wantErr)
			}
			if tt.wantErr == "" && ok {
				t.Fatalf("unexpected domain code %q", code)
			}
			if tt.svcErr == nil && plans.removedGenerated {
				t.Fatal("a malformed id reached the service")
			}
		})
	}
}
