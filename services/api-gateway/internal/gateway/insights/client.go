// Package insightsgw is the gateway's gRPC client for insights-service.
//
// It replaces the in-process insights implementation that lived in
// internal/insights — the last piece of the AI-suggestion domain still
// physically inside the gateway after the strangler split. The HTTP surface
// these calls sit behind was serialized first (FS-0004 I-0019), so the contract
// was established before this rewrite landed underneath it (ADR-0002 §6).
package insightsgw

import (
	"context"
	"fmt"
	"sync"

	pb "github.com/darkphotonKN/fireplace/common/api/proto/insights"
	"github.com/darkphotonKN/fireplace/common/discovery"
	insightstransport "github.com/darkphotonKN/fireplace/services/api-gateway/internal/insights"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/connectivity"
)

const targetService = "insights"

// Client wraps a long-lived gRPC connection to insights-service. Cached
// ClientConn, lazy redial on Shutdown — same shape as gateway/auth,
// gateway/plan and gateway/calendar.
type Client struct {
	registry discovery.Registry
	mu       sync.Mutex
	conn     *grpc.ClientConn
}

func NewClient(registry discovery.Registry) *Client {
	return &Client{registry: registry}
}

func (c *Client) ensureConn(ctx context.Context) (*grpc.ClientConn, error) {
	c.mu.Lock()
	defer c.mu.Unlock()

	if c.conn != nil && c.conn.GetState() != connectivity.Shutdown {
		return c.conn, nil
	}
	conn, err := discovery.ServiceConnection(ctx, targetService, c.registry)
	if err != nil {
		return nil, err
	}
	c.conn = conn
	return conn, nil
}

func (c *Client) Close() error {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.conn == nil {
		return nil
	}
	err := c.conn.Close()
	c.conn = nil
	return err
}

// GenerateSuggestions returns one actionable next checklist item.
//
// userID is now carried where the in-process implementation took only a plan
// id: insights-service fetches plan context through plan-service, which
// enforces ownership. The gateway asserted nothing here before.
func (c *Client) GenerateSuggestions(ctx context.Context, planID, userID uuid.UUID) (string, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return "", err
	}
	resp, err := pb.NewInsightsServiceClient(conn).GenerateSuggestion(ctx, &pb.GenerateSuggestionRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
	})
	if err != nil {
		return "", err
	}
	return resp.GetSuggestion(), nil
}

// GetSuggestedVideos returns the plan's stored videos. A read: insights never
// generates for it (ADR-0019).
func (c *Client) GetSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]insightstransport.VideoSuggestionResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return nil, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).GetSuggestedVideos(ctx, &pb.GetSuggestedVideosRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
	})
	if err != nil {
		return nil, err
	}
	return videosFromPB(resp.GetVideos()), nil
}

// RefreshSuggestedVideos generates, stores and returns the plan's videos: the
// user's Refresh videos press.
func (c *Client) RefreshSuggestedVideos(ctx context.Context, planID, userID uuid.UUID) ([]insightstransport.VideoSuggestionResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return nil, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).RefreshSuggestedVideos(ctx, &pb.RefreshSuggestedVideosRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
	})
	if err != nil {
		return nil, err
	}
	return videosFromPB(resp.GetVideos()), nil
}

// videosFromPB translates the proto Video into the gateway's transport mirror
// rather than leaking a protobuf message into the serialized surface
// (ADR-0003 §3).
func videosFromPB(videos []*pb.Video) []insightstransport.VideoSuggestionResponse {
	out := make([]insightstransport.VideoSuggestionResponse, 0, len(videos))
	for _, v := range videos {
		out = append(out, insightstransport.VideoSuggestionResponse{
			Title:       v.GetTitle(),
			URL:         v.GetUrl(),
			Source:      v.GetSource(),
			Type:        v.GetType(),
			Description: v.GetDescription(),
		})
	}
	return out
}

// GetDayPlan returns the caller's day plan for the plan and date, or its
// not_planned state (FS-02JBZ R14). Domain refusals arrive as gRPC status with
// an ErrorInfo code and are returned untouched for apierr to map.
func (c *Client) GetDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (insightstransport.DayPlanResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).GetDayPlan(ctx, &pb.GetDayPlanRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
		Date:   date,
	})
	if err != nil {
		return insightstransport.DayPlanResponse{}, err
	}
	return toDayPlan(resp.GetDayPlan())
}

