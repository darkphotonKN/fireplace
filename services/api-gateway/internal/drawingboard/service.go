package drawingboard

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// Repository stores one board per account (R14).
type Repository interface {
	// Get answers the stored board, or false when the account has none.
	Get(ctx context.Context, userID uuid.UUID) (*Board, bool, error)
	// Save is one atomic compare-and-set (R12, R13); see repository.Save.
	Save(ctx context.Context, userID uuid.UUID, document []byte, from int64) (Board, error)
	// Delete removes the board if there is one; no row is not an error (R17).
	Delete(ctx context.Context, userID uuid.UUID) error
	// GetLink answers the link alone, nil with no row or no link (R75).
	GetLink(ctx context.Context, userID uuid.UUID) (*Link, error)
	// WriteLink sets the link; see repository.WriteLink (R28, R30).
	WriteLink(ctx context.Context, userID uuid.UUID, link Link, replacing *Link) error
}

type Service struct {
	repo Repository
}

func NewService(repo Repository) *Service {
	return &Service{repo: repo}
}

// Get answers the account's board, or the empty one when none is stored. A
// read never writes (R15).
func (s *Service) Get(ctx context.Context, userID uuid.UUID) (Board, error) {
	b, ok, err := s.repo.Get(ctx, userID)
	if err != nil {
		return Board{}, fmt.Errorf("drawingboard: get: %w", err)
	}
	if !ok {
		return Board{}, nil
	}
	return *b, nil
}

// GetLink answers the board's link alone, or nil when there is no board or no
// link (R75). The document is never loaded for it, and a read never writes.
func (s *Service) GetLink(ctx context.Context, userID uuid.UUID) (*Link, error) {
	link, err := s.repo.GetLink(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("drawingboard: get link: %w", err)
	}
	return link, nil
}

// Save writes the document over the version the edit started from (R12, R13,
// R16). The document is stored as sent; its shape is the boundary's check.
func (s *Service) Save(ctx context.Context, userID uuid.UUID, document []byte, from int64) (Board, error) {
	b, err := s.repo.Save(ctx, userID, document, from)
	if err != nil {
		return Board{}, fmt.Errorf("drawingboard: save: %w", err)
	}
	return b, nil
}

// Clear removes the board, document and link; the next save starts from
// version 0 (R17).
func (s *Service) Clear(ctx context.Context, userID uuid.UUID) error {
	if err := s.repo.Delete(ctx, userID); err != nil {
		return fmt.Errorf("drawingboard: clear: %w", err)
	}
	return nil
}
