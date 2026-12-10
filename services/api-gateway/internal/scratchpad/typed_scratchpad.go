package scratchpad

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// PlanAccess answers "may this caller act on this plan?" for an
// owner-or-member operation, which both scratchpad operations are (R21).
//
// It is the gateway's one plan-access seam (plangw.Access, ADR-0015), declared
// here at the consumer as the notes operations do. It answers an error
// wrapping ErrNotFound when the caller has no relation to the plan, so a
// stranger gets the same 404 as for the plan itself.
type PlanAccess interface {
	RequireMember(ctx context.Context, planID, userID uuid.UUID) error
}

// ScratchpadService is the seam the operations depend on. *Service satisfies
// it. Nil is legal at registration: spec generation never invokes a handler.
type ScratchpadService interface {
	Get(ctx context.Context, planID uuid.UUID) (Scratchpad, error)
	Save(ctx context.Context, planID uuid.UUID, text string, from int64) (Scratchpad, error)
}

// ScratchpadResp is the scratchpad both operations answer (FS-7VZMC §API
// surface). Every field is always present; updatedAt is null when no row.
type ScratchpadResp struct {
	Text      string     `json:"text" doc:"The text as stored, untrimmed; empty when the plan has no scratchpad yet"`
	Version   int64      `json:"version" minimum:"0" doc:"The version to send with the next save; 0 when the plan has no scratchpad yet, +1 per write"`
	UpdatedAt *time.Time `json:"updatedAt" nullable:"true" doc:"When the text last changed; null when the plan has no scratchpad yet"`
}

// ScratchpadReq is putPlanScratchpad's body: the writable fields only. No plan
// id (the path's) and no identity (the token's). The 10,000 code point bound
// on text is the gateway's domain rule, not a schema maxLength (R24,
// ADR-0005).
type ScratchpadReq struct {
	Text    string `json:"text" doc:"The whole text, 0 to 10,000 characters (Unicode code points), stored as sent. Empty clears the scratchpad"`
	Version int64  `json:"version" minimum:"0" doc:"The version the edit started from: the version last read or saved, 0 when there was none"`
}

type ScratchpadOutput struct{ Body ScratchpadResp }

type GetScratchpadInput struct {
	PlanID uuid.UUID `path:"id" doc:"Plan id"`
}

type PutScratchpadInput struct {
	PlanID uuid.UUID `path:"id" doc:"Plan id"`
	Body   ScratchpadReq
}

// RegisterScratchpadOperations registers getPlanScratchpad and
// putPlanScratchpad. Both ask the plan-access seam before touching the table
// (R21).
func RegisterScratchpadOperations(api huma.API, svc ScratchpadService, access PlanAccess,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	mw := huma.Middlewares{protect}

	// authorize resolves the caller, then asks whether they may act on the
	// plan. A nil checker fails CLOSED, as on the notes operations.
	authorize := func(ctx context.Context, op string, planID uuid.UUID) error {
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if access == nil {
			return apierr.ProblemFor(op,
				fmt.Errorf("%w: plan access checker not configured", commonconstants.ErrForbidden))
		}
		if err := access.RequireMember(ctx, planID, userID); err != nil {
			return apierr.ProblemFor(op, err)
		}
		return nil
	}

	huma.Register(api, huma.Operation{
		OperationID: "getPlanScratchpad", Method: http.MethodGet,
		Path:        "/api/plans/{id}/scratchpad",
		Middlewares: mw, Security: secured,
		Summary: "Get a plan's scratchpad",
		Description: "Returns the plan's shared scratchpad, the same for its owner and every member. With " +
			"none saved yet it returns empty text, version 0 and a null updatedAt, and writes nothing. A " +
			"caller with no relation to the plan, or no such plan, gets 404.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *GetScratchpadInput) (*ScratchpadOutput, error) {
		const op = "scratchpad: get"
		if err := authorize(ctx, op, in.PlanID); err != nil {
			return nil, err
		}
		pad, err := svc.Get(ctx, in.PlanID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &ScratchpadOutput{Body: toResp(pad)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "putPlanScratchpad", Method: http.MethodPut,
		Path:        "/api/plans/{id}/scratchpad",
		Middlewares: mw, Security: secured,
		Summary: "Save a plan's scratchpad",
		Description: "Saves the whole text over the version the edit started from and returns the new state. " +
			"When version equals the stored one (0 when none is saved) the text is written and the version " +
			"goes up by one; the same text at the current version changes nothing. Any other version is " +
			"stale: 409 VERSION_CONFLICT and nothing is written, so read again and retry. Text over 10,000 " +
			"characters (Unicode code points), or holding a NUL, is refused with 400 VALIDATION_FAILED.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *PutScratchpadInput) (*ScratchpadOutput, error) {
		const op = "scratchpad: put"
		if err := authorize(ctx, op, in.PlanID); err != nil {
			return nil, err
		}
		pad, err := svc.Save(ctx, in.PlanID, in.Body.Text, in.Body.Version)
		switch {
		case errors.Is(err, ErrVersionConflict):
			return nil, apierr.Conflict(op, errcode.VersionConflict, ErrVersionConflict.Error())
		case errors.Is(err, ErrInvalidText):
			return nil, apierr.Refusal(op, errcode.ValidationFailed, err.Error())
		case err != nil:
			return nil, apierr.ProblemFor(op, err)
		}
		return &ScratchpadOutput{Body: toResp(pad)}, nil
	})
}

func toResp(p Scratchpad) ScratchpadResp {
	return ScratchpadResp{Text: p.Text, Version: p.Version, UpdatedAt: p.UpdatedAt}
}
