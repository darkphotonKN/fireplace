package drawingboard

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	plangw "github.com/darkphotonKN/fireplace/services/api-gateway/internal/gateway/plan"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// Saving the board into a plan (FS-KP5R3 R27–R34, ADR-0022 Decision 5).
//
// The copy is a drawing in plan-service's database; the link is a row here.
// No transaction spans the two, so the order is fixed: plan-service first,
// then the link. A link only ever names a copy that was written, and when the
// link write fails the copy stands, the board keeps its old link and the
// caller is told (ErrNotLinked, R33). Never the other order: a link written
// first could name a copy that never came to be.

// PlanCopies is the part of plan-service a copy needs. *plangw.Client
// satisfies it. userID is the caller.
type PlanCopies interface {
	CreateDrawing(ctx context.Context, planID, userID uuid.UUID, in plangw.NewDrawing) (*plangw.CreatedDrawing, error)
	SaveDrawing(ctx context.Context, planID, itemID, userID uuid.UUID, in plangw.DrawingSave) (*plangw.SavedDrawing, error)
	GetChecklist(ctx context.Context, planID, id, userID uuid.UUID) (*plangw.ChecklistResp, error)
}

// PlanAccess is the plan-access seam's owner-or-member question (ADR-0015).
// *plangw.Access satisfies it: no relation is commonconstants.ErrNotFound.
type PlanAccess interface {
	RequireMember(ctx context.Context, planID, userID uuid.UUID) error
}

// NewCopy is a copy of the board into a plan: its name, the board version
// being copied and the board's thumbnail.
type NewCopy struct {
	PlanID       uuid.UUID
	Title        string
	BoardVersion int64
	Thumbnail    []byte
}

// CopyUpdate rewrites the linked copy from the board version named.
type CopyUpdate struct {
	BoardVersion int64
	Thumbnail    []byte
}

// Copy is the copy as plan-service holds it and the board's new link to it.
type Copy struct {
	Item *plangw.ChecklistResp
	Link Link
}

var (
	// ErrCopyChanged: the linked copy was edited in its plan since the board
	// last wrote it (G2); nothing was written (R31).
	ErrCopyChanged = errors.New("the copy was edited in its plan since the board last wrote it")
	// ErrCopyGone: the board has no link, or its copy is deleted, archived,
	// not a drawing, its plan deleted, or the caller no longer reaches that
	// plan (R31, R34, G4); nothing was written.
	ErrCopyGone = errors.New("the linked copy is gone")
	// ErrNotLinked: the copy was written in the plan, but the board's link
	// was not (R33). It reaches callers inside a *NotLinkedError, which names
	// the copy.
	ErrNotLinked = errors.New("saved to the plan, but the board isn't linked to it")
)

// NotLinkedError is ErrNotLinked naming the copy that stands unlinked: a new
// copy's id, or the linked copy's on an update (R33, D21). errors.Is(err,
// ErrNotLinked) holds; read the copy with errors.As.
type NotLinkedError struct {
	PlanID uuid.UUID
	ItemID uuid.UUID
	err    error
}

func (e *NotLinkedError) Error() string { return e.err.Error() }
func (e *NotLinkedError) Unwrap() error { return e.err }

// Copier saves the board into plans.
type Copier struct {
	repo   Repository
	plans  PlanCopies
	access PlanAccess
}

func NewCopier(repo Repository, plans PlanCopies, access PlanAccess) *Copier {
	return &Copier{repo: repo, plans: plans, access: access}
}

// CreateCopy creates a drawing in in.PlanID from the stored board, then links
// the board to it (R27, R28). A new copy always moves the link, whatever it
// held (R29). The copy lands last in its plan: plan-service places it (D19).
func (c *Copier) CreateCopy(ctx context.Context, userID uuid.UUID, in NewCopy) (Copy, error) {
	if err := c.access.RequireMember(ctx, in.PlanID, userID); err != nil {
		return Copy{}, fmt.Errorf("drawingboard: copy: %w", err)
	}
	board, err := c.boardAt(ctx, userID, in.BoardVersion)
	if err != nil {
		return Copy{}, err
	}
	created, err := c.plans.CreateDrawing(ctx, in.PlanID, userID, plangw.NewDrawing{
		Title: in.Title, Document: board.Document,
		Thumbnail: in.Thumbnail, ThumbnailType: plangw.ThumbnailType(in.Thumbnail),
	})
	if err != nil {
		return Copy{}, fmt.Errorf("drawingboard: copy: %w", err)
	}
	link := Link{PlanID: in.PlanID, ItemID: created.Item.ID, CopyVersion: created.Version, BoardVersion: board.Version}
	if err := c.writeLink(ctx, userID, link, nil); err != nil {
		return Copy{}, notLinked(ctx, "copy", link, err)
	}
	return Copy{Item: created.Item, Link: link}, nil
}

