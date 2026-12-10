package insightsgw

import (
	"context"
	"net"
	"testing"
	"time"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/test/bufconn"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// resetRecorder is an insights-service that remembers the SetDayPlanReset
// request.
type resetRecorder struct {
	pb.UnimplementedInsightsServiceServer
	got *pb.SetDayPlanResetRequest
}

func (r *resetRecorder) SetDayPlanReset(_ context.Context, req *pb.SetDayPlanResetRequest) (*pb.SetDayPlanResetResponse, error) {
	r.got = req
	return &pb.SetDayPlanResetResponse{}, nil
}

// focusRecorder is an insights-service that remembers the FS-BQ6GA requests
// and answers each with a fixed response.
type focusRecorder struct {
	pb.UnimplementedInsightsServiceServer
	order *pb.OrderCustomDayPlanRequest
	skip  *pb.SkipDayPlanEntryRequest
	style *pb.SetFocusStyleRequest

	orderResp *pb.OrderCustomDayPlanResponse
	skipResp  *pb.SkipDayPlanEntryResponse
}

func (r *focusRecorder) OrderCustomDayPlan(_ context.Context, req *pb.OrderCustomDayPlanRequest) (*pb.OrderCustomDayPlanResponse, error) {
	r.order = req
	return r.orderResp, nil
}

func (r *focusRecorder) SkipDayPlanEntry(_ context.Context, req *pb.SkipDayPlanEntryRequest) (*pb.SkipDayPlanEntryResponse, error) {
	r.skip = req
	return r.skipResp, nil
}

func (r *focusRecorder) SetFocusStyle(_ context.Context, req *pb.SetFocusStyleRequest) (*pb.SetFocusStyleResponse, error) {
	r.style = req
	return &pb.SetFocusStyleResponse{FocusStyle: req.GetFocusStyle()}, nil
}

// clientOver serves srv in-process and returns a Client already holding the
// connection, so no discovery is involved.
func clientOver(t *testing.T, srv pb.InsightsServiceServer) *Client {
	t.Helper()
	lis := bufconn.Listen(1 << 20)
	s := grpc.NewServer()
	pb.RegisterInsightsServiceServer(s, srv)
	go s.Serve(lis)
	t.Cleanup(s.Stop)

	conn, err := grpc.NewClient("passthrough:///bufnet",
		grpc.WithContextDialer(func(ctx context.Context, _ string) (net.Conn, error) { return lis.DialContext(ctx) }),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { conn.Close() })
	return &Client{conn: conn}
}

// FS-KK5FT R25, R60: the reset is sent as the caller saved it, keep included,
// so a dropped field can't silently store proto3's zero value.
func TestClientSetDayPlanReset_SendsTheResetAsPassed(t *testing.T) {
	for name, tc := range map[string]struct {
		enabled bool
		hour    int
		keep    bool
	}{
		"on at 4am, keep":     {true, 4, true},
		"on at 11pm, no keep": {true, 23, false},
		"off at 7am, keep":    {false, 7, true},
	} {
		srv := &resetRecorder{}
		c := clientOver(t, srv)
		planID, caller := uuid.New(), uuid.New()

		if _, err := c.SetDayPlanReset(context.Background(), planID, caller, tc.enabled, tc.hour, tc.keep); err != nil {
			t.Fatalf("%s: SetDayPlanReset: %v", name, err)
		}
		g := srv.got
		if g == nil || g.PlanId != planID.String() || g.UserId != caller.String() ||
			g.Enabled != tc.enabled || g.Hour != int32(tc.hour) || g.KeepTodos != tc.keep {
			t.Errorf("%s: request = %+v, want plan %s user %s enabled %v hour %d keep %v",
				name, g, planID, caller, tc.enabled, tc.hour, tc.keep)
		}
	}
}

func TestToDayPlan_TranslatesThePlannedProtoPlan(t *testing.T) {
	planID, item, parent, a, b := uuid.New(), uuid.New(), uuid.New(), uuid.New(), uuid.New()
	itemStr, parentStr, source := item.String(), parent.String(), "ai"
	minutes, revision := int32(45), int32(2)
	at := time.Date(2026, 10, 25, 9, 0, 0, 0, time.UTC)

	got, err := toDayPlan(&pb.DayPlan{
		PlanId: planID.String(), Date: "2026-10-25", Status: "planned", Source: &source, GeneratedAt: timestamppb.New(at), RefreshesRemaining: 2,
		Groups: []*pb.DayPlanGroup{{Label: "Graphs", Entries: []*pb.DayPlanEntry{
			{Id: a.String(), Kind: "existing_item", ItemId: &itemStr, ParentItemId: &parentStr, Text: "t", Reason: "r", Minutes: &minutes, Revision: &revision},
			{Id: b.String(), Kind: "new_step", ParentItemId: &parentStr, Text: "n", Reason: "r"},
		}}},
	})
	if err != nil {
		t.Fatal(err)
	}

	if got.PlanID != planID || got.Date != "2026-10-25" || got.Status != "planned" || got.Source != "ai" ||
		got.GeneratedAt == nil || !got.GeneratedAt.Equal(at) || got.RefreshesRemaining != 2 || len(got.Groups) != 1 {
		t.Fatalf("plan = %+v", got)
	}
	e, n := got.Groups[0].Entries[0], got.Groups[0].Entries[1]
	if got.Groups[0].Label != "Graphs" || e.ID != a || e.Kind != "existing_item" || *e.ItemID != item || *e.ParentItemID != parent ||
		*e.Minutes != 45 || *e.Revision != 2 || e.Ticked || e.RevisionsEnabled != nil {
		t.Fatalf("existing entry = %+v", e)
	}
	if n.ItemID != nil || *n.ParentItemID != parent || n.Minutes != nil || n.Revision != nil {
		t.Fatalf("new step = %+v", n)
	}
}

func TestToDayPlan_NotPlannedHasNoSourceNoDrawTimeAndNonNilGroups(t *testing.T) {
	got, err := toDayPlan(&pb.DayPlan{PlanId: uuid.NewString(), Date: "2026-10-25", Status: "not_planned", RefreshesRemaining: 3})
	if err != nil || got.Source != "" || got.GeneratedAt != nil || got.Groups == nil || len(got.Groups) != 0 {
		t.Fatalf("plan = %+v err %v", got, err)
	}
}

func TestToDayPlan_MalformedIdIsAnError(t *testing.T) {
	bad := "nope"
	for name, p := range map[string]*pb.DayPlan{
		"plan id":  {PlanId: "nope"},
		"entry id": {PlanId: uuid.NewString(), Groups: []*pb.DayPlanGroup{{Entries: []*pb.DayPlanEntry{{Id: "nope"}}}}},
		"item id":  {PlanId: uuid.NewString(), Groups: []*pb.DayPlanGroup{{Entries: []*pb.DayPlanEntry{{Id: uuid.NewString(), ItemId: &bad}}}}},
		"parent":   {PlanId: uuid.NewString(), Groups: []*pb.DayPlanGroup{{Entries: []*pb.DayPlanEntry{{Id: uuid.NewString(), ParentItemId: &bad}}}}},
	} {
		if _, err := toDayPlan(p); err == nil {
			t.Fatalf("%s: want an error", name)
		}
	}
}

func TestToDayPlanEntry_CarriesTheDayTick(t *testing.T) {
	id, item := uuid.New(), uuid.New()
	itemStr := item.String()

	e, err := toDayPlanEntry(&pb.DayPlanEntry{Id: id.String(), Kind: "existing_item", ItemId: &itemStr, Text: "x", Reason: "y", Ticked: true})

	if err != nil || !e.Ticked || e.ID != id || *e.ItemID != item {
		t.Fatalf("entry = %+v err %v, want the ticked entry", e, err)
	}
}

// FS-BQ6GA R17: skippedAt is carried iff insights-service set it.
func TestToDayPlanEntry_CarriesSkippedAtOnlyWhenSet(t *testing.T) {
	id := uuid.New()
	at := time.Date(2026, 10, 25, 9, 30, 0, 0, time.UTC)

	e, err := toDayPlanEntry(&pb.DayPlanEntry{Id: id.String(), Kind: "existing_item", SkippedAt: timestamppb.New(at)})
	if err != nil || e.SkippedAt == nil || !e.SkippedAt.Equal(at) {
		t.Fatalf("entry = %+v err %v, want skippedAt %v", e, err, at)
	}
	e, err = toDayPlanEntry(&pb.DayPlanEntry{Id: id.String(), Kind: "existing_item"})
	if err != nil || e.SkippedAt != nil {
		t.Fatalf("entry = %+v err %v, want no skippedAt", e, err)
	}
}

func TestToDayPlanEntry_CarriesTheRevisionsSwitchOnlyWhenSet(t *testing.T) {
	id, item := uuid.New(), uuid.New()
	itemStr := item.String()
	for _, enabled := range []bool{true, false} {
		e, err := toDayPlanEntry(&pb.DayPlanEntry{Id: id.String(), Kind: "existing_item", ItemId: &itemStr, Text: "x", Reason: "y", RevisionsEnabled: &enabled})
		if err != nil || e.RevisionsEnabled == nil || *e.RevisionsEnabled != enabled {
			t.Fatalf("entry = %+v err %v, want revisionsEnabled %v", e, err, enabled)
		}
	}
	e, err := toDayPlanEntry(&pb.DayPlanEntry{Id: id.String(), Kind: "existing_item", ItemId: &itemStr, Text: "x", Reason: "y"})
	if err != nil || e.RevisionsEnabled != nil {
		t.Fatalf("entry = %+v err %v, want revisionsEnabled absent when unset", e, err)
	}
}

// FS-02JBZ R101: settings are always present on the day plan; unset minutes
// stay absent. FS-KK5FT R28, R60: the reset is mapped as sent, keep included,
// and settings never sent read as the default reset, on at 12am with keep
// off, never as the reset off. FS-BQ6GA R25: the focus style as sent, path
// when none is.
func TestToDayPlan_CarriesTheSettings(t *testing.T) {
	minutes := int32(150)
	for name, tc := range map[string]struct {
		in          *pb.DayPlanSettings
		wantAsked   bool
		wantMinutes *int
		wantReset   bool
		wantHour    int
		wantKeep    bool
		wantStyle   string
	}{
		"none sent":        {nil, false, nil, true, 0, false, "up_next"},
		"never asked":      {&pb.DayPlanSettings{ResetEnabled: true, FocusStyle: "path"}, false, nil, true, 0, false, "path"},
		"asked, no budget": {&pb.DayPlanSettings{Asked: true, ResetEnabled: true, FocusStyle: "path"}, true, nil, true, 0, false, "path"},
		"asked, 2½ hours":  {&pb.DayPlanSettings{Asked: true, DailyMinutes: &minutes, ResetEnabled: true, FocusStyle: "path"}, true, ptr(150), true, 0, false, "path"},
		"reset off at 4am": {&pb.DayPlanSettings{ResetEnabled: false, ResetHour: 4, FocusStyle: "path"}, false, nil, false, 4, false, "path"},
		"keep on at 4am":   {&pb.DayPlanSettings{ResetEnabled: true, ResetHour: 4, ResetKeepTodos: true, FocusStyle: "path"}, false, nil, true, 4, true, "path"},
		"keep kept, off":   {&pb.DayPlanSettings{ResetEnabled: false, ResetKeepTodos: true, FocusStyle: "path"}, false, nil, false, 0, true, "path"},
		"deck saved":       {&pb.DayPlanSettings{ResetEnabled: true, FocusStyle: "deck"}, false, nil, true, 0, false, "deck"},
		// An insights-service from before FS-BQ6GA sends no style: the
		// default, never an empty string outside the enum.
		"style not sent": {&pb.DayPlanSettings{ResetEnabled: true}, false, nil, true, 0, false, "up_next"},
	} {
		got, err := toDayPlan(&pb.DayPlan{PlanId: uuid.NewString(), Status: "not_planned", Settings: tc.in})
		if err != nil {
			t.Fatal(err)
		}
		s := got.Settings
		if s.Asked != tc.wantAsked || (s.DailyMinutes == nil) != (tc.wantMinutes == nil) ||
			(s.DailyMinutes != nil && *s.DailyMinutes != *tc.wantMinutes) ||
			s.ResetEnabled != tc.wantReset || s.ResetHour != tc.wantHour || s.ResetKeepTodos != tc.wantKeep || s.FocusStyle != tc.wantStyle {
			t.Fatalf("%s: settings = %+v, want asked %v minutes %v reset %v at %d keep %v style %q", name, s, tc.wantAsked, tc.wantMinutes, tc.wantReset, tc.wantHour, tc.wantKeep, tc.wantStyle)
		}
	}
}

func ptr[T any](v T) *T { return &v }

// FS-QVWTD S1: a custom day plan is a flat list of entries, never null, with
// no reason and no minutes on them.
func TestToCustomDayPlan_TranslatesThePlanAndItsEntries(t *testing.T) {
	planID, a, item, parent := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	itemStr, parentStr, revision := item.String(), parent.String(), int32(1)

	got, err := toCustomDayPlan(&pb.CustomDayPlan{PlanId: planID.String(), Date: "2026-10-25", Status: "planned", OrdersRemaining: 3, Entries: []*pb.DayPlanEntry{
		{Id: a.String(), Kind: "existing_item", ItemId: &itemStr, ParentItemId: &parentStr, Text: "t", Revision: &revision, Ticked: true},
	}})
	if err != nil {
		t.Fatal(err)
	}

	if got.PlanID != planID || got.Date != "2026-10-25" || got.Status != "planned" || got.OrdersRemaining != 3 || len(got.Entries) != 1 {
		t.Fatalf("plan = %+v", got)
	}
	e := got.Entries[0]
	if e.ID != a || *e.ItemID != item || *e.ParentItemID != parent || e.Reason != "" || e.Minutes != nil || *e.Revision != 1 || !e.Ticked {
		t.Fatalf("entry = %+v", e)
	}

	empty, err := toCustomDayPlan(&pb.CustomDayPlan{PlanId: planID.String(), Date: "2026-10-25", Status: "not_planned"})
	if err != nil || empty.Entries == nil || len(empty.Entries) != 0 {
		t.Fatalf("not_planned = %+v err %v, want non-nil empty entries", empty, err)
	}
}

func TestToCustomDayPlan_MalformedIdIsAnError(t *testing.T) {
	for name, p := range map[string]*pb.CustomDayPlan{
		"plan id":  {PlanId: "nope"},
		"entry id": {PlanId: uuid.NewString(), Entries: []*pb.DayPlanEntry{{Id: "nope"}}},
	} {
		if _, err := toCustomDayPlan(p); err == nil {
			t.Fatalf("%s: want an error", name)
		}
	}
}

func TestToDayPlanCandidates_CarriesTheParentOnlyOnChildren(t *testing.T) {
	top, child, parent := uuid.New(), uuid.New(), uuid.New()
	parentStr, parentText := parent.String(), "Graphs"

	got, err := toDayPlanCandidates([]*pb.DayPlanCandidate{
		{ItemId: top.String(), Text: "Read the chapter"},
		{ItemId: child.String(), Text: "Solve 3 BFS problems", ParentItemId: &parentStr, ParentText: &parentText},
	})
	if err != nil {
		t.Fatal(err)
	}

	if len(got) != 2 || got[0].ItemID != top || got[0].Text != "Read the chapter" || got[0].ParentItemID != nil || got[0].ParentText != nil {
		t.Fatalf("top-level = %+v", got)
	}
	if got[1].ItemID != child || *got[1].ParentItemID != parent || *got[1].ParentText != "Graphs" {
		t.Fatalf("child = %+v", got[1])
	}

	none, err := toDayPlanCandidates(nil)
	if err != nil || none == nil || len(none) != 0 {
		t.Fatalf("none = %v err %v, want a non-nil empty list", none, err)
	}
	bad := "nope"
	for name, c := range map[string]*pb.DayPlanCandidate{
		"item id":   {ItemId: "nope"},
		"parent id": {ItemId: uuid.NewString(), ParentItemId: &bad},
	} {
		if _, err := toDayPlanCandidates([]*pb.DayPlanCandidate{c}); err == nil {
			t.Fatalf("%s: want an error", name)
		}
	}
}

// FS-BQ6GA R39: order, skip and focus style send the caller's identity with
// their arguments and translate the answer.
func TestClientFocusOperations_SendTheCallerAndTranslateTheAnswer(t *testing.T) {
	planID, caller, entryID := uuid.New(), uuid.New(), uuid.New()
	at := time.Date(2026, 10, 25, 9, 30, 0, 0, time.UTC)
	srv := &focusRecorder{
		orderResp: &pb.OrderCustomDayPlanResponse{Outcome: "ordered", Plan: &pb.CustomDayPlan{
			PlanId: planID.String(), Date: "2026-10-25", Status: "planned", OrdersRemaining: 4,
			Entries: []*pb.DayPlanEntry{{Id: entryID.String(), Kind: "existing_item", Reason: "Shop before you cook"}},
		}},
		skipResp: &pb.SkipDayPlanEntryResponse{Entry: &pb.DayPlanEntry{Id: entryID.String(), Kind: "existing_item", SkippedAt: timestamppb.New(at)}},
	}
	c := clientOver(t, srv)
	ctx := context.Background()

	o, err := c.OrderCustomDayPlan(ctx, planID, caller, "2026-10-25")
	if err != nil {
		t.Fatalf("OrderCustomDayPlan: %v", err)
	}
	if g := srv.order; g == nil || g.PlanId != planID.String() || g.UserId != caller.String() || g.Date != "2026-10-25" {
		t.Errorf("order request = %+v", g)
	}
	if o.Outcome != "ordered" || o.Plan.PlanID != planID || o.Plan.OrdersRemaining != 4 || len(o.Plan.Entries) != 1 ||
		o.Plan.Entries[0].Reason != "Shop before you cook" {
		t.Errorf("order = %+v", o)
	}

	e, err := c.SkipDayPlanEntry(ctx, entryID, caller)
	if err != nil {
		t.Fatalf("SkipDayPlanEntry: %v", err)
	}
	if g := srv.skip; g == nil || g.EntryId != entryID.String() || g.UserId != caller.String() {
		t.Errorf("skip request = %+v", g)
	}
	if e.ID != entryID || e.SkippedAt == nil || !e.SkippedAt.Equal(at) {
		t.Errorf("skipped entry = %+v", e)
	}

	style, err := c.SetFocusStyle(ctx, caller, "up_next")
	if err != nil {
		t.Fatalf("SetFocusStyle: %v", err)
	}
	if g := srv.style; g == nil || g.UserId != caller.String() || g.FocusStyle != "up_next" || style != "up_next" {
		t.Errorf("style request = %+v, answer %q", g, style)
	}
}
