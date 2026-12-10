package scratchpad

import (
	"context"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
)

// Repository stores one scratchpad per plan (R19).
type Repository interface {
	// Get answers the stored scratchpad, or false when the plan has none.
	Get(ctx context.Context, planID uuid.UUID) (*Scratchpad, bool, error)
	// Save is one atomic compare-and-set (R22, R23); see repository.Save.
	Save(ctx context.Context, planID uuid.UUID, text string, from int64) (Scratchpad, error)
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

// Get answers the plan's scratchpad, or the empty one when none is stored. A
// read never writes (R20).
func (s *Service) Get(ctx context.Context, planID uuid.UUID) (Scratchpad, error) {
	pad, ok, err := s.repo.Get(ctx, planID)
	if err != nil {
		return Scratchpad{}, fmt.Errorf("scratchpad: get: %w", err)
	}
	if !ok {
		return Scratchpad{}, nil
	}
	return *pad, nil
}

// Save writes text over the version the edit started from (R22–R24).
// Text over maxLength code points, or holding a NUL, is ErrInvalidText and
// nothing is written; the text is otherwise stored as sent, untrimmed.
func (s *Service) Save(ctx context.Context, planID uuid.UUID, text string, from int64) (Scratchpad, error) {
	if n := utf8.RuneCountInString(text); n > maxLength {
		return Scratchpad{}, fmt.Errorf("%w: %d characters, over the %d limit", ErrInvalidText, n, maxLength)
	}
	if strings.ContainsRune(text, 0) {
		return Scratchpad{}, fmt.Errorf("%w: it holds a NUL character", ErrInvalidText)
	}
	pad, err := s.repo.Save(ctx, planID, text, from)
	if err != nil {
		return Scratchpad{}, fmt.Errorf("scratchpad: save: %w", err)
	}
	return pad, nil
}
