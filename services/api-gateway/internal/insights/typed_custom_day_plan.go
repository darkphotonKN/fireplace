package insights

import (
	"context"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// Custom day plan operations (FS-QVWTD §API surface), served by
// insights-service over gRPC: the day plan a user builds by hand from the
// plan's pickable items, beside the generated one. Nothing here generates
// (ADR-0019). Paths and types say custom and candidate, never "milestone",
// "fire" or "my day" (R21).

// CustomDayPlanService is the gateway's seam to the custom day plan, satisfied
// by the insights-service gRPC client (internal/gateway/insights). Its own
// seam, not DayPlanService's, so each set of operations depends only on what
// it consumes.
type CustomDayPlanService interface {
	GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (CustomDayPlanResponse, error)
	AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (CustomDayPlanResponse, error)
	RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error
	ListDayPlanCandidates(ctx context.Context, planID, userID uuid.UUID, q *string) ([]DayPlanCandidateResponse, error)
	OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (OrderCustomDayPlanResponse, error)
}

// CustomDayPlanResponse is FS-QVWTD's CustomDayPlan: one card, a flat entry
// list reusing DayPlanEntry (S1).
type CustomDayPlanResponse struct {
	PlanID uuid.UUID `json:"planId" format:"uuid" doc:"Plan id"`
	Date   string    `json:"date" format:"date" doc:"The custom day plan's date as sent, YYYY-MM-DD"`
	Status string    `json:"status" enum:"planned,not_planned" doc:"planned from the first add for this date on, even when every entry was removed since; not_planned until then"`
	// No omitempty on purpose: entries are always present, empty when
	// not_planned, so the client never null-checks them.
	Entries []DayPlanEntryResponse `json:"entries" maxItems:"20" nullable:"false" doc:"Zero to twenty existing_item entries in position order: the order they were added, or FireIntelligence's order once ordered; never null, empty when not_planned. reason is empty on an entry no order has reached and its why on one it has; minutes is absent on these entries"`
	// No omitempty on purpose: always present, 5 on a key never ordered
	// (FS-BQ6GA R14, R36).
	OrdersRemaining int `json:"ordersRemaining" minimum:"0" maximum:"5" doc:"Order my day presses left for this plan and date, 0 to 5; 5 until the first order, the not_planned state included"`
}

type CustomDayPlanOutput struct{ Body CustomDayPlanResponse }

// OrderCustomDayPlanResponse is orderCustomDayPlan's answer (FS-BQ6GA R10,
// R33): what the order did, and the plan as the key then serves it.
type OrderCustomDayPlanResponse struct {
	Outcome string                `json:"outcome" enum:"ordered,kept" doc:"ordered: FireIntelligence's order was stored, each ordered entry's why in its reason and its skip cleared. kept: the plan's order was left as it was, with nothing to order (fewer than 2 unticked entries) or the generation failed, and no order was spent"`
	Plan    CustomDayPlanResponse `json:"plan" doc:"The custom day plan as the key now serves it"`
}

type OrderCustomDayPlanOutput struct{ Body OrderCustomDayPlanResponse }

// OrderCustomDayPlanRequest is orderCustomDayPlan's body: writable fields
// only, both required; identity comes from the JWT, never the body (ADR-0005
// §3). Unknown members are refused (huma's additionalProperties:false).
type OrderCustomDayPlanRequest struct {
	PlanID uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Date   string    `json:"date" required:"true" format:"date" doc:"The caller's local calendar date, YYYY-MM-DD. Must be within one day of the server's UTC date"`
}

type OrderCustomDayPlanInput struct {
	Body OrderCustomDayPlanRequest
}

// AddCustomDayPlanEntryRequest is addCustomDayPlanEntry's body: writable
// fields only, all required; identity comes from the JWT, never the body
// (ADR-0005 §3). Unknown members are refused (huma's
// additionalProperties:false). Whether the item is pickable is domain, decided
// by insights-service.
type AddCustomDayPlanEntryRequest struct {
	PlanID uuid.UUID `json:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Date   string    `json:"date" required:"true" format:"date" doc:"The caller's local calendar date, YYYY-MM-DD. Must be within one day of the server's UTC date"`
	ItemID uuid.UUID `json:"itemId" required:"true" format:"uuid" doc:"The plan's item to add; it must be pickable"`
}

type AddCustomDayPlanEntryInput struct {
	Body AddCustomDayPlanEntryRequest
}

// RemoveCustomDayPlanEntryInput: a malformed id is a shape failure (422)
// decided here, never forwarded.
type RemoveCustomDayPlanEntryInput struct {
	ID uuid.UUID `path:"id" format:"uuid" doc:"Entry id"`
}

// DayPlanCandidateResponse is FS-QVWTD's DayPlanCandidate: one pickable item
// (R16), with its parent when it is a child.
type DayPlanCandidateResponse struct {
	ItemID       uuid.UUID  `json:"itemId" format:"uuid" doc:"A pickable item: a non-archived, long-term task of the plan, done or not"`
	Text         string     `json:"text" doc:"The item's description"`
	ParentItemID *uuid.UUID `json:"parentItemId,omitempty" format:"uuid" doc:"The item's parent; present iff the item is a child"`
	ParentText   *string    `json:"parentText,omitempty" doc:"The parent's description; present iff parentItemId is"`
}

// DayPlanCandidatesResponse is FS-QVWTD's DayPlanCandidates.
type DayPlanCandidatesResponse struct {
	// No omitempty on purpose: always present, empty when nothing is pickable.
	Candidates []DayPlanCandidateResponse `json:"candidates" nullable:"false" doc:"Every pickable item of the plan in tree order, filtered by q when sent; never null"`
}

type DayPlanCandidatesOutput struct{ Body DayPlanCandidatesResponse }

// DayPlanCandidatesQueryInput: q's length is shape, decided here (S12); the
// filter itself, trimming included, is insights-service's. The operation takes
// no date: pickability doesn't depend on one (S2).
type DayPlanCandidatesQueryInput struct {
	PlanID uuid.UUID `query:"planId" required:"true" format:"uuid" doc:"Plan id"`
	Q      string    `query:"q" maxLength:"200" doc:"Optional filter: a case-insensitive substring of the item's or its parent's text, trimmed; blank or absent filters nothing"`
}

// RegisterCustomDayPlanOperations registers the custom day plan operations.
// Plan-addressed ones run the same authorizer as getDayPlan (R18).
func RegisterCustomDayPlanOperations(api huma.API, customs CustomDayPlanService, access PlanAccess, allowances Allowances,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	authorize := authorizer(access)

	huma.Register(api, huma.Operation{
		OperationID: "getCustomDayPlan", Method: http.MethodGet,
		Path:        "/api/insights/day-plan/custom",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Get the custom day plan for a plan",
		Description: "Returns the day plan the caller built by hand for the plan and date: up to twenty entries " +
			"in position order, the order they were added or FireIntelligence's once ordered, or status not_planned with no entries when nothing was added for " +
			"the date. A read never generates anything. A date more than one day from the server's UTC date " +
			"is refused with BRIEF_DATE_OUT_OF_RANGE. A plan the caller cannot access is 404.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *DayPlanQueryInput) (*CustomDayPlanOutput, error) {
		const op = "insights: get custom day plan"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		p, err := customs.GetCustomDayPlan(ctx, in.PlanID, userID, in.Date)
		return customDayPlanOutput(op, p, err)
	})

	huma.Register(api, huma.Operation{
		OperationID: "addCustomDayPlanEntry", Method: http.MethodPost,
		Path:        "/api/insights/day-plan/custom/entries",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Add an item to the custom day plan",
		Description: "Adds a pickable item of the plan (a non-archived, long-term task, top-level or child, " +
			"done or not) to the end of the caller's custom day plan for the date, creating the plan on the first " +
			"add, and returns the plan. An item already in the plan returns the plan unchanged, even when it " +
			"is full. An item that is not pickable (archived, a note, deleted, or another plan's) is " +
			"refused with DAY_PLAN_ITEM_NOT_PICKABLE; a plan already holding twenty entries with " +
			"CUSTOM_DAY_PLAN_FULL; a date more than one day from the server's UTC date with " +
			"BRIEF_DATE_OUT_OF_RANGE. A plan the caller cannot access is 404. Adding never generates " +
			"anything and never touches the generated day plan.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *AddCustomDayPlanEntryInput) (*CustomDayPlanOutput, error) {
		const op = "insights: add custom day plan entry"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		p, err := customs.AddCustomDayPlanEntry(ctx, in.Body.PlanID, userID, in.Body.Date, in.Body.ItemID)
		return customDayPlanOutput(op, p, err)
	})

	// Order my day is a user action, so it may call the model (ADR-0019); the
	// plan is authorized first, so a stranger never reaches it (FS-BQ6GA R33).
	huma.Register(api, huma.Operation{
		OperationID: "orderCustomDayPlan", Method: http.MethodPost,
		Path:        "/api/insights/day-plan/custom/order",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Order my day",
		Description: "Asks FireIntelligence to put the caller's unticked custom day plan entries for the plan and " +
			"date in the order a person would do them, prerequisites first, and returns the outcome with the plan. " +
			"ordered: one model call ran and its order was stored; the ticked entries stay first, the ordered ones " +
			"follow, each with a one-line why in reason and its skip cleared, and any entry added meanwhile goes " +
			"last. kept: the order was left as it was. With fewer than 2 unticked entries no call is made and no " +
			"order is spent. A failed generation (the platform's daily token budget spent, the model unreachable " +
			"or its output invalid) is not an error: nothing is written, the order is given back and outcome is " +
			"kept. Each plan and date allows 5 orders (ordersRemaining); the 6th is refused with 429 " +
			"DAY_PLAN_ORDER_LIMIT and the plan is unchanged. Ordering never touches the generated day plan. A date " +
			"more than one day from the server's UTC date is refused with BRIEF_DATE_OUT_OF_RANGE. A plan the " +
			"caller cannot access is 404. 503 SERVICE_UNAVAILABLE means the insights service could not be " +
			"reached; retrying is correct.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusTooManyRequests, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *OrderCustomDayPlanInput) (*OrderCustomDayPlanOutput, error) {
		const op = "insights: order custom day plan"
		userID, err := authorize(ctx, op, in.Body.PlanID)
		if err != nil {
			return nil, err
		}
		hold, err := reserveAllowance(ctx, allowances, op, "orderCustomDayPlan", "Order my day", userID)
		if err != nil {
			return nil, err
		}
		o, err := customs.OrderCustomDayPlan(ctx, in.Body.PlanID, userID, in.Body.Date)
		// Only an order that ran keeps the allowance; kept spent no model call.
		hold.settle(ctx, err == nil && o.Outcome == "ordered")
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		if o.Plan.Entries == nil {
			o.Plan.Entries = []DayPlanEntryResponse{}
		}
		return &OrderCustomDayPlanOutput{Body: o}, nil
	})

	// Remove is entry-scoped, like the day tick: insights-service answers 404
	// for an entry that is not in a custom day plan of the caller, so no plan
	// id is needed here.
	huma.Register(api, huma.Operation{
		OperationID: "removeCustomDayPlanEntry", Method: http.MethodDelete,
		Path:        "/api/insights/day-plan/custom/entries/{id}",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Remove an entry from the custom day plan",
		Description: "Deletes the entry from the caller's custom day plan; the entries after it move up. The " +
			"plan stays planned, even when emptied. The day tick on the entry's item is left as it is. An " +
			"entry that is not in a custom day plan of the caller (unknown, already removed, another user's, " +
			"or a generated day plan's) is 404. A day plan date more than one day from the server's UTC date " +
			"is refused with BRIEF_DATE_OUT_OF_RANGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *RemoveCustomDayPlanEntryInput) (*struct{}, error) {
		const op = "insights: remove custom day plan entry"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if err := customs.RemoveCustomDayPlanEntry(ctx, in.ID, userID); err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &struct{}{}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "listDayPlanCandidates", Method: http.MethodGet,
		Path:        "/api/insights/day-plan/candidates",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "List the items that can be added to a custom day plan",
		Description: "Returns every pickable item of the plan (a non-archived, long-term task, top-level " +
			"or child, done or not) in tree order, each child with its parent's id and text. q, when sent, keeps the items " +
			"whose own or parent's text contains it, case-insensitively; blank filters nothing, and over 200 " +
			"characters is a validation failure. Reads only; takes no date. A plan the caller cannot access " +
			"is 404.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusForbidden, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *DayPlanCandidatesQueryInput) (*DayPlanCandidatesOutput, error) {
		const op = "insights: list day plan candidates"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		var q *string
		if in.Q != "" {
			q = &in.Q
		}
		cs, err := customs.ListDayPlanCandidates(ctx, in.PlanID, userID, q)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		if cs == nil {
			cs = []DayPlanCandidateResponse{}
		}
		return &DayPlanCandidatesOutput{Body: DayPlanCandidatesResponse{Candidates: cs}}, nil
	})
}

// customDayPlanOutput publishes a custom day plan from insights-service, or
// its failure as problem+json. Entries are never null on the wire.
func customDayPlanOutput(op string, p CustomDayPlanResponse, err error) (*CustomDayPlanOutput, error) {
	if err != nil {
		return nil, apierr.ProblemFor(op, err)
	}
	if p.Entries == nil {
		p.Entries = []DayPlanEntryResponse{}
	}
	return &CustomDayPlanOutput{Body: p}, nil
}
