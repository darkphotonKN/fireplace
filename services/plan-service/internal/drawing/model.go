// Package drawing is a plan's drawings (FS-KP5R3): checklist items of type
// drawing, each with its document and thumbnail stored beside it in
// plan_drawings, never on the item row (ADR-0022 Decision 2). It decides the
// title, size and thumbnail rules, where a new drawing is placed, and the
// version check on save. Who may create, read or save is the gateway's
// decision (ADR-0015).
//
// Like notecomment, it reads and writes checklist_items and plans, which
// checklistitem and plan own, inside its own transactions rather than calling
// those packages: a drawing's item and its document are created together or
// not at all (R38), and a save bumps the item's updated_at in the same
// transaction as the document write (R40).
//
// The document is opaque. This package stores the bytes it is given and
// returns them unchanged; it never parses them (ADR-0022 Decision 1).
package drawing

import (
	"time"

	"github.com/darkphotonKN/fireplace/services/plan-service/internal/itemrow"
	"github.com/google/uuid"
)

const (
	// MaxTitleLen is the longest title, in characters (Unicode code points),
	// after trimming (R38).
	MaxTitleLen = 200
	// MaxDocumentBytes is the document cap, 2 MiB (R10). With a thumbnail at
	// its cap, every drawing message stays under gRPC's 4 MiB default (R11).
	MaxDocumentBytes = 2 << 20
	// MaxThumbnailBytes is the thumbnail cap, 100 KiB (R42).
	MaxThumbnailBytes = 100 << 10

	ThumbnailWebP = "image/webp"
	ThumbnailPNG  = "image/png"
)

// Item is the checklist_items row of a drawing, as CreateDrawing answers it,
// the same row type every item read answers through itemrow.ToProto. It
// never carries the document or the thumbnail (R37).
type Item = itemrow.Item

// Thumbnail is a drawing's stored preview image and its content type.
type Thumbnail struct {
	Image       []byte
	ContentType string
}

// CreateInput makes a drawing in PlanID titled Title.
type CreateInput struct {
	PlanID    uuid.UUID
	Title     string
	Document  []byte
	Thumbnail Thumbnail
}

// Created is a new drawing's item and its document's version, 1.
type Created struct {
	Item    *Item
	Version int64
}

// Ref addresses one drawing as (plan, item). An item outside the plan is not
// found, the same as a missing one (R39).
type Ref struct {
	PlanID uuid.UUID
	ItemID uuid.UUID
}

// Document is a drawing's stored document. UpdatedAt is the item's
// updated_at, the drawing's edited time (G18).
type Document struct {
	ItemID    uuid.UUID `db:"item_id"`
	Document  []byte    `db:"document"`
	Version   int64     `db:"version"`
	UpdatedAt time.Time `db:"updated_at"`
}

// SaveInput replaces Ref's document and thumbnail if its stored version is
// still ExpectedVersion (R12).
type SaveInput struct {
	Ref
	Document        []byte
	Thumbnail       Thumbnail
	ExpectedVersion int64
}

// Saved is a drawing's state after a save, or after a no-op save (R13).
type Saved struct {
	Version   int64     `db:"version"`
	UpdatedAt time.Time `db:"updated_at"`
}

// StoredThumbnail is a drawing's thumbnail and the document version it was
// made from (R41).
type StoredThumbnail struct {
	Thumbnail
	Version int64
}
