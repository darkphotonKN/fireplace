package plangw

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/auth"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// SERIALIZED plan drawing operations (FS-KP5R3 §API surface, "HTTP: plan
// drawings").
//
// plan-service stores a drawing's document and thumbnail and holds their
// rules: which items are drawings, the version check, the thumbnail's
// signature and size. The gateway asks the access seam first on every
// operation (R47), caps the save body (R10), and turns the thumbnail into an
// image response with a version ETag (R48). The document is opaque (R9).

// DrawingMaxBodyBytes is the most a plan drawing save body may hold, the
// thumbnail included (R10). The same 2 MiB as the board's cap
// (drawingboard.MaxBodyBytes); not imported from there, because the board's
// copy operations depend on this package.
const DrawingMaxBodyBytes = 2 << 20

// PlanDrawing is a drawing's document as plan-service stores it.
type PlanDrawing struct {
	ItemID    uuid.UUID
	Document  []byte
	Version   int64
	UpdatedAt time.Time
}

// DrawingSave is a save: the whole document and thumbnail, over the version
// the edit started from.
type DrawingSave struct {
	Document        []byte
	Thumbnail       []byte
	ThumbnailType   string
	ExpectedVersion int64
}

// SavedDrawing is a save's result: the new version and edited time.
type SavedDrawing struct {
	Version   int64
	UpdatedAt time.Time
}

// DrawingThumbnail is a drawing's stored preview and the version it shows.
type DrawingThumbnail struct {
	Image       []byte
	ContentType string
	Version     int64
}

// NewDrawing is a drawing to create in a plan: the board's copy (R27), or a
// drawing made from a card (R224).
type NewDrawing struct {
	Title         string
	Document      []byte
	Thumbnail     []byte
	ThumbnailType string
}

// CreatedDrawing is the new drawing's item and its document's version, 1.
type CreatedDrawing struct {
	Item    *ChecklistResp
	Version int64
}

// PlanDrawingsClient is plan-service's drawing half the operations use.
// *Client satisfies it. userID is the caller.
type PlanDrawingsClient interface {
	GetDrawing(ctx context.Context, planID, itemID, userID uuid.UUID) (*PlanDrawing, error)
	SaveDrawing(ctx context.Context, planID, itemID, userID uuid.UUID, in DrawingSave) (*SavedDrawing, error)
	GetDrawingThumbnail(ctx context.Context, planID, itemID, userID uuid.UUID) (*DrawingThumbnail, error)
	CreateDrawing(ctx context.Context, planID, userID uuid.UUID, in NewDrawing) (*CreatedDrawing, error)
}

// PlanDrawingResp is a drawing's document as getPlanDrawing answers it.
type PlanDrawingResp struct {
	ItemID    uuid.UUID       `json:"itemId" format:"uuid" doc:"The drawing's item id"`
	Document  json.RawMessage `json:"document" doc:"The stored document, the same JSON value that was saved"`
	Version   int64           `json:"version" minimum:"1" doc:"The version to send with the next save, +1 per write"`
	UpdatedAt time.Time       `json:"updatedAt" doc:"When the drawing was last edited"`
}

// TransformSchema publishes document as an object (huma gives a
// json.RawMessage an empty, any-value schema).
func (PlanDrawingResp) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["document"] = drawingDocumentSchema(s.Properties["document"])
	return s
}

// drawingDocumentSchema is the opaque document's schema: any object, open to
// every member, keeping the field's doc (R9).
func drawingDocumentSchema(field *huma.Schema) *huma.Schema {
	s := &huma.Schema{Type: huma.TypeObject, AdditionalProperties: true}
	if field != nil {
		s.Description = field.Description
	}
	s.PrecomputeMessages()
	return s
}

// PutPlanDrawingReq is putPlanDrawing's body: the writable fields only. The
// document is opaque (R9): the boundary checks only that it is an object. The
// thumbnail's signature and size are plan-service's rule (R42), so the schema
// carries no bound on it.
type PutPlanDrawingReq struct {
	Document  json.RawMessage `json:"document" doc:"The whole drawing, a JSON object owned by the client, stored and returned as sent"`
	Version   int64           `json:"version" minimum:"1" doc:"The version the edit started from: the version last read or saved"`
	Thumbnail []byte          `json:"thumbnail" doc:"The drawing's preview, base64: a WebP or PNG image of at most 100 KiB decoded, else 400 VALIDATION_FAILED"`
}