// UpdateCopy rewrites the linked copy's document and thumbnail from the
// stored board, over the link's copyVersion, then advances the link (R30).
// The copy's title is never sent (G3). The refusals write nothing: no link or
// a copy gone is ErrCopyGone, a copy edited since is ErrCopyChanged (R31,
// R34).
func (c *Copier) UpdateCopy(ctx context.Context, userID uuid.UUID, in CopyUpdate) (Copy, error) {
	b, ok, err := c.repo.Get(ctx, userID)
	if err != nil {
		return Copy{}, fmt.Errorf("drawingboard: update copy: %w", err)
	}
	if !ok || b.Link == nil {
		return Copy{}, ErrCopyGone
	}
	if b.Version != in.BoardVersion {
		return Copy{}, ErrVersionConflict
	}
	was := *b.Link
	// The plan was the caller's to reach when the link was made, so losing it
	// is the copy gone, not a 404 (R34).
	if err := c.access.RequireMember(ctx, was.PlanID, userID); err != nil {
		if errors.Is(err, commonconstants.ErrNotFound) {
			return Copy{}, ErrCopyGone
		}
		return Copy{}, fmt.Errorf("drawingboard: update copy: %w", err)
	}
	// The copy is read for the answer before anything is written: once the
	// save and the link commit, the update has succeeded, and no read may turn
	// it into a failure. Only the document and thumbnail change (G3), so the
	// item read here, at the save's updatedAt, is the copy as saved, except a
	// concurrent item edit.
	item, err := c.plans.GetChecklist(ctx, was.PlanID, was.ItemID, userID)
	if err != nil {
		if status.Code(err) == codes.NotFound {
			return Copy{}, ErrCopyGone
		}
		return Copy{}, fmt.Errorf("drawingboard: update copy: read the copy: %w", err)
	}
	saved, err := c.plans.SaveDrawing(ctx, was.PlanID, was.ItemID, userID, plangw.DrawingSave{
		Document: b.Document, Thumbnail: in.Thumbnail, ThumbnailType: plangw.ThumbnailType(in.Thumbnail),
		ExpectedVersion: was.CopyVersion,
	})
	switch status.Code(err) {
	case codes.OK:
	case codes.Aborted:
		return Copy{}, ErrCopyChanged
	case codes.NotFound:
		return Copy{}, ErrCopyGone
	default:
		return Copy{}, fmt.Errorf("drawingboard: update copy: %w", err)
	}
	link := Link{PlanID: was.PlanID, ItemID: was.ItemID, CopyVersion: saved.Version, BoardVersion: b.Version}
	// Only while the link is still the one this update started from: a copy
	// made meanwhile keeps the link it moved (R29).
	if err := c.writeLink(ctx, userID, link, &was); err != nil {
		return Copy{}, notLinked(ctx, "update copy", link, err)
	}
	item.UpdatedAt = saved.UpdatedAt
	return Copy{Item: item, Link: link}, nil
}

// linkWriteTimeout bounds the link write once it no longer follows the
// request: one indexed single-row UPDATE, held to the 3s the gateway's
// telemetry export is (common/telemetry), so a stuck store can't hold it.
const linkWriteTimeout = 3 * time.Second

// writeLink writes the link, the second half of the pair, once plan-service
// has written the copy. It outlives the request (a client gone or a deadline
// passed after the copy is no store failure), so R33 is left only for the
// store's own failures; linkWriteTimeout keeps it bounded.
func (c *Copier) writeLink(ctx context.Context, userID uuid.UUID, link Link, replacing *Link) error {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), linkWriteTimeout)
	defer cancel()
	return c.repo.WriteLink(ctx, userID, link, replacing)
}

// boardAt is the stored board when it is at version, else ErrVersionConflict:
// a copy is of the version the client names, and no board has none (R27).
func (c *Copier) boardAt(ctx context.Context, userID uuid.UUID, version int64) (*Board, error) {
	b, ok, err := c.repo.Get(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("drawingboard: copy: %w", err)
	}
	if !ok || b.Version != version {
		return nil, ErrVersionConflict
	}
	return b, nil
}

// notLinked logs the copy that stands unlinked, so it can be found, and
// answers ErrNotLinked naming it (R33).
func notLinked(ctx context.Context, op string, link Link, err error) error {
	slog.ErrorContext(ctx, "drawingboard: "+op+": copy saved, link not written",
		"err", err, "planId", link.PlanID, "itemId", link.ItemID, "copyVersion", link.CopyVersion)
	return &NotLinkedError{
		PlanID: link.PlanID, ItemID: link.ItemID,
		err: fmt.Errorf("drawingboard: %s: %w: %w", op, ErrNotLinked, err),
	}
}
