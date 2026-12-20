package dayplan

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	commonhelpers "github.com/darkphotonKN/fireplace/common/utils"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// customGroupLabel is the one group label every custom entry is stored under
// (FS-QVWTD S13): day_plan_entries requires one, and it is never served.
const customGroupLabel = "custom"

// FindCustom returns the stored custom plan for key, its entries in order,
// each with the day tick on its item for the key (FS-QVWTD R14), and its
// orders left from the row's orders_used (FS-BQ6GA R14); ok is false when
// nothing was ever added for the key.
func (r *Repository) FindCustom(ctx context.Context, key guided.DayKey) (CustomDayPlan, bool, error) {
	row, entries, ok, err := r.find(ctx, key, KindCustom)
	if !ok || err != nil {
		return CustomDayPlan{}, ok, err
	}
	return row.customDayPlan(entries), true, nil
}

func (row planRow) customDayPlan(entries []entryRow) CustomDayPlan {
	p := CustomDayPlan{Key: row.key(), Planned: true, DrawID: row.DrawID, Entries: []Entry{}, OrdersRemaining: MaxOrders - row.OrdersUsed}
	for _, g := range toGroups(entries) {
		p.Entries = append(p.Entries, g.Entries...)
	}
	return p
}

// AddCustomEntry appends e to key's custom plan in one transaction and returns
// the plan it then is (FS-QVWTD R9, R11). The key's first add creates the
// plan: one row, kind and source custom, with a draw id minted here and kept
// for the plan's life (R3). Every add then holds the custom row's lock, so
// adds of one key run one after the other: an item already in the plan
// returns it unchanged, before the cap (R5, S7); a plan at MaxCustomEntries
// refuses with ErrCustomDayPlanFull and nothing is written, a first add's row
// included; otherwise e goes in at the next position, with no reason, no
// minutes and the fixed group (R4).
func (r *Repository) AddCustomEntry(ctx context.Context, key guided.DayKey, e Entry) (CustomDayPlan, error) {
	if e.ItemID == nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: a custom entry needs an item")
	}
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plans", "begin", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after Commit

	date := key.Date.Format(guided.DateLayout)
	// A concurrent first add blocks on the key's unique index until the
	// other commits, then does nothing; the locking read below then sees the
	// committed row.
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO day_plans (plan_id, user_id, plan_date, kind, draw_id, source, generated_at, plan_state_hash)
		VALUES ($1, $2, $3::date, 'custom', $4, 'custom', NOW(), '')
		ON CONFLICT ON CONSTRAINT day_plans_key DO NOTHING`,
		key.PlanID, key.UserID, date, uuid.New()); err != nil {
		return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plans", "create custom", err)
	}
	var row struct {
		ID     uuid.UUID `db:"id"`
		DrawID uuid.UUID `db:"draw_id"`
	}
	if err := tx.GetContext(ctx, &row, `
		SELECT id, draw_id FROM day_plans
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind = 'custom'
		FOR UPDATE`, key.PlanID, key.UserID, date); err != nil {
		return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plans", "lock custom", err)
	}

	var held struct {
		Count int  `db:"count"`
		Has   bool `db:"has"`
	}
	if err := tx.GetContext(ctx, &held, `
		SELECT count(*) AS count, COALESCE(bool_or(item_id = $2), false) AS has
		FROM day_plan_entries WHERE draw_id = $1`, row.DrawID, *e.ItemID); err != nil {
		return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plan_entries", "count custom", err)
	}
	if !held.Has {
		if held.Count >= MaxCustomEntries {
			return CustomDayPlan{}, fmt.Errorf("%w: %d entries", ErrCustomDayPlanFull, held.Count)
		}
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO day_plan_entries
				(id, day_plan_id, draw_id, position, group_position, group_label, kind, item_id, parent_item_id, text, reason, minutes, revision)
			VALUES ($1, $2, $3, $4, 0, $5, 'existing_item', $6, $7, $8, NULL, NULL, $9)`,
			e.ID, row.ID, row.DrawID, held.Count, customGroupLabel, e.ItemID, e.ParentItemID, e.Text, e.Revision,
		); err != nil {
			return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plan_entries", "insert custom", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return CustomDayPlan{}, commonhelpers.WrapDBErr("day_plans", "commit", err)
	}
	p, ok, err := r.FindCustom(ctx, key)
	if err != nil {
		return CustomDayPlan{}, err
	}
	if !ok {
		return CustomDayPlan{}, fmt.Errorf("dayplan: custom plan for %s on %s added to but not stored", key.PlanID, date)
	}
	return p, nil
}

