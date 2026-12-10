// Package scratchpad owns the shared scratchpad per plan (FS-7VZMC R19–R26):
// one plain-text note that the plan's owner and every member read and write.
// It lives in the gateway in its own table, plan_scratchpads, keyed by plan id
// with no FK (ADR-0010); the access decision stays plan-service's (R21). It is
// not the gateway's hidden notes system and shares nothing with it.
package scratchpad

import (
	"errors"
	"time"
)

// maxLength is the most text a scratchpad holds, in Unicode code points (R24).
const maxLength = 10_000

// Scratchpad is a plan's scratchpad as stored. A plan with no row reads as
// the zero value: empty text, version 0, no UpdatedAt (R20).
type Scratchpad struct {
	Text      string
	Version   int64
	UpdatedAt *time.Time
}

var (
	// ErrVersionConflict: the save named a version that is not the stored one
	// (0 when there is no row), so nothing was written (R22).
	ErrVersionConflict = errors.New("the scratchpad changed since that version; read it again")
	// ErrInvalidText: the text is over maxLength or holds a NUL, which Postgres
	// can't store (R24). Nothing was written.
	ErrInvalidText = errors.New("invalid scratchpad text")
)
