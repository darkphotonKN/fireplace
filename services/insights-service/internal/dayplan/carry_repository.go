package dayplan

import (
	"context"
	"database/sql"
	"errors"
	"time"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
)

// CarryForward copies the user's latest stored plan of kind dated before
// key's date to key, in one transaction (FS-KK5FT R9–R14, §Change R51):
//
//   - The source is the user's row of kind on the plan with the latest
//     plan_date before key's, however old (S19). None: nothing is written.
//   - The key's row is inserted with the source's source, generated_at and
//     plan_state_hash, a new draw_id, free_draw_used false and tick_version 0
//     (R10), doing nothing when the key already holds a row of kind. Only the
//     transaction whose insert landed goes on, so of concurrent carries,
//     draws or first adds of one key exactly one stores its row, and the
//     carry happens at most once per key and kind (R13).
//   - Every entry of the source's current draw is copied under the new draw
//     verbatim, with a fresh id (R11, S6).
//   - With ticks (the full carry), the source date's day ticks on the copied
//     entries' items are copied to key's date through the copy's entries,
//     marked carried, keeping any tick key's date already holds for the item
//     (R12). When any lands, the key's other row's tick_version moves, as a
//     tick's does, so a redraw in flight on it loses (R14). That row is
//     locked before the ticks are written, the order Tick takes them in.
//     Without ticks (the keep carry), none of this happens: no lock, no day
//     tick and no tick_version move.
//
// carried is false when nothing was written: no source, or the key taken.
func (r *Repository) CarryForward(ctx context.Context, key guided.DayKey, kind Kind, ticks bool) (bool, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "begin", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after Commit

	date := key.Date.Format(guided.DateLayout)
	var src struct {
		PlanDate      time.Time `db:"plan_date"`
		DrawID        uuid.UUID `db:"draw_id"`
		Source        string    `db:"source"`
		GeneratedAt   time.Time `db:"generated_at"`
		PlanStateHash string    `db:"plan_state_hash"`
	}
	err = tx.GetContext(ctx, &src, `
		SELECT plan_date, draw_id, source, generated_at, plan_state_hash
		FROM day_plans
		WHERE plan_id = $1 AND user_id = $2 AND kind = $3 AND plan_date < $4::date
		ORDER BY plan_date DESC LIMIT 1`,
		key.PlanID, key.UserID, string(kind), date)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "carry source", err)
	}

	var row struct {
		ID     uuid.UUID `db:"id"`
		DrawID uuid.UUID `db:"draw_id"`
	}
	err = tx.GetContext(ctx, &row, `
		INSERT INTO day_plans (plan_id, user_id, plan_date, kind, draw_id, source, generated_at, plan_state_hash, free_draw_used)
		VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, false)
		ON CONFLICT ON CONSTRAINT day_plans_key DO NOTHING
		RETURNING id, draw_id`,
		key.PlanID, key.UserID, date, string(kind), uuid.New(), src.Source, src.GeneratedAt, src.PlanStateHash)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "carry", err)
	}

	if _, err := tx.ExecContext(ctx, `
		INSERT INTO day_plan_entries
			(id, day_plan_id, draw_id, position, group_position, group_label, kind, item_id, parent_item_id, text, reason, minutes, revision)
		SELECT gen_random_uuid(), $1, $2, position, group_position, group_label, kind, item_id, parent_item_id, text, reason, minutes, revision
		FROM day_plan_entries WHERE draw_id = $3
		ORDER BY position`,
		row.ID, row.DrawID, src.DrawID); err != nil {
		return false, commonhelpers.WrapDBErr("day_plan_entries", "carry", err)
	}

	if ticks {
		if err := carryTicks(ctx, tx, key, kind, src.PlanDate, row.DrawID); err != nil {
			return false, err
		}
	}
	if err := tx.Commit(); err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "commit", err)
	}
	return true, nil
}

// carryTicks is the full carry's tick copy inside CarryForward's transaction:
// the other row locked, srcDate's ticks on the copy's (draw's) items copied
// to key's date as carried, and the other row's tick_version moved when any
// landed (R12, R14).
func carryTicks(ctx context.Context, tx *sqlx.Tx, key guided.DayKey, kind Kind, srcDate time.Time, draw uuid.UUID) error {
	date := key.Date.Format(guided.DateLayout)
	if _, err := tx.ExecContext(ctx, `
		SELECT 1 FROM day_plans
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind <> $4
		FOR UPDATE`,
		key.PlanID, key.UserID, date, string(kind)); err != nil {
		return commonhelpers.WrapDBErr("day_plans", "lock other", err)
	}
	res, err := tx.ExecContext(ctx, `
		INSERT INTO day_ticks (user_id, plan_id, item_id, plan_date, entry_id, carried)
		SELECT t.user_id, t.plan_id, t.item_id, $4::date, e.id, true
		FROM day_ticks t JOIN day_plan_entries e ON e.draw_id = $5 AND e.item_id = t.item_id
		WHERE t.user_id = $1 AND t.plan_id = $2 AND t.plan_date = $3::date
		ORDER BY t.item_id
		ON CONFLICT ON CONSTRAINT day_ticks_key DO NOTHING`,
		key.UserID, key.PlanID, srcDate.Format(guided.DateLayout), date, draw)
	if err != nil {
		return commonhelpers.WrapDBErr("day_ticks", "carry", err)
	}
	ticked, err := res.RowsAffected()
	if err != nil {
		return commonhelpers.WrapDBErr("day_ticks", "carry", err)
	}
	if ticked > 0 {
		if _, err := tx.ExecContext(ctx, `
			UPDATE day_plans SET tick_version = tick_version + 1
			WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind <> $4`,
			key.PlanID, key.UserID, date, string(kind)); err != nil {
			return commonhelpers.WrapDBErr("day_plans", "tick version", err)
		}
	}
	return nil
}
