package dayplan

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/ai"
	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

func (f *fixture) order() (OrderOutcome, CustomDayPlan, error) {
	return f.svc.OrderCustomDayPlan(context.Background(), f.planID, f.userID, todayDate)
}

// orderOutput is the model's answer: refs in order, each with its why.
func orderOutput(refWhys ...string) string {
	type line struct {
		Ref string `json:"ref"`
		Why string `json:"why"`
	}
	out := []line{}
	for i := 0; i+1 < len(refWhys); i += 2 {
		out = append(out, line{Ref: refWhys[i], Why: refWhys[i+1]})
	}
	b, err := json.Marshal(map[string]any{"order": out})
	if err != nil {
		panic(err)
	}
	return string(b)
}

// mustTickCustom ticks the custom entry of item, failing t if it cannot.
func (f *fixture) mustTickCustom(t *testing.T, p CustomDayPlan, item uuid.UUID) {
	t.Helper()
	e, ok := findItemEntry(p.Entries, item)
	if !ok {
		t.Fatalf("no custom entry for %s", item)
	}
	if _, err := f.tick(e.ID, nil); err != nil {
		t.Fatalf("tick %s: %v", item, err)
	}
}

// itemOrder is the plan's entries' items, in position order.
func itemOrder(p CustomDayPlan) []uuid.UUID {
	out := make([]uuid.UUID, 0, len(p.Entries))
	for _, e := range p.Entries {
		out = append(out, *e.ItemID)
	}
	return out
}

func TestOrderCustomDayPlan_ValidOutputPutsTheTickedFirstThenTheModelsOrderWithItsWhys(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.mustAdd(t, tf.graphs)
	f.mustAdd(t, tf.bfs)
	f.mustTickCustom(t, f.mustAdd(t, tf.dp), tf.graphs)
	// Called set: bfs (e1), dp (e2); graphs is ticked, so not sent.
	f.gen.answer(orderOutput("e2", "  Recursion first, it feeds the BFS set.  ", "e1", "Practice once the theory is in."))

	outcome, p, err := f.order()

	if err != nil {
		t.Fatalf("OrderCustomDayPlan: %v", err)
	}
	if outcome != OrderOrdered {
		t.Fatalf("outcome = %q, want ordered", outcome)
	}
	if got, want := itemOrder(p), []uuid.UUID{tf.graphs, tf.dp, tf.bfs}; !slices.Equal(got, want) {
		t.Fatalf("order = %v, want the ticked entry, then dp, then bfs %v", got, want)
	}
	if p.Entries[0].Reason != "" || p.Entries[1].Reason != "Recursion first, it feeds the BFS set." || p.Entries[2].Reason != "Practice once the theory is in." {
		t.Fatalf("reasons = %q, %q, %q; want the ticked untouched and the trimmed whys", p.Entries[0].Reason, p.Entries[1].Reason, p.Entries[2].Reason)
	}
	if p.OrdersRemaining != MaxOrders-1 {
		t.Fatalf("ordersRemaining = %d, want %d", p.OrdersRemaining, MaxOrders-1)
	}
	if f.gen.calls() != 1 {
		t.Fatalf("generations = %d, want 1", f.gen.calls())
	}
	if call := f.gen.requests[0].Call; call != (ai.Call{Kind: ai.KindDayPlanOrder, PlanID: f.planID, UserID: f.userID}) {
		t.Fatalf("call = %+v, want kind day_plan_order for the key", call)
	}
	if read, _ := f.getCustom(); !slices.Equal(itemOrder(read), itemOrder(p)) || read.OrdersRemaining != MaxOrders-1 {
		t.Fatalf("read after the order = %v (%d left), want the stored order", itemOrder(read), read.OrdersRemaining)
	}
	if f.store.saves != 0 || f.counter.spentFor(f.key()) != 0 {
		t.Fatalf("saves %d refreshes %d, want the generated plan untouched", f.store.saves, f.counter.spentFor(f.key()))
	}
}

// threeAdded is a fixture with graphs, bfs and dp added to My day, in that
// order, nothing ticked.
func threeAdded(t *testing.T) (treeFixture, *fixture, CustomDayPlan) {
	t.Helper()
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.mustAdd(t, tf.graphs)
	f.mustAdd(t, tf.bfs)
	return tf, f, f.mustAdd(t, tf.dp)
}