// FindCustomByEntry returns the key of the user's custom plan holding entry
// entryID; ok is false when no custom plan of the user holds it (unknown,
// removed, another user's, or a generated plan's entry).
func (r *Repository) FindCustomByEntry(ctx context.Context, entryID, userID uuid.UUID) (guided.DayKey, bool, error) {
	var row planRow
	err := r.db.GetContext(ctx, &row, `
		SELECT p.plan_id, p.user_id, p.plan_date
		FROM day_plan_entries e JOIN day_plans p ON p.draw_id = e.draw_id
		WHERE e.id = $1 AND p.user_id = $2 AND p.kind = 'custom'`, entryID, userID)
	if errors.Is(err, sql.ErrNoRows) {
		return guided.DayKey{}, false, nil
	}
	if err != nil {
		return guided.DayKey{}, false, commonhelpers.WrapDBErr("day_plan_entries", "find custom by id", err)
	}
	return row.key(), true, nil
}

// RemoveCustomEntry deletes entry entryID from key's custom plan and moves
// every later entry up one, in one transaction holding the custom row's lock
// (FS-QVWTD R4, R12); removed is false when the plan does not hold it. The
// plan's row stays, emptied or not (S3), and day ticks are not touched (D7).
func (r *Repository) RemoveCustomEntry(ctx context.Context, key guided.DayKey, entryID uuid.UUID) (bool, error) {
	return r.removeEntry(ctx, key, KindCustom, entryID)
}

// RemoveEntry deletes entry entryID from the draw key's generated plan
// serves and moves every later entry up one, in one transaction holding the
// generated row's lock (FS-9UZD3 R12), as RemoveCustomEntry does for the
// custom plan; removed is false when that draw does not hold it (a custom
// entry, or one only in a replaced draw). The row, its draw id and its tick
// version stay, and day ticks are not touched.
func (r *Repository) RemoveEntry(ctx context.Context, key guided.DayKey, entryID uuid.UUID) (bool, error) {
	return r.removeEntry(ctx, key, KindGenerated, entryID)
}

// removeEntry deletes entry entryID from the draw key's row of kind serves
// and closes the gap, holding that row's lock (FOR UPDATE), so it runs one
// after the other with the row's adds, orders, saves and ticks. Read under
// the lock, the draw is the current one: a redraw that committed first has
// replaced it, and the entry is then not found. removed is false when there
// is no row of kind or its draw does not hold the entry.
func (r *Repository) removeEntry(ctx context.Context, key guided.DayKey, kind Kind, entryID uuid.UUID) (bool, error) {
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "begin", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after Commit

	var drawID uuid.UUID
	err = tx.GetContext(ctx, &drawID, `
		SELECT draw_id FROM day_plans
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind = $4
		FOR UPDATE`, key.PlanID, key.UserID, key.Date.Format(guided.DateLayout), string(kind))
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "lock "+string(kind), err)
	}
	removed, err := removeAndClose(ctx, tx, drawID, entryID)
	if err != nil || !removed {
		return false, err
	}
	if err := tx.Commit(); err != nil {
		return false, commonhelpers.WrapDBErr("day_plans", "commit", err)
	}
	return true, nil
}

