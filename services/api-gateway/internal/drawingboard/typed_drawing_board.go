package drawingboard

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
)

// DrawingBoardService is the seam the operations depend on. *Service satisfies
// it. Nil is legal at registration: spec generation never invokes a handler.
type DrawingBoardService interface {
	Get(ctx context.Context, userID uuid.UUID) (Board, error)
	GetLink(ctx context.Context, userID uuid.UUID) (*Link, error)
	Save(ctx context.Context, userID uuid.UUID, document []byte, from int64) (Board, error)
	Clear(ctx context.Context, userID uuid.UUID) error
}

// DrawingBoardResp is the board getDrawingBoard and putDrawingBoard answer
// (FS-KP5R3 §API surface). Every member is always present; the empty board
// is a null document, version 0, a null updatedAt and a null link (R15).
type DrawingBoardResp struct {
	Document  json.RawMessage   `json:"document" doc:"The stored document, the same JSON value that was saved; null when no board is stored"`
	Version   int64             `json:"version" minimum:"0" doc:"The version to send with the next save; 0 when no board is stored, +1 per write"`
	UpdatedAt *time.Time        `json:"updatedAt" nullable:"true" doc:"When the document last changed; null when no board is stored"`
	Link      *DrawingBoardLink `json:"link" doc:"The plan drawing the board was last copied into; null when unlinked"`
}

// TransformSchema publishes document as a nullable object (huma gives a
// json.RawMessage an empty, any-value schema) and link as DrawingBoardLink or
// null (huma refuses a nullable tag on a struct reference).
func (DrawingBoardResp) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["document"] = documentSchema(s.Properties["document"], true)
	s.Properties["link"] = nullableLink(s.Properties["link"])
	return s
}

// nullableLink is a DrawingBoardLink reference or null, keeping the field's
// doc.
func nullableLink(link *huma.Schema) *huma.Schema {
	s := &huma.Schema{
		Description: link.Description,
		AnyOf:       []*huma.Schema{{Ref: link.Ref}, {Type: "null"}},
	}
	s.PrecomputeMessages()
	return s
}

// DrawingBoardLinkResp is getDrawingBoardLink's answer: the link alone, never
// the document, its version or updatedAt (R75).
type DrawingBoardLinkResp struct {
	Link *DrawingBoardLink `json:"link" doc:"The plan drawing the board was last copied into; null when unlinked or no board is stored"`
}

// TransformSchema publishes link as DrawingBoardLink or null.
func (DrawingBoardLinkResp) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["link"] = nullableLink(s.Properties["link"])
	return s
}

type DrawingBoardLinkOutput struct{ Body DrawingBoardLinkResp }

// DrawingBoardLink names the board's linked copy (R29).
type DrawingBoardLink struct {
	PlanID       uuid.UUID `json:"planId" format:"uuid" doc:"The linked copy's plan"`
	ItemID       uuid.UUID `json:"itemId" format:"uuid" doc:"The linked copy"`
	CopyVersion  int64     `json:"copyVersion" minimum:"1" doc:"The copy's document version the board last wrote"`
	BoardVersion int64     `json:"boardVersion" minimum:"1" doc:"The board version that was copied"`
}

// DrawingBoardReq is putDrawingBoard's body: the writable fields only. No
// user id (the token's) and no link (the copy operations set it). The
// document is opaque (R9): the boundary checks only that it is an object.
type DrawingBoardReq struct {
	Document json.RawMessage `json:"document" doc:"The whole drawing, a JSON object owned by the client, stored and returned as sent"`
	Version  int64           `json:"version" minimum:"0" doc:"The version the edit started from: the version last read or saved, 0 when there was none"`
}

// TransformSchema publishes document as a required object, so an array, a
// string or null is a shape failure (422) before the handler runs.
func (DrawingBoardReq) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["document"] = documentSchema(s.Properties["document"], false)
	return s
}

// documentSchema is the opaque document's schema: any object, open to every
// member, keeping the field's doc.
func documentSchema(field *huma.Schema, nullable bool) *huma.Schema {
	s := &huma.Schema{Type: huma.TypeObject, AdditionalProperties: true, Nullable: nullable}
	if field != nil {
		s.Description = field.Description
	}
	s.PrecomputeMessages()
	return s
}

type DrawingBoardOutput struct{ Body DrawingBoardResp }

type PutDrawingBoardInput struct{ Body DrawingBoardReq }