// TransformSchema publishes document as a required object, so an array, a
// string or null is a shape failure (422) before the handler runs, and
// thumbnail as format byte.
func (PutPlanDrawingReq) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["document"] = drawingDocumentSchema(s.Properties["document"])
	s.Properties["thumbnail"].Format = "byte"
	return s
}

// PlanDrawingSavedResp is a save's answer. The document isn't echoed.
type PlanDrawingSavedResp struct {
	Version   int64     `json:"version" minimum:"1" doc:"The new version, to send with the next save"`
	UpdatedAt time.Time `json:"updatedAt" doc:"When the drawing was last edited"`
}

// CreatePlanDrawingReq is createPlanDrawing's body: the writable fields only;
// the plan is the path's and the caller the token's. The title's 1–200
// characters after trimming and the thumbnail's type and size are
// plan-service's rules (G8, R42), so the schema bounds neither. The document
// is opaque (R9).
type CreatePlanDrawingReq struct {
	Title     string          `json:"title" doc:"The drawing's name, 1 to 200 characters after trimming, else 400 VALIDATION_FAILED"`
	Document  json.RawMessage `json:"document" doc:"The whole drawing, a JSON object owned by the client, stored and returned as sent"`
	Thumbnail []byte          `json:"thumbnail" doc:"The drawing's preview, base64: a WebP or PNG image of at most 100 KiB decoded, else 400 VALIDATION_FAILED"`
}

// TransformSchema publishes document as a required object and thumbnail as
// format byte, as PutPlanDrawingReq does.
func (CreatePlanDrawingReq) TransformSchema(_ huma.Registry, s *huma.Schema) *huma.Schema {
	s.Properties["document"] = drawingDocumentSchema(s.Properties["document"])
	s.Properties["thumbnail"].Format = "byte"
	return s
}

// PlanDrawingCreatedResp is a create's answer: the new drawing item and the
// version its first save starts from.
type PlanDrawingCreatedResp struct {
	Item    ChecklistResp `json:"item" doc:"The new drawing, an item of type drawing, placed last in the plan"`
	Version int64         `json:"version" minimum:"1" doc:"The drawing's version, 1: send it with the first save"`
}

// PlanDrawingInput addresses one drawing under its plan.
type PlanDrawingInput struct {
	PlanID uuid.UUID `path:"id" doc:"Plan id"`
	ItemID uuid.UUID `path:"itemId" doc:"The drawing's item id"`
}

type PlanDrawingOutput struct{ Body PlanDrawingResp }

type PutPlanDrawingInput struct {
	PlanID uuid.UUID `path:"id" doc:"Plan id"`
	ItemID uuid.UUID `path:"itemId" doc:"The drawing's item id"`
	Body   PutPlanDrawingReq
}

type PlanDrawingSavedOutput struct{ Body PlanDrawingSavedResp }

type CreatePlanDrawingInput struct {
	PlanID uuid.UUID `path:"id" doc:"Plan id"`
	Body   CreatePlanDrawingReq
}

type PlanDrawingCreatedOutput struct{ Body PlanDrawingCreatedResp }

// PlanDrawingThumbnailInput addresses a drawing's thumbnail, with the ETag the
// caller already holds.
type PlanDrawingThumbnailInput struct {
	PlanID      uuid.UUID `path:"id" doc:"Plan id"`
	ItemID      uuid.UUID `path:"itemId" doc:"The drawing's item id"`
	IfNoneMatch string    `header:"If-None-Match" doc:"The ETag of the thumbnail the caller holds; a match answers 304"`
}

// PlanDrawingThumbnailOutput is the image itself, or a 304 with no body.
type PlanDrawingThumbnailOutput struct {
	Status       int
	ContentType  string `header:"Content-Type" doc:"image/webp or image/png"`
	ETag         string `header:"ETag" doc:"The drawing's document version, quoted"`
	CacheControl string `header:"Cache-Control" doc:"private, no-cache: keep it, but check the ETag before reuse"`
	Body         []byte
}

const thumbnailCacheControl = "private, no-cache"

