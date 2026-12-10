package drawingboard

import (
	"context"
	"errors"
	"net/http"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
)

// copyMaxBodyBytes is huma's default body limit, kept for the copy bodies
// (a name, a version and a thumbnail of at most 100 KiB), but set through
// LimitBody so a larger body is refused as DRAWING_TOO_LARGE (R63).
const copyMaxBodyBytes = 1 << 20

// BoardCopyService is the seam the copy operations depend on. *Copier
// satisfies it. Nil is legal at registration: spec generation never invokes
// a handler.
type BoardCopyService interface {
	CreateCopy(ctx context.Context, userID uuid.UUID, in NewCopy) (Copy, error)
	UpdateCopy(ctx context.Context, userID uuid.UUID, in CopyUpdate) (Copy, error)
}

// CreateBoardCopyReq is createBoardCopy's body. The document is the stored
// board's, never sent. The title's 1–200 characters after trimming and the
// thumbnail's type and size are plan-service's rules (G8, R42), so the schema
// bounds neither.
type CreateBoardCopyReq struct {
	PlanID       uuid.UUID `json:"planId" format:"uuid" doc:"The plan to copy the board into: one the caller owns or belongs to"`
	Title        string    `json:"title" doc:"The copy's name, 1 to 200 characters after trimming, else 400 VALIDATION_FAILED"`
	BoardVersion int64     `json:"boardVersion" minimum:"1" doc:"The board version being copied: the version last saved"`
	Thumbnail    []byte    `json:"thumbnail" doc:"The board's preview, base64: a WebP or PNG image of at most 100 KiB decoded, else 400 VALIDATION_FAILED"`
}

// TransformSchema publishes thumbnail as format byte.
func (CreateBoardCopyReq) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["thumbnail"].Format = "byte"
	return s
}

// UpdateBoardCopyReq is updateBoardCopy's body. The copy is the link's, and
// its title is never changed (G3).
type UpdateBoardCopyReq struct {
	BoardVersion int64  `json:"boardVersion" minimum:"1" doc:"The board version being copied: the version last saved"`
	Thumbnail    []byte `json:"thumbnail" doc:"The board's preview, base64: a WebP or PNG image of at most 100 KiB decoded, else 400 VALIDATION_FAILED"`
}

// TransformSchema publishes thumbnail as format byte.
func (UpdateBoardCopyReq) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["thumbnail"].Format = "byte"
	return s
}

// BoardCopyResp is the copy and the board's new link to it.
type BoardCopyResp struct {
	Item plangw.ChecklistResp `json:"item" doc:"The copy, an item of type drawing"`
	Link DrawingBoardLink     `json:"link" doc:"The board's new link, to this copy"`
}

type CreateBoardCopyInput struct{ Body CreateBoardCopyReq }

type UpdateBoardCopyInput struct{ Body UpdateBoardCopyReq }

type CreateBoardCopyOutput struct {
	Status int
	Body   BoardCopyResp
}

type BoardCopyOutput struct{ Body BoardCopyResp }

