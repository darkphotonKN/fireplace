// Package drawingboard owns the account's Drawing board (FS-KP5R3 R9–R18): one
// drawing per account, autosaved through a version check. It lives in the
// gateway in its own table, drawing_boards (ADR-0021, ADR-0022). The document
// is the client's opaque JSON: stored as bytes and returned as sent, never read,
// validated or migrated here (R9).
package drawingboard

import (
	"errors"
	"time"

	"github.com/google/uuid"
)

// MaxBodyBytes is the most a board save body may hold, the whole body (R10).
const MaxBodyBytes = 2 << 20 // 2 MiB

// Board is the account's board as stored. An account with no row reads as
// the zero value: no document, version 0, no UpdatedAt, no link (R15).
type Board struct {
	Document  []byte
	Version   int64
	UpdatedAt *time.Time
	Link      *Link
}

// Link names the plan drawing the board was last copied into (R29). It is
// whole or absent: the table refuses a partial one (R14).
type Link struct {
	PlanID       uuid.UUID
	ItemID       uuid.UUID
	CopyVersion  int64
	BoardVersion int64
}

// ErrVersionConflict: the save named a version that is not the stored one (0
// when there is no row), so nothing was written (R12).
var ErrVersionConflict = errors.New("the board changed since that version; read it again")

// ErrLinkNotWritten: the link write matched no row, because the board is gone
// or, on an update, its link moved since it was read. Nothing was written.
var ErrLinkNotWritten = errors.New("the board's link was not written")
