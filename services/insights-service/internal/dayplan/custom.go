package dayplan

import (
	"context"
	"errors"
	"fmt"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// The custom day plan (FS-QVWTD): the user's own day plan for a key, beside
// the generated one, built an item at a time from the plan's pickable items.
// Nothing here draws: no model call, no rules draw, no refresh counter, no
// ledger, no day plan setting, and the generated plan's stored draw is never
// read or written (R15, ADR-0019). Order my day (order.go) is the custom
// plan's one model call, made only when the user presses it. Only the read reads the daily reset, to
// decide a carry forward (FS-KK5FT B1).

var (
	// ErrCustomDayPlanFull: the custom day plan already holds
	// MaxCustomEntries entries (FS-QVWTD R9, D4).
	ErrCustomDayPlanFull = errors.New("dayplan: custom day plan full")
	// ErrItemNotPickable: the item may not be added to a custom day plan: not
	// a non-archived, long-term task of the plan, done or not (FS-QVWTD R16,
	// §Change: My day keeps its own state).
	ErrItemNotPickable = errors.New("dayplan: item not pickable")
)

// CustomStore persists custom day plans, at most one per key, beside the
// generated one (FS-QVWTD R1, R3).
type CustomStore interface {
	// FindCustom returns the stored custom plan for key, its entries in order
	// with their day ticks; ok is false when nothing was ever added.
	FindCustom(ctx context.Context, key guided.DayKey) (p CustomDayPlan, ok bool, err error)
	// AddCustomEntry appends e to key's custom plan in one step, creating the
	// plan on the first add, and returns the plan. Adds of one key are
	// serialized: an item already in the plan returns it unchanged; a full
	// plan refuses with ErrCustomDayPlanFull and writes nothing (R9, R11).
	AddCustomEntry(ctx context.Context, key guided.DayKey, e Entry) (CustomDayPlan, error)
	// FindCustomByEntry returns the key of the user's custom plan holding
	// entry entryID; ok is false when none does.
	FindCustomByEntry(ctx context.Context, entryID, userID uuid.UUID) (key guided.DayKey, ok bool, err error)
	// RemoveCustomEntry deletes entry entryID from key's custom plan and
	// closes the gap, in one step; removed is false when the plan does not
	// hold it. Day ticks are not touched (R12).
	RemoveCustomEntry(ctx context.Context, key guided.DayKey, entryID uuid.UUID) (removed bool, err error)

	// SpendOrder spends one of key's MaxOrders Order my day presses in one
	// conditional step, so concurrent spends never pass the cap; at the cap,
	// or with no custom plan stored, it is ErrOrderLimitReached (FS-BQ6GA
	// R12). ReturnOrder gives one back, never below none.
	SpendOrder(ctx context.Context, key guided.DayKey) error
	ReturnOrder(ctx context.Context, key guided.DayKey) error
	// ApplyOrder stores o as key's custom plan's order in one step holding
	// the plan's lock, against its entries as they then stand (FS-BQ6GA R7):
	// o.First's entries still there, in their relative order; then o.Ordered's
	// still there, in its order, each with its why as reason and its skip
	// cleared (R21); then any other entry (added since the order read the
	// plan), in its relative order. Positions are rewritten dense from 0; the
	// others' reasons and skips are untouched. An Order with a blank why is
	// refused and nothing is written (Order.validate).
	ApplyOrder(ctx context.Context, key guided.DayKey, o Order) error
}

// GetCustomDayPlan returns the caller's custom plan for (plan, date): planned
// with its entries in order, or not_planned with none when nothing was ever
// added for the date (FS-QVWTD R14). A key with no custom plan first carries
// the latest earlier one forward when the caller's daily reset allows it: off,
// or on with keep to-dos (FS-KK5FT B1, R8, §Change R50; see carry.go). date is
// YYYY-MM-DD within the date rule (D9); a plan the caller cannot access is
// NotFound from plan-service.
func (s *Service) GetCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (CustomDayPlan, error) {
	key, profile, err := s.customKey(ctx, planID, userID, date)
	if err != nil {
		return CustomDayPlan{}, err
	}
	p, ok, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: load custom: %w", err)
	}
	if !ok {
		if p, ok, err = s.findCarriedCustom(ctx, key); err != nil {
			return CustomDayPlan{}, err
		}
	}
	if !ok {
		p = CustomDayPlan{Key: key}
	}
	return s.presentCustom(ctx, p, profile.learning())
}

// customKey is the key of a custom plan read, add or remove: the date rule first,
// then plan access through plan-service as the caller (D9).
func (s *Service) customKey(ctx context.Context, planID, userID uuid.UUID, date string) (guided.DayKey, PlanProfile, error) {
	key, err := guided.NewDayKey(planID, userID, date, s.now())
	if err != nil {
		return guided.DayKey{}, PlanProfile{}, err
	}
	profile, err := s.plans.GetPlanProfile(ctx, planID, userID)
	if err != nil {
		return guided.DayKey{}, PlanProfile{}, fmt.Errorf("dayplan: read plan: %w", err)
	}
	return key, profile, nil
}

