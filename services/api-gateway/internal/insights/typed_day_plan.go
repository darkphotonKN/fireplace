package insights

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// Day plan operations (FS-02JBZ §API surface), served by insights-service over
// gRPC. Paths, types and fields say item and parent item, never "milestone"
// (ADR-0014, R61). New operations, so camelCase throughout (R57).

// DayPlanService is the gateway's seam to the day plan, satisfied by the
// insights-service gRPC client (internal/gateway/insights).
type DayPlanService interface {
	GetDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (DayPlanResponse, error)
	PlanMyDay(ctx context.Context, planID, userID uuid.UUID, date string) (DayPlanResponse, error)
	TickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID, itemID *uuid.UUID) (DayPlanEntryResponse, error)
	UntickDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error
	SetItemRevisions(ctx context.Context, planID, userID, itemID uuid.UUID, enabled bool) error
	SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (DayPlanSettingsResponse, error)
	SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (DayPlanSettingsResponse, error)
	SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (DayPlanEntryResponse, error)
	RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error
	SetFocusStyle(ctx context.Context, userID uuid.UUID, style string) (string, error)
}

// DayPlanResponse is FS-02JBZ's DayPlan, field for field.
type DayPlanResponse struct {
	PlanID             uuid.UUID              `json:"planId" format:"uuid" doc:"Plan id"`
	Date               string                 `json:"date" format:"date" doc:"The day plan's date as sent, YYYY-MM-DD"`
	Status             string                 `json:"status" enum:"planned,not_planned" doc:"planned once Plan my day has drawn for this date; not_planned until then"`
	Source             string                 `json:"source,omitempty" enum:"ai,rules" doc:"How the plan was drawn; present iff status is planned. rules is the basic plan"`
	GeneratedAt        *time.Time             `json:"generatedAt,omitempty" format:"date-time" doc:"When the plan was drawn; present iff status is planned, and unchanged when a redraw was served from the stored plan"`
	RefreshesRemaining int                    `json:"refreshesRemaining" minimum:"0" maximum:"3" doc:"Counted redraws left for this plan and date; 3 until the free first draw is used"`
	Groups             []DayPlanGroupResponse `json:"groups" maxItems:"3" nullable:"false" doc:"Zero to three groups, six entries at most across them; never null, empty when not_planned"`
	// No omitempty on purpose: settings is always present, in every status
	// (FS-02JBZ R101), so the client never null-checks it.
	Settings DayPlanSettingsResponse `json:"settings" doc:"The caller's day plan setting for this plan, in every status"`
}

// DayPlanSettingsResponse is FS-02JBZ's DayPlanSettings (§Change: Hours a day):
// one user's day plan setting for one plan. FS-KK5FT adds the daily reset
// (R28, R59), with no omitempty on purpose: every reset field is always
// present, filled with the default when the caller never saved one. FS-BQ6GA
// adds the caller's focus style (R25, R36), likewise always present: it is
// account-level, the same on every plan, but travels with each plan's setting.
type DayPlanSettingsResponse struct {
	DailyMinutes   *int   `json:"dailyMinutes,omitempty" minimum:"30" maximum:"720" multipleOf:"30" doc:"The caller's daily time on this plan, in whole minutes; absent when unset, and the day plan is sized for a typical day"`
	Asked          bool   `json:"asked" doc:"true once the caller has saved a setting for this plan, a null dailyMinutes included; false until then. Saving the daily reset never changes it"`
	ResetEnabled   bool   `json:"resetEnabled" doc:"The caller's daily reset for this plan, shared by the generated and the custom day plan: true, the day plans start fresh each day at resetHour; false, a day with nothing stored carries the latest stored day forward. true when the caller never saved one"`
	ResetHour      int    `json:"resetHour" minimum:"0" maximum:"12" doc:"The local hour the new day starts at while resetEnabled is true, 0 (12am) to 12 (12pm); 0 when the caller never saved one, and kept, unused, while resetEnabled is false"`
	ResetKeepTodos bool   `json:"resetKeepTodos" doc:"Keep to-dos, part of the caller's daily reset for this plan and shared by both day plans: true, while resetEnabled is true a new day starts with the latest stored day's to-dos, every one unticked; false, it starts fresh. false when the caller never saved one, and kept, unused, while resetEnabled is false"`
	FocusStyle     string `json:"focusStyle" enum:"spotlight,up_next,path,deck" doc:"How Focus mode presents the caller's day plans: spotlight, up_next, path or deck. Account-level, the same on every plan of the caller; up_next when the caller never saved one"`
}

