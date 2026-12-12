package entitlements

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
)

// usageOf answers a fixed usage for today.
type usageOf map[Allowance]int

func (u usageOf) UsageToday(context.Context, uuid.UUID) (map[Allowance]int, error) {
	out := map[Allowance]int{}
	for _, a := range Allowances() {
		out[a] = u[a]
	}
	return out, nil
}

// FS-Y3QMN R27: the caller's role, every catalog feature and limit key (null
// for unlimited), today's usage and the server's UTC date.
func TestLookup_For(t *testing.T) {
	policy, err := LoadPolicy()
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	late := func() time.Time { return time.Date(2026, 12, 12, 23, 30, 0, 0, time.FixedZone("x", -5*3600)) }
	used := usageOf{DayPlanGenerations: 1}

	t.Run("guest", func(t *testing.T) {
		got, err := NewLookup(policy, &countingRoles{role: Guest}, used, late).For(context.Background(), uuid.New())
		if err != nil {
			t.Fatalf("For: %v", err)
		}
		if got.Role != Guest || got.Day != "2026-12-13" {
			t.Errorf("role %q day %q, want guest on the UTC date 2026-12-13", got.Role, got.Day)
		}
		if len(got.Features) != len(Features()) || got.Features[PlanCreate] || !got.Features[DayPlan] {
			t.Errorf("features = %v, want every key, plan_create off, day_plan on", got.Features)
		}
		if l := got.Limits[DayPlanGenerations]; l == nil || *l != 2 || len(got.Limits) != len(Allowances()) {
			t.Errorf("limits = %v, want every key, day plans 2", got.Limits)
		}
		if got.Usage[DayPlanGenerations] != 1 || got.Usage[CustomDayPlanGenerations] != 0 {
			t.Errorf("usage = %v, want day plans 1, custom 0", got.Usage)
		}
	})

	t.Run("member limits are null", func(t *testing.T) {
		got, err := NewLookup(policy, &countingRoles{role: Member}, used, late).For(context.Background(), uuid.New())
		if err != nil {
			t.Fatalf("For: %v", err)
		}
		raw, _ := json.Marshal(got)
		var body struct {
			Limits map[string]*int `json:"limits"`
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			t.Fatalf("unmarshal %s: %v", raw, err)
		}
		if len(body.Limits) != len(Allowances()) {
			t.Fatalf("limits = %s, want every key", raw)
		}
		for k, v := range body.Limits {
			if v != nil {
				t.Errorf("member limit %s = %d, want null", k, *v)
			}
		}
	})

	t.Run("no user row", func(t *testing.T) {
		_, err := NewLookup(policy, &countingRoles{err: commonconstants.ErrNotFound}, used, late).For(context.Background(), uuid.New())
		if !errors.Is(err, commonconstants.ErrNotFound) {
			t.Fatalf("err = %v, want ErrNotFound", err)
		}
	})
}