// presentCustom fills what is derived rather than stored: revisionsEnabled
// on a learning plan's entries, as the generated plan's (R14, FS-02JBZ R49),
// ordersRemaining on a key with no custom plan (every order left, FS-BQ6GA
// R14; a stored plan's comes from its row), and entries never nil.
func (s *Service) presentCustom(ctx context.Context, p CustomDayPlan, learning bool) (CustomDayPlan, error) {
	if p.Entries == nil {
		p.Entries = []Entry{}
	}
	if !p.Planned {
		p.OrdersRemaining = MaxOrders
	}
	if !learning || len(p.Entries) == 0 {
		return p, nil
	}
	off, err := s.revisions.RevisionsOff(ctx, p.Key.PlanID, p.Key.UserID)
	if err != nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: revisions switches: %w", err)
	}
	p.Entries = withSwitches(p.Entries, off)
	return p, nil
}

// AddCustomDayPlanEntry adds item to the caller's custom plan for (plan,
// date), creating the plan on the first add, and returns the plan (FS-QVWTD
// R9). In order: the date rule and plan access (D9); an item already in the
// plan returns it unchanged (R5, S7); an item that is not pickable is
// ErrItemNotPickable (R16); a full plan is ErrCustomDayPlanFull (D4).
//
// The entry's text is the item's description now and its parent the item's
// parent; on a learning plan, revision N due for the date is stamped on it
// and kept, as a generated entry keeps the stamp it was drawn with (R10, S5).
func (s *Service) AddCustomDayPlanEntry(ctx context.Context, planID, userID uuid.UUID, date string, itemID uuid.UUID) (CustomDayPlan, error) {
	key, profile, err := s.customKey(ctx, planID, userID, date)
	if err != nil {
		return CustomDayPlan{}, err
	}
	stored, _, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: load custom: %w", err)
	}
	if _, in := findItemEntry(stored.Entries, itemID); in {
		return s.presentCustom(ctx, stored, profile.learning())
	}
	items, err := s.plans.ListPlanItems(ctx, planID, userID)
	if err != nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: read plan items: %w", err)
	}
	it, ok := findPickable(items, itemID)
	if !ok {
		return CustomDayPlan{}, fmt.Errorf("%w: %s", ErrItemNotPickable, itemID)
	}
	due, err := s.dueRevisions(ctx, key, profile, guided.NewPlanTree(items))
	if err != nil {
		return CustomDayPlan{}, err
	}
	id := it.ID
	added := []Group{{Entries: []Entry{{
		ID: uuid.New(), Kind: EntryExistingItem, ItemID: &id, ParentItemID: it.ParentID, Text: entryText(it.Description),
	}}}}
	stampRevisions(added, due)
	p, err := s.custom.AddCustomEntry(ctx, key, added[0].Entries[0])
	if err != nil {
		return CustomDayPlan{}, fmt.Errorf("dayplan: add custom entry: %w", err)
	}
	return s.presentCustom(ctx, p, profile.learning())
}

// RemoveCustomDayPlanEntry deletes entry entryID from the caller's custom
// plan and closes the gap it leaves (FS-QVWTD R12). The day tick on its item,
// the revision ladder and the revisions switch are left as they are (D7,
// S15), and an emptied plan stays planned for its date (S3). The date rule
// applies to the entry's plan date, and plan access is checked as the caller.
// An entry that is not in a custom plan of the caller (unknown, removed,
// another user's, or a generated plan's) is ErrEntryNotFound (S6).
func (s *Service) RemoveCustomDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	key, ok, err := s.custom.FindCustomByEntry(ctx, entryID, userID)
	if err != nil {
		return fmt.Errorf("dayplan: load custom entry: %w", err)
	}
	if !ok {
		return fmt.Errorf("%w: %s", ErrEntryNotFound, entryID)
	}
	if _, _, err := s.customKey(ctx, key.PlanID, userID, key.Date.Format(guided.DateLayout)); err != nil {
		return err
	}
	removed, err := s.custom.RemoveCustomEntry(ctx, key, entryID)
	if err != nil {
		return fmt.Errorf("dayplan: remove custom entry: %w", err)
	}
	if !removed {
		return fmt.Errorf("%w: %s", ErrEntryNotFound, entryID)
	}
	return nil
}

// pickable reports whether it may be added to a custom plan: an item of the
// plan tree, so a non-archived, long-term task, top-level or child, done or
// not (FS-QVWTD R16, §Change: My day keeps its own state). A custom entry is a
// snapshot with its own day tick, so the item's done does not bar it.
func pickable(it guided.PlanItem) bool {
	return it.InPlanTree()
}

// findPickable is the item of items with id, when it is pickable. An id not
// among them (unknown, deleted, another plan's) is not.
func findPickable(items []guided.PlanItem, id uuid.UUID) (guided.PlanItem, bool) {
	for _, it := range items {
		if it.ID == id {
			return it, pickable(it)
		}
	}
	return guided.PlanItem{}, false
}
