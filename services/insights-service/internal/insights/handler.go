package insights

import (
	"context"
	"errors"
	"fmt"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	commongrpc "github.com/darkphotonKN/fireplace/common/grpcerror"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/dayplan"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/notesummary"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// InsightsService is the internal service contract the gRPC handler depends on.
type InsightsService interface {
	GenerateSuggestion(ctx context.Context, planID, userID uuid.UUID) (string, error)
	GetSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]Video, error)
	RefreshSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]Video, error)
}

// DayPlanService is the day plan (FS-02JBZ) the handler serves: a read that
// never generates, Plan my day, the day tick on an entry, the per-item
// revisions switch, and the per (user, plan) day plan setting and daily reset
// (FS-KK5FT); and the custom day plan beside it (FS-QVWTD): its read, add,
// remove and pickable items, and Order my day (FS-BQ6GA); and the caller's
// account-level focus style (FS-BQ6GA R24) and Skip for now on an entry of
// either plan (R16); and the remove of a generated plan's entry (FS-9UZD3).
type DayPlanService interface {
	GetDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.DayPlan, error)
	PlanMyDay(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.DayPlan, error)
	TickEntry(ctx context.Context, entryID, userID uuid.UUID, itemID *uuid.UUID) (dayplan.Entry, error)
	UntickEntry(ctx context.Context, entryID, userID uuid.UUID) error
	SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (dayplan.Entry, error)
	RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error
	SetItemRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error
	SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (dayplan.Settings, error)
	SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (dayplan.Settings, error)

	GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.CustomDayPlan, error)
	AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (dayplan.CustomDayPlan, error)
	RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error
	ListPickableItems(ctx context.Context, planID, userID uuid.UUID, q string) ([]dayplan.PickableItem, error)
	OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (dayplan.OrderOutcome, dayplan.CustomDayPlan, error)

	SetFocusStyle(ctx context.Context, userID uuid.UUID, style dayplan.FocusStyle) (dayplan.FocusStyle, error)
}

// NoteSummaryService writes a note's summary on request and returns it
// (FS-PGG2N R38-R44); notesummary.Service implements it.
type NoteSummaryService interface {
	Summarize(ctx context.Context, planID, userID, itemID uuid.UUID) (string, error)
}

type Handler struct {
	pb.UnimplementedInsightsServiceServer
	service       InsightsService
	dayPlans      DayPlanService
	noteSummaries NoteSummaryService
}

func NewHandler(s InsightsService, dayPlans DayPlanService, noteSummaries NoteSummaryService) *Handler {
	return &Handler{service: s, dayPlans: dayPlans, noteSummaries: noteSummaries}
}

// badUUID builds an InvalidArgument-class domain error for a malformed id so it
// flows through the shared mapper like any other domain error.
func badUUID(field, value string) error {
	return fmt.Errorf("%w: %s %q", commonconstants.ErrUUIDCouldNotBeParsed, field, value)
}

// parseIDs parses the (plan_id, user_id) pair common to every request.
func parseIDs(planIDStr, userIDStr string) (uuid.UUID, uuid.UUID, error) {
	planID, err := uuid.Parse(planIDStr)
	if err != nil {
		return uuid.Nil, uuid.Nil, badUUID("plan_id", planIDStr)
	}
	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		return uuid.Nil, uuid.Nil, badUUID("user_id", userIDStr)
	}
	return planID, userID, nil
}

func (h *Handler) GenerateSuggestion(ctx context.Context, req *pb.GenerateSuggestionRequest) (*pb.GenerateSuggestionResponse, error) {
	planID, userID, err := parseIDs(req.PlanId, req.UserId)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: generate suggestion", err)
	}

	suggestion, err := h.service.GenerateSuggestion(ctx, planID, userID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: generate suggestion", generationStatus(err))
	}
	return &pb.GenerateSuggestionResponse{Suggestion: suggestion}, nil
}

// GetSuggestedVideos serves the plan's stored videos. A read: it never
// generates (ADR-0019 clause 2).
func (h *Handler) GetSuggestedVideos(ctx context.Context, req *pb.GetSuggestedVideosRequest) (*pb.GetSuggestedVideosResponse, error) {
	planID, userID, err := parseIDs(req.PlanId, req.UserId)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: get suggested videos", err)
	}

	videos, err := h.service.GetSuggestedVideos(ctx, planID, userID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: get suggested videos", err)
	}
	return &pb.GetSuggestedVideosResponse{Videos: videosToPB(videos)}, nil
}

