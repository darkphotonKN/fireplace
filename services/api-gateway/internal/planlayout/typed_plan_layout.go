package planlayout

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// PlanLayoutService is the seam the operations depend on. Nil is legal at
// registration: spec generation never invokes a handler.
type PlanLayoutService interface {
	Get(ctx context.Context, userID uuid.UUID) (Layout, error)
	Set(ctx context.Context, userID uuid.UUID, l Layout) (Layout, error)
}

// PlanLayout is the layout both operations answer (FS-QMRB1 §API surface):
// side is always present, as the service normalised it (R3, R8). The request
// is its own type, SetPlanLayoutRequest, because there side is optional. Ids
// are plain strings and the row rule is the service's, never the schema's
// (R9). No user id travels in either (ADR-0005 §3).
type PlanLayout struct {
	Rows   []PlanLayoutRow `json:"rows" maxItems:"16" nullable:"false" doc:"The rows below the title card, top to bottom"`
	Hidden []string        `json:"hidden" maxItems:"16" maxLength:"64" nullable:"false" doc:"Hidden ids, in no order; empty when nothing is hidden. Only videos and widgets can be hidden"`
}

// PlanLayoutRow is one answered row: a section with up to two widgets beside
// it, or one or two widgets on their own.
type PlanLayoutRow struct {
	Section string   `json:"section,omitempty" maxLength:"64" doc:"The row's section id (day_plan, items, schedule or videos); absent on a widget row"`
	Widgets []string `json:"widgets" maxItems:"16" maxLength:"64" nullable:"false" doc:"Widget ids in order: top to bottom beside a section, left to right in a widget row; empty for a section alone"`
	Side    string   `json:"side" enum:"left,right" doc:"The side of the section the widget column sits on. Always right on a row that isn't a section with widgets"`
}

// SetPlanLayoutRequest is setPlanLayout's body, a whole layout: shape and
// abuse caps only (R9).
type SetPlanLayoutRequest struct {
	Rows   []PlanLayoutRowRequest `json:"rows" maxItems:"16" nullable:"false" doc:"The rows below the title card, top to bottom"`
	Hidden []string               `json:"hidden" maxItems:"16" maxLength:"64" nullable:"false" doc:"Hidden ids, in no order; empty when nothing is hidden. Only videos and widgets can be hidden"`
}

// PlanLayoutRowRequest is one row as sent; side may be left out.
type PlanLayoutRowRequest struct {
	Section string   `json:"section,omitempty" maxLength:"64" doc:"The row's section id (day_plan, items, schedule or videos); omitted on a widget row"`
	Widgets []string `json:"widgets" maxItems:"16" maxLength:"64" nullable:"false" doc:"Widget ids in order: top to bottom beside a section, left to right in a widget row; empty for a section alone"`
	Side    string   `json:"side,omitempty" enum:"left,right" doc:"The side of the section the widget column sits on. Right when omitted; stored as right on a row that isn't a section with widgets, whatever is sent"`
}

type PlanLayoutOutput struct{ Body PlanLayout }

type SetPlanLayoutInput struct{ Body SetPlanLayoutRequest }

// RegisterPlanLayoutOperations registers getPlanLayout and setPlanLayout.
// The layout is the caller's account preference, so there is no plan in the
// path and no plan-access check (R7, ADR-0020 rule 3).
func RegisterPlanLayoutOperations(api huma.API, svc PlanLayoutService,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	huma.Register(api, huma.Operation{
		OperationID: "getPlanLayout", Method: http.MethodGet,
		Path:        "/api/preferences/plan-layout",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Get the plan page layout",
		Description: "Returns the caller's plan page layout, the same on every plan: the rows below the title " +
			"card and the hidden ids. With none stored it returns the default (day_plan, items, schedule and " +
			"videos each alone, every widget hidden). A read never writes.",
		Errors: []int{http.StatusUnauthorized, http.StatusInternalServerError},
	}, func(ctx context.Context, _ *struct{}) (*PlanLayoutOutput, error) {
		const op = "planlayout: get plan layout"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		l, err := svc.Get(ctx, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &PlanLayoutOutput{Body: toWire(l)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "setPlanLayout", Method: http.MethodPut,
		Path:        "/api/preferences/plan-layout",
		Middlewares: huma.Middlewares{protect}, Security: secured,
		Summary: "Replace the plan page layout",
		Description: "Replaces the caller's plan page layout with a whole layout and returns it as stored: side " +
			"is kept on a section with widgets (right when omitted) and is right on every other row. The last write wins. A layout that breaks the row rule is refused " +
			"with 400 VALIDATION_FAILED and nothing is written: every row is a section alone, a section with " +
			"one or two widgets beside it, or one or two widgets; each id appears once across rows and hidden; " +
			"day_plan, items and schedule each appear in a row and are never hidden; and every id is a known " +
			"section (day_plan, items, schedule, videos) or widget (pomodoro, scratchpad, today_tally, " +
			"break_reminder). Videos or a widget left out entirely is allowed. Reset to default is a PUT of the " +
			"default layout.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusUnprocessableEntity,
			http.StatusInternalServerError,
		},
	}, func(ctx context.Context, in *SetPlanLayoutInput) (*PlanLayoutOutput, error) {
		const op = "planlayout: set plan layout"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		l, err := svc.Set(ctx, userID, fromWire(in.Body))
		if err != nil {
			return nil, problemFor(op, err)
		}
		return &PlanLayoutOutput{Body: toWire(l)}, nil
	})
}

// problemFor passes the service's own refusal through and maps anything else.
func problemFor(op string, err error) error {
	var p *apierr.Problem
	if errors.As(err, &p) {
		return p
	}
	return apierr.ProblemFor(op, err)
}

func toWire(l Layout) PlanLayout {
	rows := make([]PlanLayoutRow, len(l.Rows))
	for i, r := range l.Rows {
		rows[i] = PlanLayoutRow{Section: r.Section, Widgets: nonNil(r.Widgets), Side: r.Side}
	}
	return PlanLayout{Rows: rows, Hidden: nonNil(l.Hidden)}
}

func fromWire(p SetPlanLayoutRequest) Layout {
	rows := make([]Row, len(p.Rows))
	for i, r := range p.Rows {
		rows[i] = Row{Section: r.Section, Widgets: r.Widgets, Side: r.Side}
	}
	return Layout{Rows: rows, Hidden: p.Hidden}
}

func nonNil(ids []string) []string {
	if ids == nil {
		return []string{}
	}
	return ids
}
