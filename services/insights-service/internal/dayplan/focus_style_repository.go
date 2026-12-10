package dayplan

import (
	"context"
	"database/sql"
	"errors"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/google/uuid"
)

// The focus style's storage (day_plan_focus_styles), per user with no plan in
// the key (FS-BQ6GA R23, ADR-0020): no row is DefaultFocusStyle. The table's
// CHECK holds the four styles.

// FocusStyle returns the user's focus style; DefaultFocusStyle when there is
// no row.
func (r *Repository) FocusStyle(ctx context.Context, userID uuid.UUID) (FocusStyle, error) {
	var style FocusStyle
	err := r.db.GetContext(ctx, &style, `
		SELECT focus_style FROM day_plan_focus_styles WHERE user_id = $1`, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return DefaultFocusStyle, nil
	}
	if err != nil {
		return "", commonhelpers.WrapDBErr("day_plan_focus_styles", "get", err)
	}
	return style, nil
}

// SaveFocusStyle upserts the user's focus style, replacing any earlier one,
// and returns what is stored.
func (r *Repository) SaveFocusStyle(ctx context.Context, userID uuid.UUID, style FocusStyle) (FocusStyle, error) {
	var saved FocusStyle
	if err := r.db.GetContext(ctx, &saved, `
		INSERT INTO day_plan_focus_styles (user_id, focus_style) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET focus_style = EXCLUDED.focus_style
		RETURNING focus_style`,
		userID, style); err != nil {
		return "", commonhelpers.WrapDBErr("day_plan_focus_styles", "save", err)
	}
	return saved, nil
}