// keptUnchanged fails t unless the order was kept with nothing written and
// every order still left.
func keptUnchanged(t *testing.T, before CustomDayPlan, outcome OrderOutcome, p CustomDayPlan, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("OrderCustomDayPlan: %v, want no error", err)
	}
	if outcome != OrderKept {
		t.Fatalf("outcome = %q, want kept", outcome)
	}
	if !slices.Equal(itemOrder(p), itemOrder(before)) {
		t.Fatalf("order = %v, want it unchanged %v", itemOrder(p), itemOrder(before))
	}
	for _, e := range p.Entries {
		if e.Reason != "" {
			t.Fatalf("entry %s reason = %q, want no why written", e.ID, e.Reason)
		}
	}
	if p.OrdersRemaining != MaxOrders {
		t.Fatalf("ordersRemaining = %d, want %d: nothing spent, or the spend given back", p.OrdersRemaining, MaxOrders)
	}
}

func TestOrderCustomDayPlan_InvalidOutputKeepsTheOrderAndGivesTheOrderBack(t *testing.T) {
	tests := []struct {
		name   string
		output string
	}{
		{"a ref missing", orderOutput("e3", "a", "e1", "b")},
		{"a ref twice", orderOutput("e3", "a", "e1", "b", "e1", "c")},
		{"an unknown ref", orderOutput("e3", "a", "e1", "b", "e2", "c", "e4", "d")},
		{"a blank why", orderOutput("e3", "a", "e1", "   ", "e2", "c")},
		{"a why over the bound", orderOutput("e3", "a", "e1", strings.Repeat("x", maxWhyLen+1), "e2", "c")},
		{"no order array", `{"groups": []}`},
		{"not JSON", `e3, e1, e2`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, f, before := threeAdded(t)
			f.gen.answer(tt.output)

			outcome, p, err := f.order()

			keptUnchanged(t, before, outcome, p, err)
			if f.gen.calls() != 1 || f.gen.attempts[0].Succeeded {
				t.Fatalf("generations = %d (%+v), want one, recorded as failed", f.gen.calls(), f.gen.attempts)
			}
		})
	}
}

// The bound counts characters once trimmed: a why of exactly maxWhyLen
// multi-byte characters, padded with spaces, is stored.
func TestOrderCustomDayPlan_AWhyAtTheBoundIsStoredTrimmed(t *testing.T) {
	_, f, _ := threeAdded(t)
	atBound := strings.Repeat("é", maxWhyLen)
	f.gen.answer(orderOutput("e3", "  "+atBound+"  ", "e1", "b", "e2", "c"))

	outcome, p, err := f.order()

	if err != nil || outcome != OrderOrdered {
		t.Fatalf("OrderCustomDayPlan = %q, %v; want ordered", outcome, err)
	}
	if p.Entries[0].Reason != atBound {
		t.Fatalf("first reason = %q, want the why at the bound, trimmed", p.Entries[0].Reason)
	}
}

func TestOrderCustomDayPlan_AFailedGenerationIsKeptNotAnError(t *testing.T) {
	tests := []struct {
		name string
		err  error
	}{
		{"budget exhausted", ai.ErrBudgetExhausted},
		{"provider down", errors.New("ai: provider unavailable")},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, f, before := threeAdded(t)
			f.gen.fail(tt.err)

			outcome, p, err := f.order()

			keptUnchanged(t, before, outcome, p, err)
		})
	}
}

// applyFails is the custom store with every ApplyOrder failing, writing
// nothing.
type applyFails struct{ *memStore }

var errApplyOrder = errors.New("apply order failed")

func (applyFails) ApplyOrder(context.Context, guided.DayKey, Order) error { return errApplyOrder }

// A valid order that cannot be stored is not the rule fallback: the error
// surfaces, and the order spent on it is given back (R9's give-back).
func TestOrderCustomDayPlan_AnOrderThatCannotBeStoredSurfacesAndIsGivenBack(t *testing.T) {
	_, f, before := threeAdded(t)
	f.svc.custom = applyFails{f.store}
	f.gen.answer(orderOutput("e3", "a", "e1", "b", "e2", "c"))

	_, _, err := f.order()

	if !errors.Is(err, errApplyOrder) {
		t.Fatalf("OrderCustomDayPlan err = %v, want the apply error", err)
	}
	p, err := f.getCustom()
	if err != nil {
		t.Fatal(err)
	}
	if p.OrdersRemaining != MaxOrders {
		t.Fatalf("ordersRemaining = %d, want %d: the spend given back", p.OrdersRemaining, MaxOrders)
	}
	if !slices.Equal(itemOrder(p), itemOrder(before)) {
		t.Fatalf("order = %v, want it unchanged %v", itemOrder(p), itemOrder(before))
	}
}

