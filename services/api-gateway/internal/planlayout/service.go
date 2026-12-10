package planlayout

import (
	"context"
	"fmt"

	"github.com/darkphotonKN/fireplace/common/errcode"
	"github.com/darkphotonKN/fireplace/services/api-gateway/internal/apierr"
	"github.com/google/uuid"
)

// Repository stores one layout per user (FS-QMRB1 R6).
type Repository interface {
	// Get answers the stored layout, or false when the user has none.
	Get(ctx context.Context, userID uuid.UUID) (*Layout, bool, error)
	// Upsert replaces the user's layout and answers it as stored.
	Upsert(ctx context.Context, userID uuid.UUID, l Layout) (Layout, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

// Get answers the user's stored layout, or the default when none is stored.
// A read never writes a row (R7).
func (s *Service) Get(ctx context.Context, userID uuid.UUID) (Layout, error) {
	l, ok, err := s.repo.Get(ctx, userID)
	if err != nil {
		return Layout{}, fmt.Errorf("planlayout: get: %w", err)
	}
	if !ok {
		return Default(), nil
	}
	return *l, nil
}

// Set normalises side, checks the row rule and replaces the user's layout,
// last write wins (R8, R11). A broken rule is a 400 VALIDATION_FAILED refusal
// naming the clause, and nothing is written (R10).
func (s *Service) Set(ctx context.Context, userID uuid.UUID, l Layout) (Layout, error) {
	const op = "planlayout: set"
	l = normalised(l)
	if err := Validate(l); err != nil {
		return Layout{}, apierr.Refusal(op, errcode.ValidationFailed, err.Error())
	}
	stored, err := s.repo.Upsert(ctx, userID, l)
	if err != nil {
		return Layout{}, fmt.Errorf("%s: %w", op, err)
	}
	return stored, nil
}

// normalised is l as it is stored (R3, R8): side is kept only on a section
// row with widgets, right where omitted there and right on every other row
// whatever was sent; nil lists are made empty. It copies the rows.
func normalised(l Layout) Layout {
	rows := make([]Row, len(l.Rows))
	for i, r := range l.Rows {
		sideMeans := r.Section != "" && len(r.Widgets) > 0
		if r.Side == "" || !sideMeans {
			r.Side = SideRight
		}
		if r.Widgets == nil {
			r.Widgets = []string{}
		}
		rows[i] = r
	}
	hidden := l.Hidden
	if hidden == nil {
		hidden = []string{}
	}
	return Layout{Rows: rows, Hidden: hidden}
}