// DayPlanGroupResponse is FS-02JBZ's DayPlanGroup: a label over entries.
type DayPlanGroupResponse struct {
	Label   string                 `json:"label" minLength:"1" maxLength:"40" doc:"Short topic label"`
	Entries []DayPlanEntryResponse `json:"entries" minItems:"1" maxItems:"6" nullable:"false" doc:"The group's entries, in order"`
}

// DayPlanEntryResponse is FS-02JBZ's DayPlanEntry; FS-BQ6GA adds skippedAt
// (R36) and the why an order writes into a custom entry's reason.
type DayPlanEntryResponse struct {
	ID               uuid.UUID  `json:"id" format:"uuid" doc:"Entry id"`
	Kind             string     `json:"kind" enum:"existing_item,new_step" doc:"existing_item points at an item of the plan; new_step proposes a new child of a parent item"`
	ItemID           *uuid.UUID `json:"itemId,omitempty" format:"uuid" doc:"The item; present iff kind is existing_item"`
	ParentItemID     *uuid.UUID `json:"parentItemId,omitempty" format:"uuid" doc:"For new_step, the parent item the step goes under; for existing_item, the item's parent if it has one"`
	Text             string     `json:"text" doc:"The item's description when drawn, or the proposed step text"`
	Reason           string     `json:"reason" doc:"One line: why today, or why it sits here. Empty on a custom entry no order has reached"`
	Minutes          *int       `json:"minutes,omitempty" minimum:"5" maximum:"240" doc:"Rough minutes estimate; absent on rules entries and on a custom day plan's entries"`
	Revision         *int       `json:"revision,omitempty" minimum:"1" maximum:"3" doc:"Revision number, set by the server only"`
	Ticked           bool       `json:"ticked" doc:"Day tick for this entry's date"`
	RevisionsEnabled *bool      `json:"revisionsEnabled,omitempty" doc:"Present only on existing_item entries of learning plans"`
	SkippedAt        *time.Time `json:"skippedAt,omitempty" format:"date-time" doc:"When the caller last skipped the entry for now; present iff they did, on generated and custom entries. Focus mode serves skipped entries after the others, oldest skip first"`
}

type DayPlanOutput struct{ Body DayPlanResponse }

// DayPlanQueryInput: both parameters required; a malformed uuid or date is a
// shape failure (422) decided here, never forwarded (ADR-0005).
type DayPlanQueryInput struct {
	PlanID uuid.UUID `query:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Date   string    `query:"date" required:"true" format:"date" doc:"The caller's local calendar date, YYYY-MM-DD. Must be within one day of the server's UTC date"`
}

// PlanMyDayRequest is planMyDay's body: writable fields only, both required;
// identity comes from the JWT, never the body (ADR-0005 §3). Unknown members
// are refused (huma's additionalProperties:false).
type PlanMyDayRequest struct {
	PlanID uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Date   string    `json:"date" required:"true" format:"date" doc:"The caller's local calendar date, YYYY-MM-DD. Must be within one day of the server's UTC date"`
}

type PlanMyDayInput struct {
	Body PlanMyDayRequest
}

// TickDayPlanEntryRequest is tickDayPlanEntry's body: writable fields only.
// itemId binds an unbound new_step entry to the item the user created from it;
// an existing_item entry takes none, or its own.
type TickDayPlanEntryRequest struct {
	ItemID *uuid.UUID `json:"itemId,omitempty" format:"uuid" doc:"The item created from a new_step entry (required to tick an unbound new_step); for an existing_item entry, omit it or send the entry's own item"`
}

// TickDayPlanEntryInput: the body is optional, so a bare PUT ticks an
// existing_item entry. A malformed id is a shape failure (422) decided here.
type TickDayPlanEntryInput struct {
	ID   uuid.UUID                `path:"id" format:"uuid" doc:"Entry id"`
	Body *TickDayPlanEntryRequest `required:"false"`
}

type DayPlanEntryOutput struct{ Body DayPlanEntryResponse }

type UntickDayPlanEntryInput struct {
	ID uuid.UUID `path:"id" format:"uuid" doc:"Entry id"`
}

// SetItemRevisionsRequest is setItemRevisions' body: writable fields only,
// both required; identity comes from the JWT, never the body (ADR-0005 §3).
type SetItemRevisionsRequest struct {
	PlanID  uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id; the item must belong to it"`
	Enabled bool      `json:"enabled" required:"true" doc:"false switches the item's revisions off, cancelling its open revision; true switches them back on, and the item's next day tick schedules the next revision"`
}