// RefreshSuggestedVideos is the user's Refresh videos press: it generates,
// stores and returns the plan's videos (ADR-0019 clause 1).
func (h *Handler) RefreshSuggestedVideos(ctx context.Context, req *pb.RefreshSuggestedVideosRequest) (*pb.RefreshSuggestedVideosResponse, error) {
	planID, userID, err := parseIDs(req.PlanId, req.UserId)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: refresh suggested videos", err)
	}

	videos, err := h.service.RefreshSuggestedVideos(ctx, planID, userID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, "insights: refresh suggested videos", generationStatus(err))
	}
	return &pb.RefreshSuggestedVideosResponse{Videos: videosToPB(videos)}, nil
}

func videosToPB(videos []Video) []*pb.Video {
	out := make([]*pb.Video, 0, len(videos))
	for _, v := range videos {
		out = append(out, &pb.Video{
			Title:       v.Title,
			Url:         v.URL,
			Source:      v.Source,
			Type:        v.Type,
			Description: v.Description,
		})
	}
	return out
}

// GetDayPlan serves FS-02JBZ's read: the stored day plan or not_planned,
// never a generation (R14).
func (h *Handler) GetDayPlan(ctx context.Context, req *pb.GetDayPlanRequest) (*pb.GetDayPlanResponse, error) {
	const op = "insights: get day plan"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	p, err := h.dayPlans.GetDayPlan(ctx, planID, userID, req.GetDate())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, dayPlanStatus(err))
	}
	return &pb.GetDayPlanResponse{DayPlan: toPBDayPlan(p)}, nil
}

// PlanMyDay serves FS-02JBZ's draw (R13): its refusals are the date rule and
// the refresh cap (R15, R22). A failed generation is not one of them: the day
// plan falls back to a rules plan (R36).
func (h *Handler) PlanMyDay(ctx context.Context, req *pb.PlanMyDayRequest) (*pb.PlanMyDayResponse, error) {
	const op = "insights: plan my day"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	p, err := h.dayPlans.PlanMyDay(ctx, planID, userID, req.GetDate())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, dayPlanStatus(err))
	}
	return &pb.PlanMyDayResponse{DayPlan: toPBDayPlan(p)}, nil
}

// TickDayPlanEntry serves FS-02JBZ's day tick (R25-R28, R30).
func (h *Handler) TickDayPlanEntry(ctx context.Context, req *pb.TickDayPlanEntryRequest) (*pb.TickDayPlanEntryResponse, error) {
	const op = "insights: tick day plan entry"
	entryID, userID, err := parseEntryIDs(req.GetEntryId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	var itemID *uuid.UUID
	if req.ItemId != nil {
		id, err := uuid.Parse(req.GetItemId())
		if err != nil {
			return nil, commongrpc.Fail(ctx, op, badUUID("item_id", req.GetItemId()))
		}
		itemID = &id
	}
	e, err := h.dayPlans.TickEntry(ctx, entryID, userID, itemID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, tickStatus(err))
	}
	return &pb.TickDayPlanEntryResponse{Entry: toPBEntry(e)}, nil
}

// UntickDayPlanEntry serves FS-02JBZ's untick (R29, R30).
func (h *Handler) UntickDayPlanEntry(ctx context.Context, req *pb.UntickDayPlanEntryRequest) (*pb.UntickDayPlanEntryResponse, error) {
	const op = "insights: untick day plan entry"
	entryID, userID, err := parseEntryIDs(req.GetEntryId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	if err := h.dayPlans.UntickEntry(ctx, entryID, userID); err != nil {
		return nil, commongrpc.Fail(ctx, op, tickStatus(err))
	}
	return &pb.UntickDayPlanEntryResponse{}, nil
}

// SkipDayPlanEntry serves FS-BQ6GA's Skip for now (R16, R18): the entry
// comes back as served, skipped_at set. An entry that is not the caller's
// current one, and a plan the caller cannot reach, are NotFound; the date
// rule is the day plan's.
func (h *Handler) SkipDayPlanEntry(ctx context.Context, req *pb.SkipDayPlanEntryRequest) (*pb.SkipDayPlanEntryResponse, error) {
	const op = "insights: skip day plan entry"
	entryID, userID, err := parseEntryIDs(req.GetEntryId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	e, err := h.dayPlans.SkipDayPlanEntry(ctx, entryID, userID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, dayPlanStatus(err))
	}
	return &pb.SkipDayPlanEntryResponse{Entry: toPBEntry(e)}, nil
}

// SetItemRevisions serves FS-02JBZ's revisions switch (R47, R48). A plan the
// caller cannot access and an item not in the plan are both NotFound.
func (h *Handler) SetItemRevisions(ctx context.Context, req *pb.SetItemRevisionsRequest) (*pb.SetItemRevisionsResponse, error) {
	const op = "insights: set item revisions"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	itemID, err := uuid.Parse(req.GetItemId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, badUUID("item_id", req.GetItemId()))
	}
	if err := h.dayPlans.SetItemRevisions(ctx, planID, userID, itemID, req.GetEnabled()); err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.SetItemRevisionsResponse{}, nil
}

