package insightsgw

import (
	"testing"
	"time"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/timestamppb"
)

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
// stay absent. FS-KK5FT R28: the reset is mapped as sent, and settings never
// sent read as the default reset, on at 12am, never as off.
func TestToDayPlan_CarriesTheSettings(t *testing.T) {
	minutes := int32(150)
	for name, tc := range map[string]struct {
		in          *pb.DayPlanSettings
		wantAsked   bool
		wantMinutes *int
		wantReset   bool
		wantHour    int
	}{
		"none sent":        {nil, false, nil, true, 0},
		"never asked":      {&pb.DayPlanSettings{ResetEnabled: true}, false, nil, true, 0},
		"asked, no budget": {&pb.DayPlanSettings{Asked: true, ResetEnabled: true}, true, nil, true, 0},
		"asked, 2½ hours":  {&pb.DayPlanSettings{Asked: true, DailyMinutes: &minutes, ResetEnabled: true}, true, ptr(150), true, 0},
		"reset off at 4am": {&pb.DayPlanSettings{ResetEnabled: false, ResetHour: 4}, false, nil, false, 4},
	} {
		got, err := toDayPlan(&pb.DayPlan{PlanId: uuid.NewString(), Status: "not_planned", Settings: tc.in})
		if err != nil {
			t.Fatal(err)
		}
		s := got.Settings
		if s.Asked != tc.wantAsked || (s.DailyMinutes == nil) != (tc.wantMinutes == nil) ||
			(s.DailyMinutes != nil && *s.DailyMinutes != *tc.wantMinutes) ||
			s.ResetEnabled != tc.wantReset || s.ResetHour != tc.wantHour {
			t.Fatalf("%s: settings = %+v, want asked %v minutes %v reset %v at %d", name, s, tc.wantAsked, tc.wantMinutes, tc.wantReset, tc.wantHour)
		}
	}
}

func ptr[T any](v T) *T { return &v }

// FS-QVWTD S1: a custom day plan is a flat list of entries, never null, with
// no reason and no minutes on them.
func TestToCustomDayPlan_TranslatesThePlanAndItsEntries(t *testing.T) {
	planID, a, item, parent := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	itemStr, parentStr, revision := item.String(), parent.String(), int32(1)

	got, err := toCustomDayPlan(&pb.CustomDayPlan{PlanId: planID.String(), Date: "2026-10-25", Status: "planned", Entries: []*pb.DayPlanEntry{
		{Id: a.String(), Kind: "existing_item", ItemId: &itemStr, ParentItemId: &parentStr, Text: "t", Revision: &revision, Ticked: true},
	}})
	if err != nil {
		t.Fatal(err)
	}

	if got.PlanID != planID || got.Date != "2026-10-25" || got.Status != "planned" || len(got.Entries) != 1 {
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
