package dayplan

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// Order my day (FS-BQ6GA R1–R14): one bounded structured generation that puts
// a custom day plan's unticked entries in the order to do them, each with a
// one-line why. It is the only model call a custom day plan makes, and only
// when the user presses it (ADR-0019).

// MaxOrders bounds Order my day per (user, plan, plan date) (R12).
const MaxOrders = 5

// ErrOrderLimitReached: the key's MaxOrders orders are spent (R12, R13).
// Nothing was called and the plan is untouched.
var ErrOrderLimitReached = errors.New("dayplan: order limit reached")

// OrderOutcome says what Order my day did (S5).
type OrderOutcome string

const (
	// OrderOrdered: the model's order was stored.
	OrderOrdered OrderOutcome = "ordered"
	// OrderKept: the plan's order was left as it was: fewer than two entries
	// to order (R2), or the generation failed (R9).
	OrderKept OrderOutcome = "kept"
)

// Order is an Order my day to apply (R7). First are the entries that were
// ticked when the order read the plan, which keep their relative order at the
// front; Ordered is the called set in the model's order, each with its why.
type Order struct {
	First   []uuid.UUID
	Ordered []OrderedEntry
}

// OrderedEntry is one entry of the model's order and its trimmed why.
type OrderedEntry struct {
	EntryID uuid.UUID
	Why     string
}

// errBlankWhy: an Order names an entry with a blank why. R6 never lets one
// through, and storing it would read as "not ordered" (see sequence).
var errBlankWhy = errors.New("dayplan: an ordered entry has a blank why")

// validate is the store's check of o before it writes (R6, R7): every
// ordered entry has a why that is not blank once trimmed. sequence relies on
// it, so ApplyOrder refuses an Order that fails it, writing nothing.
func (o Order) validate() error {
	for _, e := range o.Ordered {
		if strings.TrimSpace(e.Why) == "" {
			return fmt.Errorf("%w: entry %s", errBlankWhy, e.EntryID)
		}
	}
	return nil
}

// sequence is o applied to current, the entries' ids in position order: every
// current id once, in R7's order, beside its why ("" for an entry o does not
// order, whose reason stays). It needs o.validate(): only a valid Order's
// whys are never blank, so "" is free to mean none.
func (o Order) sequence(current []uuid.UUID) (ids []uuid.UUID, whys []string) {
	present := make(map[uuid.UUID]bool, len(current))
	for _, id := range current {
		present[id] = true
	}
	placed := make(map[uuid.UUID]bool, len(current))
	place := func(id uuid.UUID, why string) {
		if present[id] && !placed[id] {
			placed[id] = true
			ids, whys = append(ids, id), append(whys, why)
		}
	}
	for _, id := range o.First {
		place(id, "")
	}
	for _, e := range o.Ordered {
		place(e.EntryID, e.Why)
	}
	for _, id := range current {
		place(id, "")
	}
	return ids, whys
}

