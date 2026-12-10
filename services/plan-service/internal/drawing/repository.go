package drawing

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/darkphotonKN/fireplace/services/plan-service/internal/itemtype"
	"github.com/jmoiron/sqlx"
)

type repository struct {
	db *sqlx.DB
}

func NewRepository(db *sqlx.DB) *repository {
	return &repository{db: db}
}

func wrapDBErr(op string, err error) error {
	return commonhelpers.WrapDBErr("drawing repo", op, err)
}

// liveDrawing joins a drawing's row to its item and keeps it only when the
// item is in the plan ($2), is a drawing and isn't archived, so anything else
// is no row, the same as a missing item (R39). $1 is the item id.
const liveDrawing = `
	FROM plan_drawings d
	JOIN checklist_items i ON i.id = d.item_id
	WHERE d.item_id = $1 AND i.plan_id = $2
	  AND i.type = '` + itemtype.Drawing + `' AND i.archived IS NOT TRUE`

// Create inserts the item and its document in one transaction (R38). The
// plan row is held FOR KEY SHARE so it can't be deleted under the insert. The
// item is placed last: MAX(sequence)+1 over the plan's top-level long-term
// items (D19 Q1), not the table-wide count item create uses, which after hard
// deletes can land a new item before older ones. Two drawings created in one
// plan at the same instant can share a number; the item lists' total order
// (created_at, id) breaks the tie.
func (r *repository) Create(ctx context.Context, in CreateInput) (*Created, error) {
	var item Item
	err := commonhelpers.ExecTx(ctx, r.db, func(tx *sqlx.Tx) error {
		var one int
		if err := tx.GetContext(ctx, &one, `SELECT 1 FROM plans WHERE id = $1 FOR KEY SHARE`, in.PlanID); err != nil {
			return wrapDBErr("lock plan "+in.PlanID.String(), err)
		}
		if err := tx.GetContext(ctx, &item, `
			INSERT INTO checklist_items (plan_id, description, done, sequence, scope, type)
			SELECT $1, $2, false, COALESCE(MAX(sequence), 0) + 1, 'longterm', '`+itemtype.Drawing+`'
			FROM checklist_items
			WHERE plan_id = $1 AND parent_id IS NULL AND scope = 'longterm'
			RETURNING id, plan_id, description, done, sequence, scope, type,
			          COALESCE(archived, false) AS archived, created_at, updated_at`,
			in.PlanID, in.Title); err != nil {
			return wrapDBErr("insert drawing item", err)
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO plan_drawings (item_id, document, thumbnail, thumbnail_type, version)
			VALUES ($1, $2, $3, $4, 1)`,
			item.ID, in.Document, in.Thumbnail.Image, in.Thumbnail.ContentType); err != nil {
			return wrapDBErr("insert drawing document", err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &Created{Item: &item, Version: 1}, nil
}

// Get answers ref's document with the item's updated_at (R39, G18).
func (r *repository) Get(ctx context.Context, ref Ref) (*Document, error) {
	var doc Document
	if err := r.db.GetContext(ctx, &doc,
		`SELECT d.item_id, d.document, d.version, i.updated_at`+liveDrawing,
		ref.ItemID, ref.PlanID); err != nil {
		return nil, wrapDBErr("get drawing "+ref.ItemID.String(), err)
	}
	return &doc, nil
}

// GetThumbnail answers ref's thumbnail and version, never its document (R41).
func (r *repository) GetThumbnail(ctx context.Context, ref Ref) (*StoredThumbnail, error) {
	var row struct {
		Image       []byte `db:"thumbnail"`
		ContentType string `db:"thumbnail_type"`
		Version     int64  `db:"version"`
	}
	if err := r.db.GetContext(ctx, &row,
		`SELECT d.thumbnail, d.thumbnail_type, d.version`+liveDrawing,
		ref.ItemID, ref.PlanID); err != nil {
		return nil, wrapDBErr("get drawing thumbnail "+ref.ItemID.String(), err)
	}
	return &StoredThumbnail{Thumbnail: Thumbnail{Image: row.Image, ContentType: row.ContentType}, Version: row.Version}, nil
}

// Save writes in's document and thumbnail at version+1 when the stored
// version is in.ExpectedVersion, and bumps the item's updated_at, in one
// transaction (R40). The version compare and the write are the one UPDATE
// statement (R12): of two saves from the same version, the second waits on
// the first's row lock, then finds the version moved and writes nothing. The
// same document bytes at the expected version write nothing (R13); the
// comparison runs in the database, so the stored document is never read back.
//
// The liveness check holds the item's row FOR NO KEY UPDATE until commit.
// That takes the item's lock before the document's, the order deleting the
// item (or its plan) takes them through the cascade, so a save racing a
// delete waits instead of deadlocking; and a delete can't land between the
// check and the write, so a drawing deleted first is not found rather than a
// version conflict.
//
// The version and the no-op comparison are read by a second statement, once
// the lock is held. After a lock wait Postgres re-reads only the locked row,
// so reading them alongside the lock would keep the document's state from
// before the wait: a save queued behind another would answer a no-op at the
// old version instead of a conflict.
func (r *repository) Save(ctx context.Context, in SaveInput) (*Saved, error) {
	var saved Saved
	err := commonhelpers.ExecTx(ctx, r.db, func(tx *sqlx.Tx) error {
		var one int
		if err := tx.GetContext(ctx, &one,
			`SELECT 1`+liveDrawing+` FOR NO KEY UPDATE OF i`,
			in.ItemID, in.PlanID); err != nil {
			return wrapDBErr("get drawing "+in.ItemID.String(), err)
		}
		var cur struct {
			Saved
			Same bool `db:"same"`
		}
		if err := tx.GetContext(ctx, &cur,
			`SELECT d.version, i.updated_at, d.document = $3 AS same`+liveDrawing,
			in.ItemID, in.PlanID, in.Document); err != nil {
			return wrapDBErr("read drawing "+in.ItemID.String(), err)
		}
		if cur.Same && cur.Version == in.ExpectedVersion {
			saved = cur.Saved
			return nil
		}
		err := tx.GetContext(ctx, &saved.Version, `
			UPDATE plan_drawings
			SET document = $3, thumbnail = $4, thumbnail_type = $5, version = version + 1, updated_at = NOW()
			WHERE item_id = $1 AND version = $2
			RETURNING version`,
			in.ItemID, in.ExpectedVersion, in.Document, in.Thumbnail.Image, in.Thumbnail.ContentType)
		if errors.Is(err, sql.ErrNoRows) {
			return fmt.Errorf("drawing %s is not at version %d: %w", in.ItemID, in.ExpectedVersion, ErrVersionConflict)
		}
		if err != nil {
			return wrapDBErr("save drawing "+in.ItemID.String(), err)
		}
		if err := tx.GetContext(ctx, &saved.UpdatedAt,
			`UPDATE checklist_items SET updated_at = NOW() WHERE id = $1 RETURNING updated_at`,
			in.ItemID); err != nil {
			return wrapDBErr("bump drawing item "+in.ItemID.String(), err)
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &saved, nil
}

// compile-time check that the repository is what the service needs.
var _ Repository = (*repository)(nil)
