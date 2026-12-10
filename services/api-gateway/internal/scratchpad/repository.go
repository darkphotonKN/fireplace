package scratchpad

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// repository keeps one row per plan in plan_scratchpads (FS-7VZMC R19).
type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &repository{db: db}
}

type row struct {
	Text      string    `db:"text"`
	Version   int64     `db:"version"`
	UpdatedAt time.Time `db:"updated_at"`
}

func (r row) scratchpad() Scratchpad {
	at := r.UpdatedAt
	return Scratchpad{Text: r.Text, Version: r.Version, UpdatedAt: &at}
}

func (r *repository) Get(ctx context.Context, planID uuid.UUID) (*Scratchpad, bool, error) {
	var got row
	err := r.db.GetContext(ctx, &got,
		`SELECT text, version, updated_at FROM plan_scratchpads WHERE plan_id = $1`, planID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("scratchpad repo: get: %w", err)
	}
	pad := got.scratchpad()
	return &pad, true, nil
}

// Save is one atomic compare-and-set (R22, R23). From version 0 it inserts the
// row at version 1, unless one exists; otherwise it updates the row only where
// the stored version is still from, bumping it and updated_at unless the text
// is unchanged. No row affected means the save was stale: ErrVersionConflict,
// nothing written. Each case is a single statement, so of two saves from one
// version exactly one wins: the loser's INSERT hits the conflict, or its
// UPDATE re-checks the version after the winner commits.
func (r *repository) Save(ctx context.Context, planID uuid.UUID, text string, from int64) (Scratchpad, error) {
	const insert = `
		INSERT INTO plan_scratchpads (plan_id, text, version) VALUES ($1, $2, 1)
		ON CONFLICT (plan_id) DO NOTHING
		RETURNING text, version, updated_at`
	// In SET, text on the right is the old value, so the CASEs compare the
	// stored text with the sent one.
	const update = `
		UPDATE plan_scratchpads SET
			version    = CASE WHEN text = $2 THEN version    ELSE version + 1 END,
			updated_at = CASE WHEN text = $2 THEN updated_at ELSE NOW()      END,
			text       = $2
		WHERE plan_id = $1 AND version = $3
		RETURNING text, version, updated_at`

	var saved row
	var err error
	if from == 0 {
		err = r.db.GetContext(ctx, &saved, insert, planID, text)
	} else {
		err = r.db.GetContext(ctx, &saved, update, planID, text, from)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return Scratchpad{}, ErrVersionConflict
	}
	if err != nil {
		return Scratchpad{}, fmt.Errorf("scratchpad repo: save: %w", err)
	}
	return saved.scratchpad(), nil
}
