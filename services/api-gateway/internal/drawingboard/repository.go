package drawingboard

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// repository keeps one row per account in drawing_boards (FS-KP5R3 R14).
type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) Repository {
	return &repository{db: db}
}

const columns = `document, version, updated_at,
	linked_plan_id, linked_item_id, linked_copy_version, linked_board_version`

type row struct {
	Document           []byte        `db:"document"`
	Version            int64         `db:"version"`
	UpdatedAt          time.Time     `db:"updated_at"`
	LinkedPlanID       uuid.NullUUID `db:"linked_plan_id"`
	LinkedItemID       uuid.NullUUID `db:"linked_item_id"`
	LinkedCopyVersion  sql.NullInt64 `db:"linked_copy_version"`
	LinkedBoardVersion sql.NullInt64 `db:"linked_board_version"`
}

func (r row) board() Board {
	at := r.UpdatedAt
	b := Board{Document: r.Document, Version: r.Version, UpdatedAt: &at}
	// The table holds the link whole or not at all, so one column decides.
	if r.LinkedPlanID.Valid {
		b.Link = &Link{
			PlanID:       r.LinkedPlanID.UUID,
			ItemID:       r.LinkedItemID.UUID,
			CopyVersion:  r.LinkedCopyVersion.Int64,
			BoardVersion: r.LinkedBoardVersion.Int64,
		}
	}
	return b
}

func (r *repository) Get(ctx context.Context, userID uuid.UUID) (*Board, bool, error) {
	var got row
	err := r.db.GetContext(ctx, &got,
		`SELECT `+columns+` FROM drawing_boards WHERE user_id = $1`, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("drawingboard repo: get: %w", err)
	}
	b := got.board()
	return &b, true, nil
}

// Save is one atomic compare-and-set (R12, R13). From version 0 it inserts the
// row at version 1, unless one exists; otherwise it updates the row only where
// the stored version is still from and the document bytes differ, bumping the
// version and updated_at. The same document at the current version writes
// nothing and answers the row as stored (R13). The link is never touched. No
// row answered means the save was stale: ErrVersionConflict, nothing written.
// Each case is a single statement, so of two saves from one version exactly
// one wins.
func (r *repository) Save(ctx context.Context, userID uuid.UUID, document []byte, from int64) (Board, error) {
	const insert = `
		INSERT INTO drawing_boards (user_id, document, version) VALUES ($1, $2, 1)
		ON CONFLICT (user_id) DO NOTHING
		RETURNING ` + columns
	// The CTE's UPDATE writes only a changed document. The SELECT after it
	// reads the statement's snapshot, from before the UPDATE, so it answers
	// the row only when the UPDATE skipped it for holding the same document.
	const update = `
		WITH changed AS (
			UPDATE drawing_boards SET version = version + 1, updated_at = NOW(), document = $2
			WHERE user_id = $1 AND version = $3 AND document IS DISTINCT FROM $2
			RETURNING ` + columns + `
		)
		SELECT ` + columns + ` FROM changed
		UNION ALL
		SELECT ` + columns + ` FROM drawing_boards
		WHERE user_id = $1 AND version = $3 AND document = $2`

	var saved row
	var err error
	if from == 0 {
		err = r.db.GetContext(ctx, &saved, insert, userID, document)
	} else {
		err = r.db.GetContext(ctx, &saved, update, userID, document, from)
	}
	if errors.Is(err, sql.ErrNoRows) {
		return Board{}, ErrVersionConflict
	}
	if err != nil {
		return Board{}, fmt.Errorf("drawingboard repo: save: %w", err)
	}
	return saved.board(), nil
}

// Delete removes the account's board, document and link, if there is one (R17).
func (r *repository) Delete(ctx context.Context, userID uuid.UUID) error {
	if _, err := r.db.ExecContext(ctx, `DELETE FROM drawing_boards WHERE user_id = $1`, userID); err != nil {
		return fmt.Errorf("drawingboard repo: delete: %w", err)
	}
	return nil
}

// selectLink reads the link alone, never the up-to-2 MiB document (R75).
const selectLink = `SELECT linked_plan_id, linked_item_id, linked_copy_version, linked_board_version
	FROM drawing_boards WHERE user_id = $1`

func (r *repository) GetLink(ctx context.Context, userID uuid.UUID) (*Link, error) {
	var got row
	err := r.db.GetContext(ctx, &got, selectLink, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("drawingboard repo: get link: %w", err)
	}
	return got.board().Link, nil
}

// WriteLink sets the four link columns in one statement. With replacing nil
// it sets them whatever they held; otherwise only where the stored link is
// still replacing's copy at replacing's copy version. The document, version
// and updated_at are untouched. No row affected is ErrLinkNotWritten.
func (r *repository) WriteLink(ctx context.Context, userID uuid.UUID, link Link, replacing *Link) error {
	query := `UPDATE drawing_boards SET
		linked_plan_id = $2, linked_item_id = $3, linked_copy_version = $4, linked_board_version = $5
		WHERE user_id = $1`
	args := []any{userID, link.PlanID, link.ItemID, link.CopyVersion, link.BoardVersion}
	if replacing != nil {
		query += ` AND linked_plan_id = $6 AND linked_item_id = $7 AND linked_copy_version = $8`
		args = append(args, replacing.PlanID, replacing.ItemID, replacing.CopyVersion)
	}
	res, err := r.db.ExecContext(ctx, query, args...)
	if err != nil {
		return fmt.Errorf("drawingboard repo: write link: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("drawingboard repo: write link: %w", err)
	}
	if n == 0 {
		return ErrLinkNotWritten
	}
	return nil
}