// PlanMyDay draws or redraws the caller's day plan for the plan and date
// (FS-02JBZ R13). The cap refusal arrives as ResourceExhausted with an
// ErrorInfo code and is returned untouched for apierr to map (429).
func (c *Client) PlanMyDay(ctx context.Context, planID, userID uuid.UUID, date string) (insightstransport.DayPlanResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).PlanMyDay(ctx, &pb.PlanMyDayRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
		Date:   date,
	})
	if err != nil {
		return insightstransport.DayPlanResponse{}, err
	}
	return toDayPlan(resp.GetDayPlan())
}

// TickDayPlanEntry ticks an entry of the caller's day plan done for its date
// (FS-02JBZ R25), binding an unbound new step to itemID. Refusals arrive as
// gRPC status (DAY_PLAN_ENTRY_NOT_TICKABLE as ErrorInfo on
// FailedPrecondition) and are returned untouched for apierr to map.
func (c *Client) TickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID, itemID *uuid.UUID) (insightstransport.DayPlanEntryResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	req := &pb.TickDayPlanEntryRequest{EntryId: entryID.String(), UserId: userID.String()}
	if itemID != nil {
		id := itemID.String()
		req.ItemId = &id
	}
	resp, err := pb.NewInsightsServiceClient(conn).TickDayPlanEntry(ctx, req)
	if err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	return toDayPlanEntry(resp.GetEntry())
}

// UntickDayPlanEntry removes the day tick of an entry of the caller's day plan
// (FS-02JBZ R29).
func (c *Client) UntickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return err
	}
	_, err = pb.NewInsightsServiceClient(conn).UntickDayPlanEntry(ctx, &pb.UntickDayPlanEntryRequest{
		EntryId: entryID.String(), UserId: userID.String(),
	})
	return err
}

// SetItemRevisions switches the revision ladder for one item of the caller's
// plan (FS-02JBZ R47, R48). NotFound (plan or item) is returned untouched for
// apierr to map.
func (c *Client) SetItemRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return err
	}
	_, err = pb.NewInsightsServiceClient(conn).SetItemRevisions(ctx, &pb.SetItemRevisionsRequest{
		PlanId: planID.String(), UserId: userID.String(), ItemId: itemID.String(), Enabled: enabled,
	})
	return err
}

// SetDayPlanSettings saves the caller's day plan setting for the plan
// (FS-02JBZ §Change: Hours a day, R102): dailyMinutes, or nil for the default.
// NotFound (plan) and InvalidArgument (off range or step, which the gateway
// never forwards) are returned untouched for apierr to map.
func (c *Client) SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (insightstransport.DayPlanSettingsResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanSettingsResponse{}, err
	}
	req := &pb.SetDayPlanSettingsRequest{PlanId: planID.String(), UserId: userID.String()}
	if dailyMinutes != nil {
		m := int32(*dailyMinutes)
		req.DailyMinutes = &m
	}
	resp, err := pb.NewInsightsServiceClient(conn).SetDayPlanSettings(ctx, req)
	if err != nil {
		return insightstransport.DayPlanSettingsResponse{}, err
	}
	return toDayPlanSettings(resp.GetSettings()), nil
}

// SetDayPlanReset saves the caller's daily reset for the plan, keep included
// (FS-KK5FT R25, R60), and returns the whole setting. NotFound (plan) and
// InvalidArgument (hour off range, which the gateway never forwards) are
// returned untouched for apierr to map.
func (c *Client) SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (insightstransport.DayPlanSettingsResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanSettingsResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).SetDayPlanReset(ctx, &pb.SetDayPlanResetRequest{
		PlanId: planID.String(), UserId: userID.String(), Enabled: enabled, Hour: int32(hour), KeepTodos: keep,
	})
	if err != nil {
		return insightstransport.DayPlanSettingsResponse{}, err
	}
	return toDayPlanSettings(resp.GetSettings()), nil
}