// removeAndClose deletes the entry from the draw and closes the gap it
// leaves. The shift is one UPDATE: the draw's unique position is deferrable,
// so it is checked once the statement has moved every row. A generated
// entry's group position is left as it is: the read starts a group wherever
// that changes, so a group whose last entry went is simply not read.
func removeAndClose(ctx context.Context, tx *sqlx.Tx, drawID, entryID uuid.UUID) (bool, error) {
	var position int
	err := tx.GetContext(ctx, &position, `
		DELETE FROM day_plan_entries WHERE draw_id = $1 AND id = $2 RETURNING position`, drawID, entryID)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, commonhelpers.WrapDBErr("day_plan_entries", "delete", err)
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE day_plan_entries SET position = position - 1
		WHERE draw_id = $1 AND position > $2`, drawID, position); err != nil {
		return false, commonhelpers.WrapDBErr("day_plan_entries", "close gap", err)
	}
	return true, nil
}

// SpendOrder spends one Order my day press on key's custom row: one
// conditional UPDATE, so concurrent spends serialize on the row and never pass
// MaxOrders (FS-BQ6GA R12). No row updated (at the cap, or no custom row) is
// ErrOrderLimitReached. A caller that hangs up after the UPDATE commits but
// before its result arrives sees an error and gives nothing back: that window
// can lose at most one order, and the cap still holds.
func (r *Repository) SpendOrder(ctx context.Context, key guided.DayKey) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE day_plans SET orders_used = orders_used + 1
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind = 'custom' AND orders_used < $4`,
		key.PlanID, key.UserID, key.Date.Format(guided.DateLayout), MaxOrders)
	if err != nil {
		return commonhelpers.WrapDBErr("day_plans", "spend order", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return commonhelpers.WrapDBErr("day_plans", "spend order", err)
	}
	if n == 0 {
		return fmt.Errorf("%w: %d spent", ErrOrderLimitReached, MaxOrders)
	}
	return nil
}

// ReturnOrder gives back one Order my day press on key's custom row, never
// below none (FS-BQ6GA R12).
func (r *Repository) ReturnOrder(ctx context.Context, key guided.DayKey) error {
	if _, err := r.db.ExecContext(ctx, `
		UPDATE day_plans SET orders_used = orders_used - 1
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind = 'custom' AND orders_used > 0`,
		key.PlanID, key.UserID, key.Date.Format(guided.DateLayout)); err != nil {
		return commonhelpers.WrapDBErr("day_plans", "return order", err)
	}
	return nil
}

// ApplyOrder stores o as key's custom plan's order in one transaction holding
// the custom row's lock (FOR UPDATE, as adds and removes hold it), against the
// entries as they stand then (FS-BQ6GA R7): o.First's, then o.Ordered's with
// their whys and their skips cleared (R21), then the rest (added since the
// order read the plan), each part in its order. An entry removed since is
// simply absent. The positions are rewritten in one UPDATE, so the draw's
// unique position, checked when the statement ends, sees only the dense
// result. An Order with a blank why is refused before anything is written.
func (r *Repository) ApplyOrder(ctx context.Context, key guided.DayKey, o Order) error {
	if err := o.validate(); err != nil {
		return err
	}
	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return commonhelpers.WrapDBErr("day_plans", "begin", err)
	}
	defer tx.Rollback() //nolint:errcheck // no-op after Commit

	var drawID uuid.UUID
	if err := tx.GetContext(ctx, &drawID, `
		SELECT draw_id FROM day_plans
		WHERE plan_id = $1 AND user_id = $2 AND plan_date = $3::date AND kind = 'custom'
		FOR UPDATE`, key.PlanID, key.UserID, key.Date.Format(guided.DateLayout)); err != nil {
		return commonhelpers.WrapDBErr("day_plans", "lock custom", err)
	}
	var current []uuid.UUID
	if err := tx.SelectContext(ctx, &current, `
		SELECT id FROM day_plan_entries WHERE draw_id = $1 ORDER BY position`, drawID); err != nil {
		return commonhelpers.WrapDBErr("day_plan_entries", "list custom", err)
	}
	ids, whys := o.sequence(current)
	strIDs := make([]string, len(ids))
	for i, id := range ids {
		strIDs[i] = id.String()
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE day_plan_entries e
		SET position   = o.n - 1,
		    reason     = CASE WHEN o.why = '' THEN e.reason ELSE o.why END,
		    skipped_at = CASE WHEN o.why = '' THEN e.skipped_at ELSE NULL END
		FROM unnest($2::uuid[], $3::text[]) WITH ORDINALITY AS o(id, why, n)
		WHERE e.draw_id = $1 AND e.id = o.id`,
		drawID, pq.Array(strIDs), pq.Array(whys)); err != nil {
		return commonhelpers.WrapDBErr("day_plan_entries", "apply order", err)
	}
	if err := tx.Commit(); err != nil {
		return commonhelpers.WrapDBErr("day_plans", "commit", err)
	}
	return nil
}