// SetItemRevisionsInput: a malformed item id or body is a shape failure (422)
// decided here, never forwarded (ADR-0005).
type SetItemRevisionsInput struct {
	ItemID uuid.UUID `path:"itemId" format:"uuid" doc:"Item id"`
	Body   SetItemRevisionsRequest
}

// SetDayPlanSettingsRequest is setDayPlanSettings' body: writable fields only,
// identity from the JWT, never the body (ADR-0005 §3). dailyMinutes is
// required AND nullable on purpose (contract-patterns §5, as parentId): null
// goes back to the default, and an omitted member is a 422 rather than a
// silent clear of a saved value (FS-02JBZ R104). The range and the step are
// shape, decided here (R105); insights-service guards the same values for any
// other caller.
type SetDayPlanSettingsRequest struct {
	PlanID       uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id"`
	DailyMinutes *int      `json:"dailyMinutes" required:"true" nullable:"true" minimum:"30" maximum:"720" multipleOf:"30" doc:"The caller's daily time on this plan in whole minutes, 30 to 720 in steps of 30; null goes back to the default, a typical day"`
}

type SetDayPlanSettingsInput struct {
	Body SetDayPlanSettingsRequest
}

type DayPlanSettingsOutput struct{ Body DayPlanSettingsResponse }

// SetDayPlanResetRequest is setDayPlanReset's body (FS-KK5FT R25, R27, R58):
// writable fields only, planId, enabled and hour required and keepTodos
// optional (absent saves keep off), identity from the JWT, never the body
// (ADR-0005 §3). The hour's range is shape, decided here; insights-service
// guards the same range for any other caller. Not to be confused with
// plan-service's vestigial per-plan daily reset flag, which is unrelated (R30).
type SetDayPlanResetRequest struct {
	PlanID    uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Enabled   bool      `json:"enabled" required:"true" doc:"true: the day plans start fresh each day at hour. false: a day with nothing stored carries the latest stored day forward, entries and ticks"`
	Hour      int       `json:"hour" required:"true" minimum:"0" maximum:"12" doc:"The local hour the new day starts at, 0 (12am) to 12 (12pm); kept while enabled is false"`
	KeepTodos bool      `json:"keepTodos,omitempty" doc:"Optional, false when absent. true, while enabled is true a new day starts with the latest stored day's to-dos, every one unticked, so their progress resets; false, it starts fresh. Kept, and ignored, while enabled is false, which already carries to-dos and ticks"`
}

type SetDayPlanResetInput struct {
	Body SetDayPlanResetRequest
}

// SkipDayPlanEntryInput: no body. A malformed id is a shape failure (422)
// decided here, never forwarded.
type SkipDayPlanEntryInput struct {
	ID uuid.UUID `path:"id" format:"uuid" doc:"Entry id"`
}

// RemoveDayPlanEntryInput: no body. A malformed id is a shape failure (422)
// decided here, never forwarded.
type RemoveDayPlanEntryInput struct {
	ID uuid.UUID `path:"id" format:"uuid" doc:"Entry id"`
}

// SetFocusStyleRequest is setFocusStyle's body (FS-BQ6GA R35): the style only,
// required, an enum decided here (ADR-0005); identity comes from the JWT,
// never the body (ADR-0005 §3, ADR-0020). It names no plan: the style is the
// caller's, for every plan.
type SetFocusStyleRequest struct {
	FocusStyle string `json:"focusStyle" required:"true" enum:"spotlight,up_next,path,deck" doc:"How Focus mode presents the day plan: spotlight, up_next, path or deck"`
}

type SetFocusStyleInput struct {
	Body SetFocusStyleRequest
}

// FocusStyleResponse is setFocusStyle's answer: the style as stored.
type FocusStyleResponse struct {
	FocusStyle string `json:"focusStyle" enum:"spotlight,up_next,path,deck" doc:"The caller's focus style as stored, the same on every plan"`
}