// SkipDayPlanEntry stamps an entry of the caller's current day plan skipped
// now and returns it (FS-BQ6GA R16). NotFound (not a current entry of the
// caller, or the plan out of reach) and BRIEF_DATE_OUT_OF_RANGE are returned
// untouched for apierr to map.
func (c *Client) SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (insightstransport.DayPlanEntryResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).SkipDayPlanEntry(ctx, &pb.SkipDayPlanEntryRequest{
		EntryId: entryID.String(), UserId: userID.String(),
	})
	if err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	return toDayPlanEntry(resp.GetEntry())
}

// RemoveDayPlanEntry deletes an entry from the caller's current generated day
// plan (FS-9UZD3 R12). NotFound (not in the caller's current generated plan,
// or the plan out of reach) and BRIEF_DATE_OUT_OF_RANGE are returned untouched
// for apierr to map.
func (c *Client) RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return err
	}
	_, err = pb.NewInsightsServiceClient(conn).RemoveDayPlanEntry(ctx, &pb.RemoveDayPlanEntryRequest{
		EntryId: entryID.String(), UserId: userID.String(),
	})
	return err
}

// SetFocusStyle saves the caller's account-level focus style and returns it
// as stored (FS-BQ6GA R24). It names no plan. InvalidArgument (a style
// outside the four, which the gateway never forwards) is returned untouched
// for apierr to map.
func (c *Client) SetFocusStyle(ctx context.Context, userID uuid.UUID, style string) (string, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return "", err
	}
	resp, err := pb.NewInsightsServiceClient(conn).SetFocusStyle(ctx, &pb.SetFocusStyleRequest{
		UserId: userID.String(), FocusStyle: style,
	})
	if err != nil {
		return "", err
	}
	return resp.GetFocusStyle(), nil
}

// defaultFocusStyle is the style of a caller who never saved one (FS-BQ6GA
// R23, R25).
const defaultFocusStyle = "up_next"

// toDayPlanSettings translates a proto day plan setting; unset minutes stay
// nil. nil (never sent) is the default setting: not asked, the reset on at
// 12am with keep off (FS-KK5FT R6, R60), never proto3's zero values, which
// would read as the reset switched off, and the default focus style. An empty
// focus style (an insights-service that predates it) is the default too, so
// the published value is always in its enum (FS-BQ6GA R36).
func toDayPlanSettings(s *pb.DayPlanSettings) insightstransport.DayPlanSettingsResponse {
	if s == nil {
		return insightstransport.DayPlanSettingsResponse{ResetEnabled: true, FocusStyle: defaultFocusStyle}
	}
	out := insightstransport.DayPlanSettingsResponse{
		Asked: s.GetAsked(), ResetEnabled: s.GetResetEnabled(), ResetHour: int(s.GetResetHour()),
		ResetKeepTodos: s.GetResetKeepTodos(), FocusStyle: s.GetFocusStyle(),
	}
	if out.FocusStyle == "" {
		out.FocusStyle = defaultFocusStyle
	}
	if s.DailyMinutes != nil {
		m := int(s.GetDailyMinutes())
		out.DailyMinutes = &m
	}
	return out
}

// toDayPlan translates the proto day plan into the gateway's transport mirror
// (ADR-0003 §3). A malformed id from insights-service is a server fault.
func toDayPlan(p *pb.DayPlan) (insightstransport.DayPlanResponse, error) {
	planID, err := uuid.Parse(p.GetPlanId())
	if err != nil {
		return insightstransport.DayPlanResponse{}, fmt.Errorf("insights gateway: day plan id %q: %w", p.GetPlanId(), err)
	}
	out := insightstransport.DayPlanResponse{
		PlanID:             planID,
		Date:               p.GetDate(),
		Status:             p.GetStatus(),
		Source:             p.GetSource(),
		RefreshesRemaining: int(p.GetRefreshesRemaining()),
		Groups:             make([]insightstransport.DayPlanGroupResponse, 0, len(p.GetGroups())),
		Settings:           toDayPlanSettings(p.GetSettings()),
	}
	if p.GeneratedAt != nil {
		at := p.GetGeneratedAt().AsTime()
		out.GeneratedAt = &at
	}
	for _, g := range p.GetGroups() {
		group := insightstransport.DayPlanGroupResponse{
			Label: g.GetLabel(), Entries: make([]insightstransport.DayPlanEntryResponse, 0, len(g.GetEntries())),
		}
		for _, e := range g.GetEntries() {
			entry, err := toDayPlanEntry(e)
			if err != nil {
				return insightstransport.DayPlanResponse{}, err
			}
			group.Entries = append(group.Entries, entry)
		}
		out.Groups = append(out.Groups, group)
	}
	return out, nil
}

