package entitlements

import "testing"

// FS-Y3QMN R9, R10: an operation is gated by one feature or ungated, never
// both or twice, and every counted operation is itself gated.
func TestCatalog_EachOperationClassifiedOnce(t *testing.T) {
	seen := map[string]string{}
	for _, f := range features {
		for _, op := range f.operations {
			if prev, dup := seen[op]; dup {
				t.Errorf("%s is in %s and %s", op, prev, f.key)
			}
			seen[op] = string(f.key)
		}
	}
	for _, op := range ungated {
		if prev, dup := seen[op]; dup {
			t.Errorf("%s is ungated and in %s", op, prev)
		}
		seen[op] = "ungated"
	}
	for _, a := range allowances {
		if _, ok := FeatureFor(a.operation); !ok {
			t.Errorf("allowance %s counts %s, which no feature gates", a.key, a.operation)
		}
	}
}

// FS-KP5R3 R225: creating a drawing from a card is gated as Save to plan is,
// since both put a drawing into a plan.
func TestCatalog_CreatePlanDrawingGatedAsSaveToPlan(t *testing.T) {
	for _, op := range []string{"createBoardCopy", "createPlanDrawing"} {
		if f, ok := FeatureFor(op); !ok || f != DrawingSaveToPlan {
			t.Errorf("%s is gated by %q (%v), want %s", op, f, ok, DrawingSaveToPlan)
		}
	}
}
