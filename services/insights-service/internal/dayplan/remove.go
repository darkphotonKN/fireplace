package dayplan

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// RemoveDayPlanEntry deletes entry entryID from the caller's current
// generated day plan and closes the gap it leaves (FS-9UZD3 R12), as
// RemoveCustomDayPlanEntry does for the custom plan. The plan stays planned,
// emptied or not, and a group left with no entries is no longer read, so it
// is not served.
//
// The entry is found as a tick finds it, through the caller's current draws,
// and the date rule applies to its plan date; plan access is then checked
// through plan-service as the caller (R13, ADR-0015). It refuses with
// ErrEntryNotFound for an entry that is not in the caller's current generated
// plan: unknown, another user's, a custom plan's (removed through
// RemoveCustomDayPlanEntry), or one a redraw replaced, also between the read
// and the write; and with guided.ErrDateOutOfRange outside the window.
//
// A remove writes nothing but the delete and the shift: no tick, no tick
// version, no ladder, no counter, no ledger and no model call. The day tick
// on the entry's item stays stored (FS-QVWTD D7).
func (s *Service) RemoveDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) error {
	p, _, err := s.findEntry(ctx, entryID, userID)
	if err != nil {
		return err
	}
	// FindByEntry reads a custom plan as a DayPlan with Source SourceCustom;
	// its entries are not this remove's.
	if p.Source == SourceCustom {
		return fmt.Errorf("%w: %s is a custom entry", ErrEntryNotFound, entryID)
	}
	if _, err := s.plans.GetPlanProfile(ctx, p.Key.PlanID, userID); err != nil {
		return fmt.Errorf("dayplan: read plan: %w", err)
	}
	removed, err := s.store.RemoveEntry(ctx, p.Key, entryID)
	if err != nil {
		return fmt.Errorf("dayplan: remove entry: %w", err)
	}
	if !removed {
		return fmt.Errorf("%w: %s", ErrEntryNotFound, entryID)
	}
	return nil
}