func toDayPlanEntry(e *pb.DayPlanEntry) (insightstransport.DayPlanEntryResponse, error) {
	id, err := uuid.Parse(e.GetId())
	if err != nil {
		return insightstransport.DayPlanEntryResponse{}, fmt.Errorf("insights gateway: day plan entry id %q: %w", e.GetId(), err)
	}
	out := insightstransport.DayPlanEntryResponse{
		ID: id, Kind: e.GetKind(), Text: e.GetText(), Reason: e.GetReason(), Ticked: e.GetTicked(),
	}
	if out.ItemID, err = optionalUUID("item id", e.ItemId); err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	if out.ParentItemID, err = optionalUUID("parent item id", e.ParentItemId); err != nil {
		return insightstransport.DayPlanEntryResponse{}, err
	}
	if e.Minutes != nil {
		m := int(e.GetMinutes())
		out.Minutes = &m
	}
	if e.Revision != nil {
		r := int(e.GetRevision())
		out.Revision = &r
	}
	if e.RevisionsEnabled != nil {
		enabled := e.GetRevisionsEnabled()
		out.RevisionsEnabled = &enabled
	}
	if e.SkippedAt != nil {
		at := e.GetSkippedAt().AsTime()
		out.SkippedAt = &at
	}
	return out, nil
}

// optionalUUID parses an optional proto id; unset stays nil.
func optionalUUID(field string, s *string) (*uuid.UUID, error) {
	if s == nil {
		return nil, nil
	}
	id, err := uuid.Parse(*s)
	if err != nil {
		return nil, fmt.Errorf("insights gateway: day plan %s %q: %w", field, *s, err)
	}
	return &id, nil
}

// GetCustomDayPlan returns the caller's custom day plan for the plan and date,
// or its not_planned state (FS-QVWTD R14). Refusals (BRIEF_DATE_OUT_OF_RANGE,
// NotFound) are returned untouched for apierr to map.
func (c *Client) GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (insightstransport.CustomDayPlanResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.CustomDayPlanResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).GetCustomDayPlan(ctx, &pb.GetCustomDayPlanRequest{
		PlanId: planID.String(), UserId: userID.String(), Date: date,
	})
	if err != nil {
		return insightstransport.CustomDayPlanResponse{}, err
	}
	return toCustomDayPlan(resp.GetPlan())
}

// AddCustomDayPlanEntry adds a pickable item to the caller's custom day plan
// for the date and returns the plan (FS-QVWTD R9–R11). CUSTOM_DAY_PLAN_FULL
// and DAY_PLAN_ITEM_NOT_PICKABLE arrive as ErrorInfo on FailedPrecondition and
// are returned untouched for apierr to map (400).
func (c *Client) AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (insightstransport.CustomDayPlanResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.CustomDayPlanResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).AddCustomDayPlanEntry(ctx, &pb.AddCustomDayPlanEntryRequest{
		PlanId: planID.String(), UserId: userID.String(), Date: date, ItemId: itemID.String(),
	})
	if err != nil {
		return insightstransport.CustomDayPlanResponse{}, err
	}
	return toCustomDayPlan(resp.GetPlan())
}

// RemoveCustomDayPlanEntry deletes an entry from the caller's custom day plan
// (FS-QVWTD R12). NotFound (not a custom entry of the caller) is returned
// untouched for apierr to map.
func (c *Client) RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return err
	}
	_, err = pb.NewInsightsServiceClient(conn).RemoveCustomDayPlanEntry(ctx, &pb.RemoveCustomDayPlanEntryRequest{
		EntryId: entryID.String(), UserId: userID.String(),
	})
	return err
}

// ListDayPlanCandidates returns the plan's pickable items in tree order,
// filtered by q when set (FS-QVWTD R16, R17).
func (c *Client) ListDayPlanCandidates(ctx context.Context, planID, userID uuid.UUID, q *string) ([]insightstransport.DayPlanCandidateResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return nil, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).ListDayPlanCandidates(ctx, &pb.ListDayPlanCandidatesRequest{
		PlanId: planID.String(), UserId: userID.String(), Q: q,
	})
	if err != nil {
		return nil, err
	}
	return toDayPlanCandidates(resp.GetCandidates())
}