// A caller that goes away mid-call (its context cancelled) has still spent,
// and the spend must still come back.
func TestOrderCustomDayPlan_AnOrderWhoseCallerHungUpIsStillGivenBack(t *testing.T) {
	_, f, _ := threeAdded(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	f.gen.during = cancel
	f.gen.fail(context.Canceled)

	if _, _, err := f.svc.OrderCustomDayPlan(ctx, f.planID, f.userID, todayDate); err != nil && !errors.Is(err, context.Canceled) {
		t.Fatalf("OrderCustomDayPlan: %v", err)
	}

	if p, _ := f.getCustom(); p.OrdersRemaining != MaxOrders {
		t.Fatalf("ordersRemaining = %d after a cancelled order, want the spend given back", p.OrdersRemaining)
	}
}

// R1, R2 and FS-KK5FT R16, R53: an order is a write, and only reads carry.
// On a key with no custom plan, under a reset that would carry on a read,
// it is kept with nothing written: no custom plan made, no tick copied onto
// the generated plan (so its tick version, which a redraw in flight checks,
// stays put), no call and no order spent.
func TestOrderCustomDayPlan_AnOrderOnAnUncarriedKeyIsKeptAndCarriesNothing(t *testing.T) {
	tf := newTreeFixture()
	for name, setting := range carrying {
		t.Run(name, func(t *testing.T) {
			f := newFixture(tf.items())
			f.storeCustom(f.daysAgo(1), []Entry{itemEntry(tf.bfs, "BFS"), itemEntry(tf.dp, "DP"), itemEntry(tf.dfs, "DFS")}, tf.dp)
			generated := f.storeGenerated(f.key(), []Group{{Label: "Today", Entries: []Entry{itemEntry(tf.dp, "today")}}})
			setting(f)
			f.gen.answer(orderOutput("e2", "Recursion first.", "e1", "Then practice."))

			outcome, p, err := f.order()

			keptUnchanged(t, CustomDayPlan{}, outcome, p, err)
			if p.Planned || p.Key != f.key() {
				t.Fatalf("plan = %+v, want the key's not-planned plan", p)
			}
			if c, ok := f.store.custom[f.key()]; ok {
				t.Fatalf("the order made a custom plan for the key: %+v", c.Entries)
			}
			if after, _ := f.store.stored(f.key()); after.TickVersion != generated.TickVersion {
				t.Fatalf("generated row tick version %d (was %d), want it untouched", after.TickVersion, generated.TickVersion)
			}
			if len(f.store.carried[f.key()]) != 0 {
				t.Fatal("the order carried ticks onto the key")
			}
			if f.gen.calls() != 0 || f.store.ordersUsed[f.key()] != 0 {
				t.Fatalf("generations %d, orders spent %d; want none", f.gen.calls(), f.store.ordersUsed[f.key()])
			}
		})
	}
}

func TestOrderCustomDayPlan_FewerThanTwoUntickedMakesNoCallAndSpendsNothing(t *testing.T) {
	tests := []struct {
		name  string
		setup func(t *testing.T, tf treeFixture, f *fixture)
	}{
		{"no plan", func(t *testing.T, tf treeFixture, f *fixture) {}},
		{"one entry", func(t *testing.T, tf treeFixture, f *fixture) { f.mustAdd(t, tf.bfs) }},
		{"two entries, one ticked", func(t *testing.T, tf treeFixture, f *fixture) {
			f.mustAdd(t, tf.bfs)
			f.mustTickCustom(t, f.mustAdd(t, tf.dp), tf.dp)
		}},
		{"every entry ticked", func(t *testing.T, tf treeFixture, f *fixture) {
			f.mustTickCustom(t, f.mustAdd(t, tf.bfs), tf.bfs)
			f.mustTickCustom(t, f.mustAdd(t, tf.dp), tf.dp)
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tf := newTreeFixture()
			f := newFixture(tf.items())
			tt.setup(t, tf, f)
			before, _ := f.getCustom()
			f.gen.answer(orderOutput("e1", "x", "e2", "y"))

			outcome, p, err := f.order()

			keptUnchanged(t, before, outcome, p, err)
			if p.Planned != before.Planned || p.Key != f.key() {
				t.Fatalf("plan = %+v, want the key's plan as it was", p)
			}
			if f.gen.calls() != 0 {
				t.Fatalf("generations = %d, want none", f.gen.calls())
			}
		})
	}
}

func TestOrderCustomDayPlan_TheSixthOrderOfADayIsRefusedWithNoCall(t *testing.T) {
	_, f, _ := threeAdded(t)
	f.gen.answer(orderOutput("e3", "a", "e1", "b", "e2", "c"))
	for i := range MaxOrders {
		if _, p, err := f.order(); err != nil || p.OrdersRemaining != MaxOrders-1-i {
			t.Fatalf("order %d: %d left, err %v", i+1, p.OrdersRemaining, err)
		}
	}
	before, _ := f.getCustom()

	_, _, err := f.order()

	if !errors.Is(err, ErrOrderLimitReached) {
		t.Fatalf("6th order = %v, want ErrOrderLimitReached", err)
	}
	if f.gen.calls() != MaxOrders {
		t.Fatalf("generations = %d, want %d: none for the refused order", f.gen.calls(), MaxOrders)
	}
	if after, _ := f.getCustom(); !slices.Equal(itemOrder(after), itemOrder(before)) || after.OrdersRemaining != 0 {
		t.Fatalf("plan after the refusal = %v (%d left), want it untouched", itemOrder(after), after.OrdersRemaining)
	}
}

func TestOrderCustomDayPlan_SendsOnlyTheUntickedEntriesUnderShortRefsWithTheirMilestones(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	f.mustAdd(t, tf.graphs)
	f.mustAdd(t, tf.bfs)
	f.mustTickCustom(t, f.mustAdd(t, tf.dp), tf.graphs)
	f.gen.answer(orderOutput("e1", "x", "e2", "y"))

	if _, _, err := f.order(); err != nil {
		t.Fatal(err)
	}
	if _, _, err := f.order(); err != nil {
		t.Fatal(err)
	}

	first, second := f.gen.requests[0], f.gen.requests[1]
	want := "PLAN TYPE: learning\n" +
		"PLAN FOCUS: Get through the graph chapter\n" +
		"TO-DOS (one JSON object per line):\n" +
		`{"ref":"e1","text":"Solve 3 BFS problems","milestone":"Graphs"}` + "\n" +
		`{"ref":"e2","text":"Dynamic programming","milestone":null}` + "\n" +
		"REQUEST: Order these 2 to-dos for today. Return every ref exactly once, each with its why."
	if first.User != want {
		t.Fatalf("user message =\n%s\nwant\n%s", first.User, want)
	}
	if first.System != second.System || first.System != orderRules {
		t.Fatal("system message differs between calls, want it byte-identical")
	}
	if first.SchemaName != orderSchemaName || string(first.Schema) != string(orderSchema) {
		t.Fatalf("schema = %s %s, want Order my day's", first.SchemaName, first.Schema)
	}
}

func TestOrdersRemaining_IsServedOnTheReadTheAddAndTheOrder(t *testing.T) {
	tf := newTreeFixture()
	f := newFixture(tf.items())
	if p, err := f.getCustom(); err != nil || p.OrdersRemaining != MaxOrders {
		t.Fatalf("read with no plan: %d left, err %v; want %d", p.OrdersRemaining, err, MaxOrders)
	}
	f.mustAdd(t, tf.bfs)
	if p := f.mustAdd(t, tf.dp); p.OrdersRemaining != MaxOrders {
		t.Fatalf("add: %d left, want %d", p.OrdersRemaining, MaxOrders)
	}
	f.gen.answer(orderOutput("e2", "a", "e1", "b"))
	if _, p, err := f.order(); err != nil || p.OrdersRemaining != MaxOrders-1 {
		t.Fatalf("order: %d left, err %v; want %d", p.OrdersRemaining, err, MaxOrders-1)
	}

	p := f.mustAdd(t, tf.graphs)

	if p.OrdersRemaining != MaxOrders-1 {
		t.Fatalf("add after an order: %d left, want %d", p.OrdersRemaining, MaxOrders-1)
	}
	if last := p.Entries[len(p.Entries)-1]; *last.ItemID != tf.graphs || last.Reason != "" {
		t.Fatalf("entry added after the order = %+v, want it last with no why", last)
	}
}
