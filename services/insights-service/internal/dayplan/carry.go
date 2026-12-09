package dayplan

import (
	"context"
	"fmt"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
)

// Carry forward (FS-KK5FT R8–R19, §Change R50–R55): a read of a key with no
// plan of its kind copies the kind's latest earlier stored day plan to the
// key and serves the copy, when the caller's daily reset allows it:
//
//   - reset off: the full carry, entries and day ticks (R8–R14), whatever
//     keep holds (C4);
//   - reset on, keep on: the keep carry, entries only, so progress resets
//     (R50–R52);
//   - reset on, keep off: no carry.
//
// It is a copy, not a draw: no model call, no rules draw, no ledger row, no
// refresh spent and no plan-service read. Only GetDayPlan (generated) and
// GetCustomDayPlan (custom) carry; every write and both setting saves never
// do (R16, R53).
//
// The copy, the carried plan, is an ordinary stored plan of its key from
// then on (R17, R54): its entries get fresh ids, so a tick through one finds
// it and not its source (S6); its row keeps the source's source, draw time
// and plan-state hash, with a new draw id and the free draw unused (R10). A
// full carry's day ticks are marked carried and never move the revision
// ladder (R20–R22); a keep carry writes none, so a tick on its entries is an
// ordinary one (R52).

// carry is which carry a read makes.
type carry int

const (
	carryNone carry = iota // reset on, keep off
	carryFull              // reset off: entries and ticks
	carryKeep              // reset on, keep on: entries only
)

// carries answers which carry a read of key makes, from the caller's stored
// daily reset for the plan (R8, R50). Nothing the client sends decides it.
func (s *Service) carries(ctx context.Context, key guided.DayKey) (carry, error) {
	r, err := s.resets.DayPlanReset(ctx, key.PlanID, key.UserID)
	if err != nil {
		return carryNone, fmt.Errorf("dayplan: reset: %w", err)
	}
	switch {
	case !r.Enabled:
		return carryFull, nil
	case r.Keep:
		return carryKeep, nil
	default:
		return carryNone, nil
	}
}

// carryForward makes the carry the caller's reset allows for key's kind, if
// any; allowed is false when it allows none.
func (s *Service) carryForward(ctx context.Context, key guided.DayKey, kind Kind) (allowed bool, err error) {
	c, err := s.carries(ctx, key)
	if err != nil || c == carryNone {
		return false, err
	}
	if _, err := s.store.CarryForward(ctx, key, kind, c == carryFull); err != nil {
		return false, fmt.Errorf("dayplan: carry forward: %w", err)
	}
	return true, nil
}

// findCarried is GetDayPlan's read of a key with no generated plan: the carry
// the reset allows, then whatever the key then serves, which is the copy, or
// the plan a concurrent read, draw or tick stored first (R13); ok is false
// when nothing is stored, no carry is allowed or nothing earlier to carry.
func (s *Service) findCarried(ctx context.Context, key guided.DayKey) (DayPlan, bool, error) {
	if allowed, err := s.carryForward(ctx, key, KindGenerated); err != nil || !allowed {
		return DayPlan{}, false, err
	}
	p, ok, err := s.store.Find(ctx, key)
	if err != nil {
		return DayPlan{}, false, fmt.Errorf("dayplan: load: %w", err)
	}
	return p, ok, nil
}

// findCarriedCustom is findCarried for GetCustomDayPlan's custom kind.
func (s *Service) findCarriedCustom(ctx context.Context, key guided.DayKey) (CustomDayPlan, bool, error) {
	if allowed, err := s.carryForward(ctx, key, KindCustom); err != nil || !allowed {
		return CustomDayPlan{}, false, err
	}
	p, ok, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return CustomDayPlan{}, false, fmt.Errorf("dayplan: load custom: %w", err)
	}
	return p, ok, nil
}