type FocusStyleOutput struct{ Body FocusStyleResponse }

// RegisterDayPlanOperations registers the day plan operations.
func RegisterDayPlanOperations(api huma.API, dayPlans DayPlanService, access PlanAccess, allowances Allowances,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	authorize := authorizer(access)

	huma.Register(api, huma.Operation{
		OperationID: "getDayPlan", Method: http.MethodGet,
		Path:        "/api/insights/day-plan",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Get the day plan for a plan",
		Description: "Returns the caller's day plan for the plan and date: up to six entries in up to three " +
			"labelled groups, or status not_planned with no groups when Plan my day has not drawn one for " +
			"the date. A read never generates anything. A date more than one day from the server's UTC date " +
			"is refused with BRIEF_DATE_OUT_OF_RANGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *DayPlanQueryInput) (*DayPlanOutput, error) {
		const op = "insights: get day plan"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		p, err := dayPlans.GetDayPlan(ctx, in.PlanID, userID, in.Date)
		return dayPlanOutput(op, p, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "planMyDay", Method: http.MethodPost,
		Path:        "/api/insights/day-plan",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Plan my day",
		Description: "Draws or redraws the caller's day plan for the plan and date and returns it. If nothing " +
			"changed since the stored plan was drawn, the stored plan is returned and nothing is spent. The " +
			"first successful draw of a date is free; each later one spends one of 3 redraws per plan and " +
			"date (refreshesRemaining), and with none left it is " +
			"refused with 429 BRIEF_REFRESH_LIMIT_REACHED and the stored plan is unchanged. A date more than " +
			"one day from the server's UTC date is refused with BRIEF_DATE_OUT_OF_RANGE. If generation fails " +
			"(the platform's daily token budget is spent, the model is unreachable or times out, or its " +
			"output is invalid), a rule-based plan is drawn instead and returned with 200 and source rules; " +
			"it is stored, spends nothing and leaves the free draw unused, and the next draw tries the model " +
			"again. 503 SERVICE_UNAVAILABLE means the insights service could not be reached; retrying is correct.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusTooManyRequests, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *PlanMyDayInput) (*DayPlanOutput, error) {
		const op = "insights: plan my day"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		hold, err := reserveAllowance(ctx, allowances, op, "planMyDay", "Plan my day", userID)
		if err != nil {
			return nil, err
		}
		p, err := dayPlans.PlanMyDay(ctx, in.Body.PlanID, userID, in.Body.Date)
		hold.settle(ctx, err == nil && drewWithAI(p, hold.r.At))
		return dayPlanOutput(op, p, err)
	})

	// The day tick is entry-scoped: insights-service answers 404 for an entry
	// that is not the caller's, and checks the item against plan-service as
	// the caller, so no plan id is needed here.
	huma.Register(api, huma.Operation{
		OperationID: "tickDayPlanEntry", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/entries/{id}/tick",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Tick a day plan entry done for today",
		Description: "Marks the entry's item done for the day plan's date and returns the entry, ticked. This is " +
			"not the item's done, which it never changes; ticking the item itself done is a separate item " +
			"update. An existing_item entry takes no itemId, or its own. An unbound new_step entry needs " +
			"itemId, the item created from it, which must be a task under the entry's parent item in the same " +
			"plan; the entry is then bound to that item (kind existing_item, text and reason kept). Ticking a " +
			"ticked entry returns it unchanged. An entry that cannot be ticked (an unbound new_step without a " +
			"valid itemId, an item now archived or deleted, or an itemId that contradicts the entry's own) is " +
			"refused with DAY_PLAN_ENTRY_NOT_TICKABLE; a day plan date more than one day from the server's UTC " +
			"date with BRIEF_DATE_OUT_OF_RANGE. An entry that is not the caller's is 404.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *TickDayPlanEntryInput) (*DayPlanEntryOutput, error) {
		const op = "insights: tick day plan entry"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		var itemID *uuid.UUID
		if in.Body != nil {
			itemID = in.Body.ItemID
		}
		e, err := dayPlans.TickDayPlanEntry(ctx, in.ID, userID, itemID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DayPlanEntryOutput{Body: e}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "untickDayPlanEntry", Method: http.MethodDelete,
		Path:        "/api/insights/day-plan/entries/{id}/tick",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Remove a day plan entry's tick",
		Description: "Removes the entry's day tick for the day plan's date. Unticking an unticked entry succeeds " +
			"and changes nothing. A day plan date more than one day from the server's UTC date is refused with " +
			"BRIEF_DATE_OUT_OF_RANGE. An entry that is not the caller's is 404.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *UntickDayPlanEntryInput) (*struct{}, error) {
		const op = "insights: untick day plan entry"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if err := dayPlans.UntickDayPlanEntry(ctx, in.ID, userID); err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &struct{}{}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "setItemRevisions", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/items/{itemId}/revisions",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Switch revisions for an item",
		Description: "Switches the revision ladder on or off for one item of the caller's plan; on by default, " +
			"and per user on a shared plan. Off cancels the item's open revision and schedules no more. On " +
			"schedules nothing by itself: the item's next day tick schedules the next revision, never past " +
			"revision 3. Only learning plans revise; on a project plan the switch is accepted and has no " +
			"effect. A plan the caller cannot access, or an item not in the plan, is 404.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *SetItemRevisionsInput) (*struct{}, error) {
		const op = "insights: set item revisions"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		if err := dayPlans.SetItemRevisions(ctx, in.Body.PlanID, userID, in.ItemID, in.Body.Enabled); err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &struct{}{}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "setDayPlanSettings", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/settings",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Save the day plan setting for a plan",
		Description: "Saves the caller's day plan setting for the plan and returns it: dailyMinutes, the time a day " +
			"the caller spends on this plan, or null to go back to the default, a typical day. Per user on a " +
			"shared plan. Any save marks the plan asked for the caller, a null included; a later save replaces " +
			"an earlier one. Saving never plans: no model call, no draw, the stored day plan and " +
			"refreshesRemaining unchanged; the setting applies the next time the caller plans their day. A " +
			"plan the caller cannot access is 404.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *SetDayPlanSettingsInput) (*DayPlanSettingsOutput, error) {
		const op = "insights: set day plan settings"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		s, err := dayPlans.SetDayPlanSettings(ctx, in.Body.PlanID, userID, in.Body.DailyMinutes)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DayPlanSettingsOutput{Body: s}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "setDayPlanReset", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/reset",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Save the daily reset for a plan",
		Description: "Saves the caller's daily reset for the plan and returns the caller's whole day plan setting. " +
			"Per user on a shared plan, and shared by the caller's generated and custom day plans. enabled true " +
			"starts both day plans fresh each day at hour, a whole local hour from 0 (12am) to 12 (12pm); enabled " +
			"false carries the latest stored day forward to a day with nothing stored. hour is kept while enabled " +
			"is false. keepTodos, optional and false when absent, keeps the to-dos while enabled is true: a new day " +
			"starts with the latest stored day's to-dos, every one unticked, instead of fresh; enabled false ignores " +
			"it and keeps it. A later save replaces an earlier one, keepTodos included. Saving never plans and " +
			"never carries: no model call, no draw, no copy, the stored day plans, refreshesRemaining and asked " +
			"unchanged; the setting applies from the next read. A plan the caller cannot access is 404.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *SetDayPlanResetInput) (*DayPlanSettingsOutput, error) {
		const op = "insights: set day plan reset"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		s, err := dayPlans.SetDayPlanReset(ctx, in.Body.PlanID, userID, in.Body.Enabled, in.Body.Hour, in.Body.KeepTodos)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DayPlanSettingsOutput{Body: s}, nil
	})

	// Skip for now is entry-scoped, like the day tick: insights-service finds
	// the entry through the caller's current draws, answers 404 for one that is
	// not there, and checks the plan against plan-service as the caller, so no
	// plan id is needed here (FS-BQ6GA R16, R18, R34).
	huma.Register(api, huma.Operation{
		OperationID: "skipDayPlanEntry", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/entries/{id}/skip",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Skip a day plan entry for now",
		Description: "Stamps an entry of the caller's current day plan, generated or custom, skipped now and " +
			"returns it with skippedAt set. Focus mode serves unticked entries not skipped first, by position, " +
			"then skipped ones by skippedAt, oldest first, so a skip sends the entry to the end of the queue. " +
			"Skipping a skipped entry stamps it again, sending it to the end again; skipping a ticked entry only " +
			"stamps it. It writes nothing else: no tick, no counter, no model call. An order of the custom day " +
			"plan clears the skips of the entries it orders. An entry that is not in a current day plan of the " +
			"caller, or whose plan the caller cannot access, is 404. A day plan date more than one day from the " +
			"server's UTC date is refused with BRIEF_DATE_OUT_OF_RANGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *SkipDayPlanEntryInput) (*DayPlanEntryOutput, error) {
		const op = "insights: skip day plan entry"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		e, err := dayPlans.SkipDayPlanEntry(ctx, in.ID, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DayPlanEntryOutput{Body: e}, nil
	})

	// Remove is entry-scoped, like Skip for now: insights-service finds the
	// entry through the caller's current draws, answers 404 for one that is not
	// in the generated plan, and checks the plan against plan-service as the
	// caller, so no plan id is needed here (FS-9UZD3 R13, R14).
	huma.Register(api, huma.Operation{
		OperationID: "removeDayPlanEntry", Method: http.MethodDelete,
		Path:        "/api/insights/day-plan/entries/{id}",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Remove an entry from the day plan",
		Description: "Takes the entry off the caller's current day plan, the one Plan my day drew, and moves the " +
			"entries after it up. A group left with no entries is no longer returned, and the plan stays " +
			"planned, even when emptied. The day tick on the entry's item is left as it is. It writes nothing " +
			"else: no counter, no model call. A custom day plan's entry is removed with " +
			"removeCustomDayPlanEntry instead. An entry that is not in the caller's current day plan (unknown, " +
			"already removed, another user's, a custom day plan's, or replaced by a redraw), or whose plan the " +
			"caller cannot access, is 404. A day plan date more than one day from the server's UTC date is " +
			"refused with BRIEF_DATE_OUT_OF_RANGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *RemoveDayPlanEntryInput) (*struct{}, error) {
		const op = "insights: remove day plan entry"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if err := dayPlans.RemoveDayPlanEntry(ctx, in.ID, userID); err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &struct{}{}, nil
	})

	// The focus style is the caller's, for every plan (ADR-0020): no plan, so
	// no authorize (FS-BQ6GA R24, R35).
	huma.Register(api, huma.Operation{
		OperationID: "setFocusStyle", Method: http.MethodPut,
		Path:        "/api/insights/day-plan/focus-style",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Save the caller's focus style",
		Description: "Saves how Focus mode presents the caller's day plans, one of spotlight, up_next, path and " +
			"deck, and returns it as stored. One style per user, the same on every plan, returned as focusStyle " +
			"on every DayPlanSettings; path until the caller saves one. A later save replaces an earlier one. " +
			"Saving writes nothing else: no plan, no draw, no model call. A value outside the four is a " +
			"validation failure.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *SetFocusStyleInput) (*FocusStyleOutput, error) {
		const op = "insights: set focus style"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		style, err := dayPlans.SetFocusStyle(ctx, userID, in.Body.FocusStyle)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &FocusStyleOutput{Body: FocusStyleResponse{FocusStyle: style}}, nil
	})
}

// drewWithAI is whether planMyDay drew with the model for this request: source
// ai, drawn at or after the reservation, holding at least one unticked entry.
// An earlier generatedAt is the stored plan served unchanged, and rules is the
// basic plan. An ai plan with no unticked entry means nothing usable was drawn:
// usually insights saved "nothing to plan" (empty, or only the pinned ticked
// entries) without a model call. Its validate can also drop every model entry;
// giving back is harmless then, since insights counted its own draw. None of
// them spent one here (FS-Y3QMN R18, D17).
func drewWithAI(p DayPlanResponse, reservedAt time.Time) bool {
	return p.Source == "ai" && p.GeneratedAt != nil && !p.GeneratedAt.Before(reservedAt) && hasUntickedEntry(p)
}

func hasUntickedEntry(p DayPlanResponse) bool {
	for _, g := range p.Groups {
		for _, e := range g.Entries {
			if !e.Ticked {
				return true
			}
		}
	}
	return false
}

// dayPlanOutput publishes a day plan from insights-service, or its failure as
// problem+json. Groups are never null on the wire.
func dayPlanOutput(op string, p DayPlanResponse, err error) (*DayPlanOutput, error) {
	if err != nil {
		return nil, apierr.ProblemFor(op, err)
	}
	if p.Groups == nil {
		p.Groups = []DayPlanGroupResponse{}
	}
	return &DayPlanOutput{Body: p}, nil
}
