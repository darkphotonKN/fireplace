package entitlements

// The catalog (FS-Y3QMN R9, R10): which operation each feature gates, which
// operation each allowance counts, and the operations no role gates. It is
// the only list of feature and limit keys: the policy is checked against it at
// boot, and config's classification test checks it against every registered
// operation (R11), so a new operation can't ship unclassified.

// Feature keys.
const (
	PlanCreate           Feature = "plan_create"
	PlanSharing          Feature = "plan_sharing"
	PlanDelete           Feature = "plan_delete"
	DrawingBoardSync     Feature = "drawing_board_sync"
	DrawingSaveToPlan    Feature = "drawing_save_to_plan"
	VideoRecommendations Feature = "video_recommendations"
	ChecklistSuggestions Feature = "checklist_suggestions"
	NoteSummaries        Feature = "note_summaries"
	AINotes              Feature = "ai_notes"
	StepSuggestions      Feature = "step_suggestions"
	BriefRefresh         Feature = "brief_refresh"
	Items                Feature = "items"
	Notes                Feature = "notes"
	Milestones           Feature = "milestones"
	Search               Feature = "search"
	Calendar             Feature = "calendar"
	PlanLayout           Feature = "plan_layout"
	DayPlan              Feature = "day_plan"
	CustomDayPlan        Feature = "custom_day_plan"
)

// Allowance (limit) keys.
const (
	DayPlanGenerations       Allowance = "day_plan_generations_per_day"
	CustomDayPlanGenerations Allowance = "custom_day_plan_generations_per_day"
)

// feature is one catalog row: its key, how a refusal names it to a person
// (R16), and the operations it gates. A feature with no operations is still a
// key every role must set: the client reads it (milestones), or its
// operations register here when they are built (step suggestions, brief
// refresh: FS-DF4ZB).
type feature struct {
	key        Feature
	words      string
	operations []string
}

var features = []feature{
	{PlanCreate, "Creating plans", []string{"createPlan"}},
	{PlanSharing, "Sharing a plan", []string{"addPlanMember", "removePlanMember"}},
	{PlanDelete, "Deleting a plan", []string{"deletePlan"}},
	{DrawingBoardSync, "Keeping the Drawing board on your account",
		[]string{"getDrawingBoard", "getDrawingBoardLink", "putDrawingBoard", "deleteDrawingBoard"}},
	{DrawingSaveToPlan, "Saving a drawing to a plan", []string{"createBoardCopy", "updateBoardCopy", "createPlanDrawing"}},
	{VideoRecommendations, "Video recommendations", []string{"getSuggestedVideos", "refreshSuggestedVideos"}},
	{ChecklistSuggestions, "Checklist suggestions", []string{"getChecklistSuggestion"}},
	{NoteSummaries, "Note summaries", []string{"summarizeNote"}},
	{AINotes, "AI notes", []string{"generateAINotes"}},
	{StepSuggestions, "Step suggestions", nil},
	{BriefRefresh, "Refreshing the brief", nil},
	{Items, "Items", []string{
		"listChecklists", "listArchivedChecklists", "listUpcomingChecklists", "getChecklist",
		"createChecklist", "reorderChecklists", "updateChecklist", "duplicateChecklist",
		"updateChecklistDates", "archiveChecklist", "deleteChecklist",
	}},
	{Notes, "Notes", []string{
		"listNotes", "getNote", "createNote", "updateNote", "deleteNote",
		"listNoteComments", "createNoteComment", "updateNoteComment", "deleteNoteComment",
	}},
	{Milestones, "Milestones", nil},
	{Search, "Search", []string{"searchPlans"}},
	{Calendar, "The calendar", []string{"getCalendar"}},
	{PlanLayout, "The plan layout", []string{"getPlanLayout", "setPlanLayout"}},
	{DayPlan, "The day plan", []string{
		"getDayPlan", "planMyDay", "tickDayPlanEntry", "untickDayPlanEntry", "setItemRevisions",
		"setDayPlanSettings", "setDayPlanReset", "skipDayPlanEntry", "removeDayPlanEntry", "setFocusStyle",
	}},
	{CustomDayPlan, "The custom day plan", []string{
		"getCustomDayPlan", "addCustomDayPlanEntry", "orderCustomDayPlan",
		"removeCustomDayPlanEntry", "listDayPlanCandidates",
	}},
}

// allowances maps each limit key to the one operation it counts (R10).
var allowances = []struct {
	key       Allowance
	operation string
}{
	{DayPlanGenerations, "planMyDay"},
	{CustomDayPlanGenerations, "orderCustomDayPlan"},
}

// ungated are the operations no role gates (R9): they read no role. Each
// applies its own rules (public, self-only, or plan access).
var ungated = []string{
	"signup", "signin", "refresh", "getUser", "listUsers", "getProfile", "updateProfile",
	"listPlans", "listSharedPlans", "getPlan", "updatePlan", "listPlanMembers",
	"getPlanDrawing", "putPlanDrawing", "getPlanDrawingThumbnail",
	"getPlanScratchpad", "putPlanScratchpad", "getUserAnalytics",
	// FS-Y3QMN's own operations, which apply their own rules (R20–R27).
	"createGuest", "claimGuest", "getEntitlements",
}

var gatedBy = func() map[string]Feature {
	m := map[string]Feature{}
	for _, f := range features {
		for _, op := range f.operations {
			m[op] = f.key
		}
	}
	return m
}()

// FeatureFor is the feature gating an operation id, and false for an
// operation the catalog doesn't gate.
func FeatureFor(operationID string) (Feature, bool) {
	f, ok := gatedBy[operationID]
	return f, ok
}

// Features lists every feature key, in catalog order.
func Features() []Feature {
	out := make([]Feature, 0, len(features))
	for _, f := range features {
		out = append(out, f.key)
	}
	return out
}

// Allowances lists every limit key, in catalog order.
func Allowances() []Allowance {
	out := make([]Allowance, 0, len(allowances))
	for _, a := range allowances {
		out = append(out, a.key)
	}
	return out
}

// AllowanceFor is the allowance an operation id counts, if any.
func AllowanceFor(operationID string) (Allowance, bool) {
	for _, a := range allowances {
		if a.operation == operationID {
			return a.key, true
		}
	}
	return "", false
}

// GatedOperations lists every operation id the catalog gates.
func GatedOperations() []string {
	out := make([]string, 0, len(gatedBy))
	for _, f := range features {
		out = append(out, f.operations...)
	}
	return out
}

// UngatedOperations lists the operation ids no role gates.
func UngatedOperations() []string {
	return append([]string(nil), ungated...)
}

// words is how a refusal names a feature (R16).
func words(key Feature) string {
	for _, f := range features {
		if f.key == key {
			return f.words
		}
	}
	return string(key)
}