// SetDayPlanSettings serves FS-02JBZ's day plan setting (§Change: Hours a
// day, R102-R107). Daily minutes off the range or step are InvalidArgument
// (R105); a plan the caller cannot access is NotFound (R106).
func (h *Handler) SetDayPlanSettings(ctx context.Context, req *pb.SetDayPlanSettingsRequest) (*pb.SetDayPlanSettingsResponse, error) {
	const op = "insights: set day plan settings"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	var minutes *int
	if req.DailyMinutes != nil {
		m := int(req.GetDailyMinutes())
		minutes = &m
	}
	saved, err := h.dayPlans.SetDayPlanSettings(ctx, planID, userID, minutes)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.SetDayPlanSettingsResponse{Settings: toPBSettings(saved)}, nil
}

// SetDayPlanReset serves FS-KK5FT's daily reset (R3-R5, §Change R48, R60):
// enabled, hour and keep to-dos (keep_todos absent is false), and the
// caller's whole setting back. An hour outside 0-12 is InvalidArgument (R4);
// a plan the caller cannot access is NotFound.
func (h *Handler) SetDayPlanReset(ctx context.Context, req *pb.SetDayPlanResetRequest) (*pb.SetDayPlanResetResponse, error) {
	const op = "insights: set day plan reset"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	saved, err := h.dayPlans.SetDayPlanReset(ctx, planID, userID, req.GetEnabled(), int(req.GetHour()), req.GetKeepTodos())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.SetDayPlanResetResponse{Settings: toPBSettings(saved)}, nil
}

// SetFocusStyle serves FS-BQ6GA's focus style (R24): the caller's one style
// for every plan, saved with no plan and returned as stored. A style outside
// the four is InvalidArgument.
func (h *Handler) SetFocusStyle(ctx context.Context, req *pb.SetFocusStyleRequest) (*pb.SetFocusStyleResponse, error) {
	const op = "insights: set focus style"
	userID, err := uuid.Parse(req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, badUUID("user_id", req.GetUserId()))
	}
	saved, err := h.dayPlans.SetFocusStyle(ctx, userID, dayplan.FocusStyle(req.GetFocusStyle()))
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	return &pb.SetFocusStyleResponse{FocusStyle: string(saved)}, nil
}

// GetCustomDayPlan serves FS-QVWTD's read of the caller's custom day plan
// (R14): planned with its entries, or not_planned. It never generates.
func (h *Handler) GetCustomDayPlan(ctx context.Context, req *pb.GetCustomDayPlanRequest) (*pb.GetCustomDayPlanResponse, error) {
	const op = "insights: get custom day plan"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	p, err := h.dayPlans.GetCustomDayPlan(ctx, planID, userID, req.GetDate())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, customDayPlanStatus(err))
	}
	return &pb.GetCustomDayPlanResponse{Plan: toPBCustomDayPlan(p)}, nil
}

// AddCustomDayPlanEntry serves FS-QVWTD's add (R9-R11): the plan after the
// add, or unchanged when the item was already in it.
func (h *Handler) AddCustomDayPlanEntry(ctx context.Context, req *pb.AddCustomDayPlanEntryRequest) (*pb.AddCustomDayPlanEntryResponse, error) {
	const op = "insights: add custom day plan entry"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	itemID, err := uuid.Parse(req.GetItemId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, badUUID("item_id", req.GetItemId()))
	}
	p, err := h.dayPlans.AddCustomDayPlanEntry(ctx, planID, userID, req.GetDate(), itemID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, customDayPlanStatus(err))
	}
	return &pb.AddCustomDayPlanEntryResponse{Plan: toPBCustomDayPlan(p)}, nil
}

