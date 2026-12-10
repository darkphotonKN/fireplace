package dayplan

import (
	"context"
	"fmt"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
)

// ErrFocusStyleInvalid: a focus style outside spotlight, up_next, path and
// deck (FS-BQ6GA R24). It is an InvalidInput, so the shared mapper answers
// InvalidArgument.
var ErrFocusStyleInvalid = fmt.Errorf("%w: focus style must be %s, %s, %s or %s",
	commonconstants.ErrInvalidInput, FocusStyleSpotlight, FocusStyleUpNext, FocusStylePath, FocusStyleDeck)

// validate refuses a style outside the four with ErrFocusStyleInvalid: the
// one place that knows them, beside the table's CHECK.
func (f FocusStyle) validate() error {
	switch f {
	case FocusStyleSpotlight, FocusStyleUpNext, FocusStylePath, FocusStyleDeck:
		return nil
	}
	return fmt.Errorf("%w: got %q", ErrFocusStyleInvalid, string(f))
}

// FocusStyleStore persists focus styles per user, with no plan in the key
// (R23, ADR-0020): one style holds for every plan.
type FocusStyleStore interface {
	// FocusStyle returns the user's style; DefaultFocusStyle when they never
	// saved one.
	FocusStyle(ctx context.Context, userID uuid.UUID) (FocusStyle, error)
	// SaveFocusStyle stores style as the user's, replacing any earlier one,
	// and returns what is stored.
	SaveFocusStyle(ctx context.Context, userID uuid.UUID, style FocusStyle) (FocusStyle, error)
}

// SetFocusStyle saves the caller's focus style and returns it as stored
// (R24). A later save replaces it, for every plan at once (R26).
//
// It refuses a style outside the four with ErrFocusStyleInvalid, before
// anything is written. It takes no plan, so it asks plan-service nothing
// (ADR-0020), and it writes only the style: no settings, reset, day plan,
// counter or ledger row, and no model call.
func (s *Service) SetFocusStyle(ctx context.Context, userID uuid.UUID, style FocusStyle) (FocusStyle, error) {
	if err := style.validate(); err != nil {
		return "", err
	}
	saved, err := s.focusStyles.SaveFocusStyle(ctx, userID, style)
	if err != nil {
		return "", fmt.Errorf("dayplan: save focus style: %w", err)
	}
	return saved, nil
}

// withFocusStyle is settings with the user's focus style filled in (R25):
// every path that returns Settings goes through it, since the per-plan
// stores know nothing of the style and leave it empty.
func (s *Service) withFocusStyle(ctx context.Context, userID uuid.UUID, settings Settings) (Settings, error) {
	style, err := s.focusStyles.FocusStyle(ctx, userID)
	if err != nil {
		return Settings{}, fmt.Errorf("dayplan: focus style: %w", err)
	}
	settings.FocusStyle = style
	return settings, nil
}
