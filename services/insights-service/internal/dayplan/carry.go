package dayplan

import (
	"context"
	"fmt"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
)

// Carry forward (FS-KK5FT R8–R19): while the caller's daily reset is off, a
// read of a key with no plan of its kind copies the kind's latest earlier
// stored day plan to the key, entries and day ticks, and serves the copy. It
// is a copy, not a draw: no model call, no rules draw, no ledger row, no
// refresh spent and no plan-service read. Only GetDayPlan (generated) and
// GetCustomDayPlan (custom) carry; every write and both setting saves never
// do (R16).
//
// The copy, the carried plan, is an ordinary stored plan of its key from
// then on (R17): its entries get fresh ids, so a tick through one finds it
// and not its source (S6); its row keeps the source's source, draw time and
// plan-state hash, with a new draw id and the free draw unused (R10); its day
// ticks are marked carried and never move the revision ladder (R20–R22).

// carries reports whether a read of key may carry forward: the caller's
// stored daily reset for the plan is off (R8). Nothing the client sends
// decides it.
func (s *Service) carries(ctx context.Context, key guided.DayKey) (bool, error) {
	r, err := s.resets.DayPlanReset(ctx, key.PlanID, key.UserID)
	if err != nil {
		return false, fmt.Errorf("dayplan: reset: %w", err)
	}
	return !r.Enabled, nil
}

// findCarried is GetDayPlan's read of a key with no generated plan: with the
// reset off, the carry, then whatever the key then serves, which is the
// copy, or the plan a concurrent read, draw or tick stored first (R13); ok is
// false when nothing is stored, the reset on or nothing earlier to carry.
func (s *Service) findCarried(ctx context.Context, key guided.DayKey) (DayPlan, bool, error) {
	if off, err := s.carries(ctx, key); err != nil || !off {
		return DayPlan{}, false, err
	}
	if _, err := s.store.CarryForward(ctx, key, KindGenerated); err != nil {
		return DayPlan{}, false, fmt.Errorf("dayplan: carry forward: %w", err)
	}
	p, ok, err := s.store.Find(ctx, key)
	if err != nil {
		return DayPlan{}, false, fmt.Errorf("dayplan: load: %w", err)
	}
	return p, ok, nil
}

// findCarriedCustom is findCarried for GetCustomDayPlan's custom kind.
func (s *Service) findCarriedCustom(ctx context.Context, key guided.DayKey) (CustomDayPlan, bool, error) {
	if off, err := s.carries(ctx, key); err != nil || !off {
		return CustomDayPlan{}, false, err
	}
	if _, err := s.store.CarryForward(ctx, key, KindCustom); err != nil {
		return CustomDayPlan{}, false, fmt.Errorf("dayplan: carry forward: %w", err)
	}
	p, ok, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return CustomDayPlan{}, false, fmt.Errorf("dayplan: load custom: %w", err)
	}
	return p, ok, nil
}