// RemoveCustomDayPlanEntry serves FS-QVWTD's remove (R12).
func (h *Handler) RemoveCustomDayPlanEntry(ctx context.Context, req *pb.RemoveCustomDayPlanEntryRequest) (*pb.RemoveCustomDayPlanEntryResponse, error) {
	const op = "insights: remove custom day plan entry"
	entryID, userID, err := parseEntryIDs(req.GetEntryId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	if err := h.dayPlans.RemoveCustomDayPlanEntry(ctx, entryID, userID); err != nil {
		return nil, commongrpc.Fail(ctx, op, customDayPlanStatus(err))
	}
	return &pb.RemoveCustomDayPlanEntryResponse{}, nil
}

// RemoveDayPlanEntry serves FS-9UZD3's remove of an entry from the
// caller's current generated day plan (R12, R13). An entry that is not in it,
// and a plan the caller cannot reach, are NotFound; the date rule is the day
// plan's. Its refusals are the custom remove's, so the wire answers match.
func (h *Handler) RemoveDayPlanEntry(ctx context.Context, req *pb.RemoveDayPlanEntryRequest) (*pb.RemoveDayPlanEntryResponse, error) {
	const op = "insights: remove day plan entry"
	entryID, userID, err := parseEntryIDs(req.GetEntryId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	if err := h.dayPlans.RemoveDayPlanEntry(ctx, entryID, userID); err != nil {
		return nil, commongrpc.Fail(ctx, op, dayPlanStatus(err))
	}
	return &pb.RemoveDayPlanEntryResponse{}, nil
}

// OrderCustomDayPlan serves FS-BQ6GA's Order my day (R1-R13): the outcome,
// ordered or kept, and the custom plan as the key then serves it. A failed
// generation is a kept outcome, never an error, so LLM_BUDGET_EXHAUSTED is
// never answered here (R9).
func (h *Handler) OrderCustomDayPlan(ctx context.Context, req *pb.OrderCustomDayPlanRequest) (*pb.OrderCustomDayPlanResponse, error) {
	const op = "insights: order custom day plan"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	outcome, p, err := h.dayPlans.OrderCustomDayPlan(ctx, planID, userID, req.GetDate())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, orderStatus(err))
	}
	return &pb.OrderCustomDayPlanResponse{Outcome: string(outcome), Plan: toPBCustomDayPlan(p)}, nil
}

// ListDayPlanCandidates serves FS-QVWTD's pickable items (R17); an unset q
// filters nothing. The RPC and its DayPlanCandidate message keep their wire
// names; in the domain they are dayplan.PickableItem.
func (h *Handler) ListDayPlanCandidates(ctx context.Context, req *pb.ListDayPlanCandidatesRequest) (*pb.ListDayPlanCandidatesResponse, error) {
	const op = "insights: list day plan candidates"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	cs, err := h.dayPlans.ListPickableItems(ctx, planID, userID, req.GetQ())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, customDayPlanStatus(err))
	}
	out := make([]*pb.DayPlanCandidate, 0, len(cs))
	for _, c := range cs {
		candidate := &pb.DayPlanCandidate{ItemId: c.ItemID.String(), Text: c.Text}
		if c.ParentItemID != nil {
			id, text := c.ParentItemID.String(), c.ParentText
			candidate.ParentItemId, candidate.ParentText = &id, &text
		}
		out = append(out, candidate)
	}
	return &pb.ListDayPlanCandidatesResponse{Candidates: out}, nil
}

// SummarizeNote serves FS-PGG2N's AI summary (R38-R44): the text only, with
// nothing stored.
func (h *Handler) SummarizeNote(ctx context.Context, req *pb.SummarizeNoteRequest) (*pb.SummarizeNoteResponse, error) {
	const op = "insights: summarize note"
	planID, userID, err := parseIDs(req.GetPlanId(), req.GetUserId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, err)
	}
	itemID, err := uuid.Parse(req.GetItemId())
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, badUUID("item_id", req.GetItemId()))
	}
	summary, err := h.noteSummaries.Summarize(ctx, planID, userID, itemID)
	if err != nil {
		return nil, commongrpc.Fail(ctx, op, noteSummaryStatus(err))
	}
	return &pb.SummarizeNoteResponse{Summary: summary}, nil
}