// RegisterDrawingOperations registers createPlanDrawing, getPlanDrawing,
// putPlanDrawing and getPlanDrawingThumbnail.
func RegisterDrawingOperations(api huma.API, c PlanDrawingsClient, access *Access,
	protect func(huma.Context, func(huma.Context)), secured []map[string][]string,
) {
	mw := huma.Middlewares{protect}

	// authorize resolves the caller and asks the access seam: owner or member
	// (R47); a stranger or a missing plan is 404 before plan-service is asked.
	authorize := func(ctx context.Context, op string, planID uuid.UUID) (uuid.UUID, error) {
		userID, ok := auth.UserIDFromCtx(ctx)
		if !ok {
			return uuid.Nil, apierr.ProblemFor(op, apierr.ErrNoIdentity())
		}
		if err := access.RequireMember(ctx, planID, userID); err != nil {
			return uuid.Nil, apierr.ProblemFor(op, err)
		}
		return userID, nil
	}

	huma.Register(api, apierr.LimitBody(huma.Operation{
		OperationID: "createPlanDrawing", Method: http.MethodPost,
		Path:        "/api/plans/{id}/drawings",
		Middlewares: mw, Security: secured,
		DefaultStatus: http.StatusCreated,
		Summary:       "Create a plan drawing",
		Description: "Creates a drawing in the plan from the title, the document and the thumbnail, placed last " +
			"in the plan's order at version 1, and returns the new item and its version. Open to the plan's " +
			"owner and members, else 404. The title must be 1 to 200 characters after trimming and the " +
			"thumbnail a WebP or PNG image of at most 100 KiB, else 400 VALIDATION_FAILED. A body over " +
			"2 MiB (2,097,152 bytes), thumbnail included, is refused with 413 DRAWING_TOO_LARGE. Not " +
			"idempotent: a repeated request creates a second drawing. The Drawing board and its link are " +
			"never read or changed.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, DrawingMaxBodyBytes, errcode.DrawingTooLarge), func(ctx context.Context, in *CreatePlanDrawingInput) (*PlanDrawingCreatedOutput, error) {
		const op = "create plan drawing"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		created, err := c.CreateDrawing(ctx, in.PlanID, userID, NewDrawing{
			Title:         in.Body.Title,
			Document:      in.Body.Document,
			Thumbnail:     in.Body.Thumbnail,
			ThumbnailType: ThumbnailType(in.Body.Thumbnail),
		})
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &PlanDrawingCreatedOutput{Body: PlanDrawingCreatedResp{Item: *created.Item, Version: created.Version}}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "getPlanDrawing", Method: http.MethodGet,
		Path:        "/api/plans/{id}/drawings/{itemId}",
		Middlewares: mw, Security: secured,
		Summary: "Get a plan drawing",
		Description: "Returns the drawing's document as saved, its version and when it was last edited. Open to " +
			"the plan's owner and members. 404 when the item is missing, archived, not a drawing or in " +
			"another plan.",
		Errors: []int{
			http.StatusUnauthorized, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *PlanDrawingInput) (*PlanDrawingOutput, error) {
		const op = "get plan drawing"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		d, err := c.GetDrawing(ctx, in.PlanID, in.ItemID, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		return &PlanDrawingOutput{Body: PlanDrawingResp{
			ItemID: d.ItemID, Document: d.Document, Version: d.Version, UpdatedAt: d.UpdatedAt,
		}}, nil
	})

	huma.Register(api, apierr.LimitBody(huma.Operation{
		OperationID: "putPlanDrawing", Method: http.MethodPut,
		Path:        "/api/plans/{id}/drawings/{itemId}",
		Middlewares: mw, Security: secured,
		Summary: "Save a plan drawing",
		Description: "Saves the whole document and its thumbnail over the version the edit started from, and " +
			"returns the new version and edited time; the document isn't echoed. Open to the plan's owner " +
			"and members. The same document at the current version changes nothing. Any other version is " +
			"stale: 409 VERSION_CONFLICT and nothing is written, so read again and retry. The thumbnail " +
			"must be a WebP or PNG image of at most 100 KiB, else 400 VALIDATION_FAILED. A body over " +
			"2 MiB (2,097,152 bytes), thumbnail included, is refused with 413 DRAWING_TOO_LARGE. 404 as " +
			"getPlanDrawing.",
		Errors: []int{
			http.StatusBadRequest, http.StatusUnauthorized, http.StatusNotFound, http.StatusConflict,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, DrawingMaxBodyBytes, errcode.DrawingTooLarge), func(ctx context.Context, in *PutPlanDrawingInput) (*PlanDrawingSavedOutput, error) {
		const op = "put plan drawing"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		saved, err := c.SaveDrawing(ctx, in.PlanID, in.ItemID, userID, DrawingSave{
			Document:        in.Body.Document,
			Thumbnail:       in.Body.Thumbnail,
			ThumbnailType:   ThumbnailType(in.Body.Thumbnail),
			ExpectedVersion: in.Body.Version,
		})
		switch {
		case status.Code(err) == codes.Aborted:
			return nil, apierr.Conflict(op, errcode.VersionConflict, "the drawing changed since this edit started")
		case err != nil:
			return nil, apierr.ProblemFor(op, err)
		}
		return &PlanDrawingSavedOutput{Body: PlanDrawingSavedResp{Version: saved.Version, UpdatedAt: saved.UpdatedAt}}, nil
	})

	huma.Register(api, huma.Operation{
		OperationID: "getPlanDrawingThumbnail", Method: http.MethodGet,
		Path:        "/api/plans/{id}/drawings/{itemId}/thumbnail",
		Middlewares: mw, Security: secured,
		Summary: "Get a plan drawing's thumbnail",
		Description: "Returns the drawing's stored preview as the image itself, image/webp or image/png, never " +
			"its document. ETag is the drawing's version, quoted, and Cache-Control is private, no-cache: " +
			"send the ETag back as If-None-Match and an unchanged thumbnail answers 304 with no body. Open " +
			"to the plan's owner and members. 404 as getPlanDrawing.",
		Responses: map[string]*huma.Response{
			"200": {Description: "The thumbnail image", Content: map[string]*huma.MediaType{
				"image/webp": {Schema: &huma.Schema{Type: huma.TypeString, Format: "binary"}},
				"image/png":  {Schema: &huma.Schema{Type: huma.TypeString, Format: "binary"}},
			}},
			// An overridden response gets none of the output's headers, so the
			// 304 names the two it is sent with (RFC 9110 15.4.5).
			"304": {Description: "The thumbnail is unchanged since the ETag sent", Headers: map[string]*huma.Param{
				"ETag":          {Description: "The drawing's document version, quoted", Schema: &huma.Schema{Type: huma.TypeString}},
				"Cache-Control": {Description: "private, no-cache", Schema: &huma.Schema{Type: huma.TypeString}},
			}},
		},
		Errors: []int{
			http.StatusUnauthorized, http.StatusNotFound,
			http.StatusUnprocessableEntity, http.StatusServiceUnavailable,
		},
	}, func(ctx context.Context, in *PlanDrawingThumbnailInput) (*PlanDrawingThumbnailOutput, error) {
		const op = "get plan drawing thumbnail"
		userID, err := authorize(ctx, op, in.PlanID)
		if err != nil {
			return nil, err
		}
		th, err := c.GetDrawingThumbnail(ctx, in.PlanID, in.ItemID, userID)
		if err != nil {
			return nil, apierr.ProblemFor(op, err)
		}
		out := &PlanDrawingThumbnailOutput{
			ETag:         strconv.Quote(strconv.FormatInt(th.Version, 10)),
			CacheControl: thumbnailCacheControl,
		}
		if etagMatches(in.IfNoneMatch, out.ETag) {
			out.Status = http.StatusNotModified
			return out, nil
		}
		out.Status, out.ContentType, out.Body = http.StatusOK, th.ContentType, th.Image
		return out, nil
	})
}

var pngSignature = []byte("\x89PNG\r\n\x1a\n")

// ThumbnailType names a thumbnail's image type from its leading bytes: WebP
// (RIFF....WEBP) or PNG. Anything else is "", which plan-service refuses as
// it refuses any thumbnail whose bytes don't match its type (R42): the rule
// stays there. Exported for the board's copy operations, which send one too.
func ThumbnailType(b []byte) string {
	switch {
	case len(b) >= 12 && string(b[0:4]) == "RIFF" && string(b[8:12]) == "WEBP":
		return "image/webp"
	case bytes.HasPrefix(b, pngSignature):
		return "image/png"
	default:
		return ""
	}
}

// etagMatches is If-None-Match's weak comparison (RFC 9110 13.1.2): "*", or
// any listed tag equal to etag once a W/ prefix is set aside.
func etagMatches(ifNoneMatch, etag string) bool {
	for _, tag := range strings.Split(ifNoneMatch, ",") {
		tag = strings.TrimPrefix(strings.TrimSpace(tag), "W/")
		if tag == "*" || tag == etag {
			return true
		}
	}
	return false
}