// OrderCustomDayPlan orders the caller's custom plan for (plan, date) and
// returns the outcome and the plan the key then serves (R10). In order:
//
//   - The date rule and plan access (R1), as every custom op.
//   - The key's stored custom plan is read. An order is a write, so it never
//     carries (FS-KK5FT R16, R53): with no custom plan stored the key has no
//     entries, whatever a read would carry onto it.
//   - The called set is the entries not ticked when the plan is read (R2,
//     S1). With fewer than two there is nothing to order: kept, with no call,
//     no write and nothing spent.
//   - One order is spent (R3, R12); at the cap, ErrOrderLimitReached, and
//     nothing else happens.
//   - Exactly one structured generation through the day plan's generator,
//     ledger kind day_plan_order (R4), whose Accept is the validation (R6).
//   - A failed generation (the token budget, the provider, invalid output) is
//     the rule fallback (R9): nothing written, the order given back, kept.
//     The budget refusal is never the caller's error.
//   - Otherwise the order is applied in one step (R7) and the outcome is
//     ordered.
func (s *Service) OrderCustomDayPlan(ctx context.Context, planID, userID uuid.UUID, date string) (OrderOutcome, CustomDayPlan, error) {
	key, profile, err := s.customKey(ctx, planID, userID, date)
	if err != nil {
		return "", CustomDayPlan{}, err
	}
	stored, ok, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return "", CustomDayPlan{}, fmt.Errorf("dayplan: load custom: %w", err)
	}
	if !ok {
		stored = CustomDayPlan{Key: key}
	}
	first, called := splitTicked(stored.Entries)
	if len(called) < 2 {
		p, err := s.presentCustom(ctx, stored, profile.learning())
		return OrderKept, p, err
	}
	items, err := s.plans.ListPlanItems(ctx, planID, userID)
	if err != nil {
		return "", CustomDayPlan{}, fmt.Errorf("dayplan: read plan items: %w", err)
	}

	if err := s.custom.SpendOrder(ctx, key); err != nil {
		return "", CustomDayPlan{}, fmt.Errorf("dayplan: spend order: %w", err)
	}
	ordered, err := s.generateOrder(ctx, key, orderPromptInput{Profile: profile, Tree: guided.NewPlanTree(items), Called: called})
	outcome := OrderOrdered
	if err != nil {
		slog.WarnContext(ctx, "dayplan: order generation failed, keeping the order",
			"err", err, "plan_id", key.PlanID, "budget_exhausted", errors.Is(err, ai.ErrBudgetExhausted))
		s.returnOrder(ctx, key)
		outcome = OrderKept
	} else if err := s.custom.ApplyOrder(ctx, key, Order{First: first, Ordered: ordered}); err != nil {
		s.returnOrder(ctx, key)
		return "", CustomDayPlan{}, fmt.Errorf("dayplan: apply order: %w", err)
	}

	p, _, err := s.custom.FindCustom(ctx, key)
	if err != nil {
		return "", CustomDayPlan{}, fmt.Errorf("dayplan: load custom: %w", err)
	}
	p, err = s.presentCustom(ctx, p, profile.learning())
	if err != nil {
		return "", CustomDayPlan{}, err
	}
	return outcome, p, nil
}

// splitTicked splits entries, in position order, into the ticked ones' ids
// and the unticked ones: the called set (R2).
func splitTicked(entries []Entry) (ticked []uuid.UUID, unticked []Entry) {
	for _, e := range entries {
		if e.Ticked {
			ticked = append(ticked, e.ID)
		} else {
			unticked = append(unticked, e)
		}
	}
	return ticked, unticked
}

// generateOrder makes Order my day's one generation over in.Called and maps
// the model's refs back to entries. The generator records the attempt, failed
// or not, as kind day_plan_order; the parse is its Accept, so output that
// fails R6 is a failed generation.
func (s *Service) generateOrder(ctx context.Context, key guided.DayKey, in orderPromptInput) ([]OrderedEntry, error) {
	refs := make([]string, len(in.Called))
	byRef := make(map[string]uuid.UUID, len(in.Called))
	for i, e := range in.Called {
		refs[i] = orderRef(i)
		byRef[refs[i]] = e.ID
	}
	prompt := buildOrderPrompt(in)
	var order []orderedRef
	if _, err := s.gen.Generate(ctx, ai.StructuredRequest{
		Call:       ai.Call{Kind: ai.KindDayPlanOrder, PlanID: key.PlanID, UserID: key.UserID},
		System:     prompt.System,
		User:       prompt.User,
		SchemaName: orderSchemaName,
		Schema:     orderSchema,
		Accept: func(content string) (err error) {
			order, err = parseOrder(content, refs)
			return err
		},
	}); err != nil {
		return nil, err
	}
	out := make([]OrderedEntry, len(order))
	for i, o := range order {
		out[i] = OrderedEntry{EntryID: byRef[o.Ref], Why: o.Why}
	}
	return out, nil
}

// returnOrder gives back an order spent on an order that stored nothing
// (R9, S3). A failure is logged, not returned: the caller already has the
// outcome, and the cost is one order the user did not get. Detached from
// ctx's cancellation with its own short timeout, as returnRefresh is.
func (s *Service) returnOrder(ctx context.Context, key guided.DayKey) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), refundTimeout)
	defer cancel()
	if err := s.custom.ReturnOrder(ctx, key); err != nil {
		slog.ErrorContext(ctx, "dayplan: return order failed", "err", err, "plan_id", key.PlanID)
	}
}