// noteSummaryStatus gives a note summary's refusals their wire form
// (FS-PGG2N §API surface): a task is FailedPrecondition with ITEM_NOT_A_NOTE
// (400 at the gateway), a failed model call is Unavailable with
// NOTE_SUMMARY_FAILED (503, told apart from an unreachable service by code),
// and the budget refusal is the generators' own. A NotFound goes to the
// shared mapper as is.
func noteSummaryStatus(err error) error {
	switch {
	case errors.Is(err, notesummary.ErrNotANote):
		return commongrpc.WithCode(codes.FailedPrecondition, errcode.ItemNotANote, err.Error())
	case errors.Is(err, notesummary.ErrFailed):
		return commongrpc.WithCode(codes.Unavailable, errcode.NoteSummaryFailed, err.Error())
	default:
		return generationStatus(err)
	}
}

// parseEntryIDs parses the (entry_id, user_id) pair of a day tick request.
func parseEntryIDs(entryIDStr, userIDStr string) (uuid.UUID, uuid.UUID, error) {
	entryID, err := uuid.Parse(entryIDStr)
	if err != nil {
		return uuid.Nil, uuid.Nil, badUUID("entry_id", entryIDStr)
	}
	userID, err := uuid.Parse(userIDStr)
	if err != nil {
		return uuid.Nil, uuid.Nil, badUUID("user_id", userIDStr)
	}
	return entryID, userID, nil
}

// tickStatus gives a day tick's refusals their wire form: an entry that cannot
// be ticked is FailedPrecondition with DAY_PLAN_ENTRY_NOT_TICKABLE (R26, 400
// at the gateway); the date rule is the day plan's (R30). An unknown entry is
// a NotFound for the shared mapper.
func tickStatus(err error) error {
	if errors.Is(err, dayplan.ErrEntryNotTickable) {
		return commongrpc.WithCode(codes.FailedPrecondition, errcode.DayPlanEntryNotTickable, err.Error())
	}
	return dayPlanStatus(err)
}

// customDayPlanStatus gives a custom day plan's refusals their wire form
// (FS-QVWTD R19): a full plan and an item that cannot be picked are
// FailedPrecondition with CUSTOM_DAY_PLAN_FULL and DAY_PLAN_ITEM_NOT_PICKABLE
// (400 at the gateway, as DAY_PLAN_ENTRY_NOT_TICKABLE); the date rule is the
// day plan's. A NotFound goes to the shared mapper as is.
func customDayPlanStatus(err error) error {
	switch {
	case errors.Is(err, dayplan.ErrCustomDayPlanFull):
		return commongrpc.WithCode(codes.FailedPrecondition, errcode.CustomDayPlanFull, err.Error())
	case errors.Is(err, dayplan.ErrItemNotPickable):
		return commongrpc.WithCode(codes.FailedPrecondition, errcode.DayPlanItemNotPickable, err.Error())
	default:
		return dayPlanStatus(err)
	}
}

// orderStatus gives Order my day's refusals their wire form: the key's
// orders spent is ResourceExhausted with DAY_PLAN_ORDER_LIMIT (FS-BQ6GA R13,
// 429 at the gateway); the rest are a custom day plan's.
func orderStatus(err error) error {
	if errors.Is(err, dayplan.ErrOrderLimitReached) {
		return commongrpc.WithCode(codes.ResourceExhausted, errcode.DayPlanOrderLimit, err.Error())
	}
	return customDayPlanStatus(err)
}

// generationStatus gives the legacy generators' refusals their wire form, each
// ResourceExhausted with its code as ErrorInfo, which the gateway maps to 429:
// the budget refusal is LLM_BUDGET_EXHAUSTED (FS-02JBZ R33), a person's spent
// video refreshes VIDEO_REFRESH_LIMIT_REACHED. Anything else goes to the
// shared mapper as is.
func generationStatus(err error) error {
	if errors.Is(err, ai.ErrBudgetExhausted) {
		return commongrpc.WithCode(codes.ResourceExhausted, errcode.LLMBudgetExhausted, err.Error())
	}
	if errors.Is(err, ErrVideoRefreshLimitReached) {
		return commongrpc.WithCode(codes.ResourceExhausted, errcode.VideoRefreshLimitReached, err.Error())
	}
	return err
}

