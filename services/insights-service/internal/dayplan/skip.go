package dayplan

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

// SkipDayPlanEntry is Skip for now (FS-BQ6GA R16): it stamps entry entryID,
// of a generated or a custom plan, with the time it was skipped, which sends
// it to the end of the focus queue (R20), and returns the entry as served:
// its tick, its revisions switch and its skippedAt. Skipping a skipped entry
// stamps it again, so it goes to the end again; skipping a ticked one only
// stamps it.
//
// The entry is found as a tick finds it, through the caller's current draws,
// and the date rule applies to its plan date; plan access is then checked
// through plan-service as the caller (ADR-0015). It refuses with
// ErrEntryNotFound for an entry that is not in a current draw of the caller
// (R18), also when a redraw or a remove replaced it between the read and the
// write, and with guided.ErrDateOutOfRange outside the window.
//
// A skip writes nothing but skipped_at (R19): no tick, no tick version, no
// ladder, no counter, no ledger and no model call. It never carries a plan
// forward (FS-KK5FT R16).
func (s *Service) SkipDayPlanEntry(ctx context.Context, entryID, userID uuid.UUID) (Entry, error) {
	p, e, err := s.findEntry(ctx, entryID, userID)
	if err != nil {
		return Entry{}, err
	}
	profile, err := s.plans.GetPlanProfile(ctx, p.Key.PlanID, userID)
	if err != nil {
		return Entry{}, fmt.Errorf("dayplan: read plan: %w", err)
	}
	at, ok, err := s.store.SkipEntry(ctx, p.Key, p.DrawID, e.ID)
	if err != nil {
		return Entry{}, fmt.Errorf("dayplan: skip: %w", err)
	}
	if !ok {
		return Entry{}, fmt.Errorf("%w: %s", ErrEntryNotFound, entryID)
	}
	e.SkippedAt = &at
	if profile.learning() && e.Kind == EntryExistingItem {
		off, err := s.revisions.RevisionsOff(ctx, p.Key.PlanID, userID)
		if err != nil {
			return Entry{}, fmt.Errorf("dayplan: revisions switches: %w", err)
		}
		e = withSwitches([]Entry{e}, off)[0]
	}
	return e, nil
}