// OrderCustomDayPlan is Order my day (FS-BQ6GA R1–R11): it returns the
// outcome, ordered or kept, and the custom day plan as the key then serves it.
// DAY_PLAN_ORDER_LIMIT arrives as ErrorInfo on ResourceExhausted and, with
// NotFound and BRIEF_DATE_OUT_OF_RANGE, is returned untouched for apierr to
// map. A failed generation is not an error: it arrives as outcome kept.
func (c *Client) OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (insightstransport.OrderCustomDayPlanResponse, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return insightstransport.OrderCustomDayPlanResponse{}, err
	}
	resp, err := pb.NewInsightsServiceClient(conn).OrderCustomDayPlan(ctx, &pb.OrderCustomDayPlanRequest{
		PlanId: planID.String(), UserId: userID.String(), Date: date,
	})
	if err != nil {
		return insightstransport.OrderCustomDayPlanResponse{}, err
	}
	plan, err := toCustomDayPlan(resp.GetPlan())
	if err != nil {
		return insightstransport.OrderCustomDayPlanResponse{}, err
	}
	return insightstransport.OrderCustomDayPlanResponse{Outcome: resp.GetOutcome(), Plan: plan}, nil
}

// toCustomDayPlan translates the proto custom day plan into the gateway's
// transport mirror; entries are never nil. A malformed id is a server fault.
func toCustomDayPlan(p *pb.CustomDayPlan) (insightstransport.CustomDayPlanResponse, error) {
	planID, err := uuid.Parse(p.GetPlanId())
	if err != nil {
		return insightstransport.CustomDayPlanResponse{}, fmt.Errorf("insights gateway: custom day plan id %q: %w", p.GetPlanId(), err)
	}
	out := insightstransport.CustomDayPlanResponse{
		PlanID: planID, Date: p.GetDate(), Status: p.GetStatus(), OrdersRemaining: int(p.GetOrdersRemaining()),
		Entries: make([]insightstransport.DayPlanEntryResponse, 0, len(p.GetEntries())),
	}
	for _, e := range p.GetEntries() {
		entry, err := toDayPlanEntry(e)
		if err != nil {
			return insightstransport.CustomDayPlanResponse{}, err
		}
		out.Entries = append(out.Entries, entry)
	}
	return out, nil
}

// toDayPlanCandidates translates proto candidates; the list is never nil.
func toDayPlanCandidates(cs []*pb.DayPlanCandidate) ([]insightstransport.DayPlanCandidateResponse, error) {
	out := make([]insightstransport.DayPlanCandidateResponse, 0, len(cs))
	for _, c := range cs {
		itemID, err := uuid.Parse(c.GetItemId())
		if err != nil {
			return nil, fmt.Errorf("insights gateway: day plan candidate item id %q: %w", c.GetItemId(), err)
		}
		candidate := insightstransport.DayPlanCandidateResponse{ItemID: itemID, Text: c.GetText(), ParentText: c.ParentText}
		if candidate.ParentItemID, err = optionalUUID("candidate parent item id", c.ParentItemId); err != nil {
			return nil, err
		}
		out = append(out, candidate)
	}
	return out, nil
}

// SummarizeNote asks insights-service for a summary of one note's body
// (FS-PGG2N R38). It returns the text only: nothing is stored. Refusals arrive
// as gRPC status, ITEM_NOT_A_NOTE, LLM_BUDGET_EXHAUSTED and
// NOTE_SUMMARY_FAILED as ErrorInfo codes, and are returned untouched for
// apierr to map.
func (c *Client) SummarizeNote(ctx context.Context, planID, userID, itemID uuid.UUID) (string, error) {
	conn, err := c.ensureConn(ctx)
	if err != nil {
		return "", err
	}
	resp, err := pb.NewInsightsServiceClient(conn).SummarizeNote(ctx, &pb.SummarizeNoteRequest{
		PlanId: planID.String(),
		UserId: userID.String(),
		ItemId: itemID.String(),
	})
	if err != nil {
		return "", err
	}
	return resp.GetSummary(), nil
}