// dayPlanStatus gives the day plan's own refusals their wire form: the date
// and refresh-cap refusals carry their domain codes as ErrorInfo (FS-DF4ZB R17,
// R21, R52). Anything else goes to the shared mapper as is. A failed
// generation is never one of them: the day plan falls back to rules (R36).
func dayPlanStatus(err error) error {
	switch {
	case errors.Is(err, guided.ErrDateOutOfRange):
		return commongrpc.WithCode(codes.InvalidArgument, errcode.BriefDateOutOfRange, err.Error())
	case errors.Is(err, guided.ErrRefreshLimitReached):
		return commongrpc.WithCode(codes.ResourceExhausted, errcode.BriefRefreshLimitReached, err.Error())
	default:
		return err
	}
}

// Day plan status values on the wire (FS-02JBZ §API surface).
const (
	dayPlanPlanned    = "planned"
	dayPlanNotPlanned = "not_planned"
)

// toPBDayPlan maps a day plan. Source and generated_at are set iff it is
// planned; groups are never nil.
func toPBDayPlan(p dayplan.DayPlan) *pb.DayPlan {
	out := &pb.DayPlan{
		PlanId:             p.Key.PlanID.String(),
		Date:               p.Key.Date.Format(guided.DateLayout),
		Status:             dayPlanNotPlanned,
		RefreshesRemaining: int32(p.RefreshesRemaining),
		Groups:             make([]*pb.DayPlanGroup, 0, len(p.Groups)),
		Settings:           toPBSettings(p.Settings),
	}
	if p.Planned {
		source := string(p.Source)
		out.Status, out.Source, out.GeneratedAt = dayPlanPlanned, &source, timestamppb.New(p.GeneratedAt)
	}
	for _, g := range p.Groups {
		group := &pb.DayPlanGroup{Label: g.Label, Entries: make([]*pb.DayPlanEntry, 0, len(g.Entries))}
		for _, e := range g.Entries {
			group.Entries = append(group.Entries, toPBEntry(e))
		}
		out.Groups = append(out.Groups, group)
	}
	return out
}

// toPBCustomDayPlan maps a custom day plan; entries are never nil, and
// orders_remaining is always filled (FS-BQ6GA R14).
func toPBCustomDayPlan(p dayplan.CustomDayPlan) *pb.CustomDayPlan {
	out := &pb.CustomDayPlan{
		PlanId:          p.Key.PlanID.String(),
		Date:            p.Key.Date.Format(guided.DateLayout),
		Status:          dayPlanNotPlanned,
		Entries:         make([]*pb.DayPlanEntry, 0, len(p.Entries)),
		OrdersRemaining: int32(p.OrdersRemaining),
	}
	if p.Planned {
		out.Status = dayPlanPlanned
	}
	for _, e := range p.Entries {
		out.Entries = append(out.Entries, toPBEntry(e))
	}
	return out
}

// toPBSettings maps a day plan setting; unset daily minutes stay unset, and
// the reset, keep included, and the focus style are always filled (FS-KK5FT
// R29, §Change R60, FS-BQ6GA R25).
func toPBSettings(s dayplan.Settings) *pb.DayPlanSettings {
	out := &pb.DayPlanSettings{
		Asked: s.Asked, ResetEnabled: s.Reset.Enabled, ResetHour: int32(s.Reset.Hour), ResetKeepTodos: s.Reset.Keep,
		FocusStyle: string(s.FocusStyle),
	}
	if s.DailyMinutes != nil {
		m := int32(*s.DailyMinutes)
		out.DailyMinutes = &m
	}
	return out
}

// toPBEntry maps an entry; skipped_at is set iff the entry was skipped
// (FS-BQ6GA R17).
func toPBEntry(e dayplan.Entry) *pb.DayPlanEntry {
	out := &pb.DayPlanEntry{Id: e.ID.String(), Kind: string(e.Kind), Text: e.Text, Reason: e.Reason, Ticked: e.Ticked}
	if e.ItemID != nil {
		id := e.ItemID.String()
		out.ItemId = &id
	}
	if e.ParentItemID != nil {
		id := e.ParentItemID.String()
		out.ParentItemId = &id
	}
	if e.Minutes != nil {
		m := int32(*e.Minutes)
		out.Minutes = &m
	}
	if e.Revision != nil {
		r := int32(*e.Revision)
		out.Revision = &r
	}
	if e.RevisionsEnabled != nil {
		enabled := *e.RevisionsEnabled
		out.RevisionsEnabled = &enabled
	}
	if e.SkippedAt != nil {
		out.SkippedAt = timestamppb.New(*e.SkippedAt)
	}
	return out
}