// RegisterDrawingBoardOperations registers getDrawingBoard,
// getDrawingBoardLink, putDrawingBoard and deleteDrawingBoard. The board is the caller's own, so there is no path
// id and no plan-access check (R16).
func RegisterDrawingBoardOperations(api huma.API, svc DrawingBoardService,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	mw := huma.Middlewares{protect}

	huma.Register(api, huma.Operation{
		OperationID: "getDrawingBoard", Method: http.MethodGet,
		Path:        "/api/board",
		Middlewares: mw, Security: secured,
		Summary: "Get the Drawing board",
		Description: "Returns the caller's Drawing board: the document as saved, its version, when it last " +
			"changed and the plan drawing it was last copied into. With none stored it returns a null " +
			"document, version 0, a null updatedAt and a null link, and writes nothing.",
		Errors: []int{http.StatusUnauthorized, http.StatusServiceUnavailable},
	}, func(ctx context.Context, _ *struct{}) (*DrawingBoardOutput, error) {
		const op = "drawingboard: get"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		b, err := svc.Get(ctx, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DrawingBoardOutput{Body: toResp(b)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "getDrawingBoardLink", Method: http.MethodGet,
		Path:        "/api/board/link",
		Middlewares: mw, Security: secured,
		Summary: "Get the Drawing board's link",
		Description: "Returns only the plan drawing the caller's board was last copied into: its plan, its item, " +
			"the copy's version the board last wrote and the board version copied. Null when the board is " +
			"unlinked or none is stored. Never the document, its version or updatedAt; writes nothing.",
		Errors: []int{http.StatusUnauthorized, http.StatusServiceUnavailable},
	}, func(ctx context.Context, _ *struct{}) (*DrawingBoardLinkOutput, error) {
		const op = "drawingboard: get link"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		link, err := svc.GetLink(ctx, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &DrawingBoardLinkOutput{Body: DrawingBoardLinkResp{Link: toLink(link)}}, nil
	})

	huma.Register(api, apierr.LimitBody(huma.Operation{
		OperationID: "putDrawingBoard", Method: http.MethodPut,
		Path:        "/api/board",
		Middlewares: mw, Security: secured,
		Summary: "Save the Drawing board",
		Description: "Saves the whole document over the version the edit started from and returns the new " +
			"state. When version equals the stored one (0 when none is saved) the document is written and " +
			"the version goes up by one; the same document at the current version changes nothing. Any " +
			"other version is stale: 409 VERSION_CONFLICT and nothing is written, so read again and retry. " +
			"The document is any JSON object, stored and returned as sent. A body over 2 MiB (2,097,152 " +
			"bytes) is refused with 413 DRAWING_TOO_LARGE. The link is kept.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusConflict,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, MaxBodyBytes, errcode.DrawingTooLarge), func(ctx context.Context, in *PutDrawingBoardInput) (*DrawingBoardOutput, error) {
		const op = "drawingboard: put"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		b, err := svc.Save(ctx, userID, in.Body.Document, in.Body.Version)
		switch {
		case errors.Is(err, ErrVersionConflict):
			return nil, apierr.Conflict(op, errcode.VersionConflict, ErrVersionConflict.Error())
		case err != nil:
			return nil, apierr.ProblemFor(op, err)
		}
		return &DrawingBoardOutput{Body: toResp(b)}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "deleteDrawingBoard", Method: http.MethodDelete,
		Path:        "/api/board",
		Middlewares: mw, Security: secured,
		DefaultStatus: http.StatusNoContent,
		Summary:       "Start a new Drawing board",
		Description: "Removes the caller's Drawing board, its document and its link. Answers 204 whether a " +
			"board was stored or not. The next save starts from version 0, so a save another tab makes " +
			"from an older version is refused with 409 VERSION_CONFLICT.",
		Errors: []int{http.StatusUnauthorized, http.StatusServiceUnavailable},
	}, func(ctx context.Context, _ *struct{}) (*struct{}, error) {
		const op = "drawingboard: delete"
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if err := svc.Clear(ctx, userID); err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &struct{}{}, nil
	})
}

func toResp(b Board) DrawingBoardResp {
	return DrawingBoardResp{Document: b.Document, Version: b.Version, UpdatedAt: b.UpdatedAt, Link: toLink(b.Link)}
}

func toLink(l *Link) *DrawingBoardLink {
	if l == nil {
		return nil
	}
	return &DrawingBoardLink{PlanID: l.PlanID, ItemID: l.ItemID, CopyVersion: l.CopyVersion, BoardVersion: l.BoardVersion}
}