// RegisterBoardCopyOperations registers createBoardCopy and updateBoardCopy.
// The board is the caller's own; the plan is asked about by the copier,
// through the plan-access seam (R34).
func RegisterBoardCopyOperations(api huma.API, svc BoardCopyService,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	mw := huma.Middlewares{protect}

	huma.Register(api, apierr.LimitBody(huma.Operation{
		OperationID: "createBoardCopy", Method: http.MethodPost,
		Path:        "/api/board/copies",
		Middlewares: mw, Security: secured,
		DefaultStatus: http.StatusCreated,
		Summary:       "Save the Drawing board into a plan",
		Description: "Creates a drawing in the plan from the board as stored at boardVersion, titled with the " +
			"name and carrying the thumbnail, placed last in the plan, then links the board to it and returns " +
			"the copy and the link. A new copy always moves the link; an earlier copy is left as it is. Open " +
			"for a plan the caller owns or belongs to, else 404. A boardVersion that isn't the stored one, or " +
			"no board, is 409 VERSION_CONFLICT and nothing is created. When the copy is created but the link " +
			"can't be written, the answer is 503 DRAWING_COPY_UNLINKED, with copy naming the copy that stands; " +
			"the board keeps its previous link. 503 SERVICE_UNAVAILABLE means nothing was written. A body over " +
			"1 MiB is refused with 413 DRAWING_TOO_LARGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, copyMaxBodyBytes, errcode.DrawingTooLarge), func(ctx context.Context, in *CreateBoardCopyInput) (*CreateBoardCopyOutput, error) {
		const op = "drawingboard: create copy"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		c, err := svc.CreateCopy(ctx, userID, NewCopy{
			PlanID: in.Body.PlanID, Title: in.Body.Title,
			BoardVersion: in.Body.BoardVersion, Thumbnail: in.Body.Thumbnail,
		})
		if err != nil {
			return nil, copyProblem(op, err)
		}
		return &CreateBoardCopyOutput{Status: http.StatusCreated, Body: toCopyResp(c)}, nil
	})

	huma.Register(api, apierr.LimitBody(huma.Operation{
		OperationID: "updateBoardCopy", Method: http.MethodPut,
		Path:        "/api/board/copy",
		Middlewares: mw, Security: secured,
		Summary: "Update the Drawing board's linked copy",
		Description: "Replaces the linked copy's document and thumbnail with the board as stored at boardVersion, " +
			"from the copy version the link records, and advances the link. The copy keeps its title. Refused " +
			"with nothing written: 409 DRAWING_COPY_CHANGED when the copy was edited in its plan since; 409 " +
			"DRAWING_COPY_GONE when there is no link, or the copy is deleted, archived or its plan gone, or the " +
			"caller no longer owns or belongs to that plan; 409 VERSION_CONFLICT when boardVersion isn't the " +
			"stored one. Save a new copy instead of the first two. When the copy is written but the link can't " +
			"be advanced, including when a newer copy moved it meanwhile, the answer is 503 " +
			"DRAWING_COPY_UNLINKED, with copy naming the copy that stands; the link is left as it is. 503 " +
			"SERVICE_UNAVAILABLE means nothing was written. A body over 1 MiB is refused with 413 " +
			"DRAWING_TOO_LARGE.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusConflict,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, copyMaxBodyBytes, errcode.DrawingTooLarge), func(ctx context.Context, in *UpdateBoardCopyInput) (*BoardCopyOutput, error) {
		const op = "drawingboard: update copy"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		c, err := svc.UpdateCopy(ctx, userID, CopyUpdate{BoardVersion: in.Body.BoardVersion, Thumbnail: in.Body.Thumbnail})
		if err != nil {
			return nil, copyProblem(op, err)
		}
		return &BoardCopyOutput{Body: toCopyResp(c)}, nil
	})
}

// copyProblem names the copy's own refusals and R33's unlinked copy;
// everything else leaves through the gateway's one mapping (a stranger's plan
// is its 404, plan-service's InvalidArgument its 400, an unreachable service
// its 503 SERVICE_UNAVAILABLE, which is reached only before anything is
// written).
func copyProblem(op string, err error) error {
	var unlinked *NotLinkedError
	switch {
	case errors.As(err, &unlinked):
		return apierr.Unlinked(op, unlinked.PlanID, unlinked.ItemID, ErrNotLinked.Error())
	case errors.Is(err, ErrVersionConflict):
		return apierr.Conflict(op, errcode.VersionConflict, ErrVersionConflict.Error())
	case errors.Is(err, ErrCopyChanged):
		return apierr.Conflict(op, errcode.DrawingCopyChanged, ErrCopyChanged.Error())
	case errors.Is(err, ErrCopyGone):
		return apierr.Conflict(op, errcode.DrawingCopyGone, ErrCopyGone.Error())
	default:
		return apierr.ProblemFor(op, err)
	}
}

func toCopyResp(c Copy) BoardCopyResp {
	resp := BoardCopyResp{Link: *toLink(&c.Link)}
	if c.Item != nil {
		resp.Item = *c.Item
	}
	return resp
}
