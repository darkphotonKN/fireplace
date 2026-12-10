package planlayout

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// repository keeps each user's layout as one JSONB document in plan_layouts
// (FS-QMRB1 R6).
type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &repository{db: db}
}

func (r *repository) Get(ctx context.Context, userID uuid.UUID) (*Layout, bool, error) {
	var raw []byte
	err := r.db.GetContext(ctx, &raw, `SELECT layout FROM plan_layouts WHERE user_id = $1`, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("planlayout repo: get: %w", err)
	}
	l, err := decodeLayout(raw)
	if err != nil {
		return nil, false, fmt.Errorf("planlayout repo: get: %w", err)
	}
	return &l, true, nil
}

// Upsert replaces the user's layout, last write wins (R11), and answers the
// document as stored.
func (r *repository) Upsert(ctx context.Context, userID uuid.UUID, l Layout) (Layout, error) {
	doc, err := json.Marshal(l)
	if err != nil {
		return Layout{}, fmt.Errorf("planlayout repo: upsert: encode: %w", err)
	}
	var raw []byte
	err = r.db.GetContext(ctx, &raw, `
		INSERT INTO plan_layouts (user_id, layout) VALUES ($1, $2)
		ON CONFLICT (user_id) DO UPDATE SET layout = EXCLUDED.layout
		RETURNING layout`, userID, doc)
	if err != nil {
		return Layout{}, fmt.Errorf("planlayout repo: upsert: %w", err)
	}
	stored, err := decodeLayout(raw)
	if err != nil {
		return Layout{}, fmt.Errorf("planlayout repo: upsert: %w", err)
	}
	return stored, nil
}

func decodeLayout(raw []byte) (Layout, error) {
	var l Layout
	if err := json.Unmarshal(raw, &l); err != nil {
		return Layout{}, fmt.Errorf("decode layout: %w", err)
	}
	return l, nil
}
