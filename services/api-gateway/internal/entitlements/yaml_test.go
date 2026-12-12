package entitlements

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// validPolicy is a complete policy; each failure case below breaks it once.
const validPolicy = `roles:
  guest:
    features:
      plan_create: false
      plan_sharing: false
      plan_delete: false
      drawing_board_sync: false
      drawing_save_to_plan: false
      video_recommendations: false
      checklist_suggestions: false
      note_summaries: false
      ai_notes: false
      step_suggestions: false
      brief_refresh: false
      items: true
      notes: true
      milestones: true
      search: true
      calendar: true
      plan_layout: true
      day_plan: true
      custom_day_plan: true
    limits:
      day_plan_generations_per_day: 2
      custom_day_plan_generations_per_day: 2
  member:
    features:
      plan_create: true
      plan_sharing: true
      plan_delete: true
      drawing_board_sync: true
      drawing_save_to_plan: true
      video_recommendations: true
      checklist_suggestions: true
      note_summaries: true
      ai_notes: true
      step_suggestions: true
      brief_refresh: true
      items: true
      notes: true
      milestones: true
      search: true
      calendar: true
      plan_layout: true
      day_plan: true
      custom_day_plan: true
    limits:
      day_plan_generations_per_day: unlimited
      custom_day_plan_generations_per_day: unlimited
guests:
  max_new_per_ip_per_hour: 3
  max_new_per_day: 100
`

// FS-Y3QMN R6: every way a policy can be wrong fails the load, and the error
// names the problem. Unknown keys are refused, never ignored.
func TestParsePolicy_Strict(t *testing.T) {
	replace := func(old, new string) string {
		if !strings.Contains(validPolicy, old) {
			t.Fatalf("fixture has no %q", old)
		}
		return strings.Replace(validPolicy, old, new, 1)
	}
	tests := []struct {
		name, yaml, wantErr string
	}{
		{"malformed yaml", "roles: [", "yaml"},
		{"unknown top-level key", validPolicy + "admins: {}\n", "admins"},
		{"unknown role", replace("  member:\n", "  owner:\n    features: {}\n    limits: {}\n  member:\n"), "owner"},
		{"missing role", replace("  guest:\n", "  guestx:\n"), "guest"},
		{"no roles", "guests:\n  max_new_per_ip_per_hour: 3\n  max_new_per_day: 100\n", "roles"},
		{"unknown key in a role", replace("    limits:\n      day_plan_generations_per_day: 2\n", "    quotas: {}\n    limits:\n      day_plan_generations_per_day: 2\n"), "quotas"},
		{"unknown feature key", replace("      plan_create: false\n", "      plan_create: false\n      teleport: false\n"), "teleport"},
		{"missing feature key", replace("      plan_create: false\n", ""), "plan_create"},
		{"missing plan_delete", replace("      plan_delete: false\n", ""), "plan_delete"},
		{"unknown limit key", replace("      day_plan_generations_per_day: 2\n", "      day_plan_generations_per_day: 2\n      videos_per_day: 1\n"), "videos_per_day"},
		{"missing limit key", replace("      day_plan_generations_per_day: 2\n", ""), "day_plan_generations_per_day"},
		{"non-boolean feature", replace("      plan_create: false\n", "      plan_create: \"no\"\n"), "plan_create"},
		{"numeric feature", replace("      plan_create: false\n", "      plan_create: 0\n"), "plan_create"},
		{"negative limit", replace("day_plan_generations_per_day: 2", "day_plan_generations_per_day: -1"), "day_plan_generations_per_day"},
		{"fractional limit", replace("day_plan_generations_per_day: 2", "day_plan_generations_per_day: 1.5"), "day_plan_generations_per_day"},
		{"word limit other than unlimited", replace("day_plan_generations_per_day: 2", "day_plan_generations_per_day: lots"), "day_plan_generations_per_day"},
		{"zero guests value", replace("max_new_per_day: 100", "max_new_per_day: 0"), "max_new_per_day"},
		{"negative guests value", replace("max_new_per_ip_per_hour: 3", "max_new_per_ip_per_hour: -3"), "max_new_per_ip_per_hour"},
		{"missing guests value", replace("  max_new_per_day: 100\n", ""), "max_new_per_day"},
		{"unknown guests key", replace("  max_new_per_day: 100\n", "  max_new_per_day: 100\n  max_ever: 5\n"), "max_ever"},
		{"no guests", strings.SplitN(validPolicy, "guests:", 2)[0], "guests"},
		{"duplicate key", replace("      plan_create: false\n", "      plan_create: false\n      plan_create: true\n"), "plan_create"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := ParsePolicy([]byte(tt.yaml))
			if err == nil {
				t.Fatalf("parsed; want an error naming %q", tt.wantErr)
			}
			if !strings.Contains(err.Error(), tt.wantErr) {
				t.Errorf("err = %v; want it to name %q", err, tt.wantErr)
			}
		})
	}

	if _, err := ParsePolicy([]byte(validPolicy)); err != nil {
		t.Fatalf("the valid fixture fails: %v", err)
	}

	// Strict is not narrower than YAML: every spelling yaml.v3 tags !!bool or
	// !!int reads as the value YAML gives it, never as a raw-string guess.
	reads := []struct {
		name, yaml string
		check      func(Policy) bool
	}{
		{"True is true", replace("      plan_create: false\n", "      plan_create: True\n"),
			func(p Policy) bool { return p.FeatureOn(Guest, PlanCreate) }},
		{"TRUE is true", replace("      plan_create: false\n", "      plan_create: TRUE\n"),
			func(p Policy) bool { return p.FeatureOn(Guest, PlanCreate) }},
		{"leading-zero limit is octal", replace("day_plan_generations_per_day: 2", "day_plan_generations_per_day: 010"),
			func(p Policy) bool { return p.Limit(Guest, DayPlanGenerations) == Limit{Max: 8} }},
		{"hex limit", replace("day_plan_generations_per_day: 2", "day_plan_generations_per_day: 0x10"),
			func(p Policy) bool { return p.Limit(Guest, DayPlanGenerations) == Limit{Max: 16} }},
		{"leading-zero guests value is octal", replace("max_new_per_ip_per_hour: 3", "max_new_per_ip_per_hour: 010"),
			func(p Policy) bool { return p.GuestBounds().MaxNewPerIPPerHour == 8 }},
		{"underscored guests value", replace("max_new_per_day: 100", "max_new_per_day: 1_000"),
			func(p Policy) bool { return p.GuestBounds().MaxNewPerDay == 1000 }},
	}
	for _, tt := range reads {
		t.Run(tt.name, func(t *testing.T) {
			p, err := ParsePolicy([]byte(tt.yaml))
			if err != nil {
				t.Fatalf("ParsePolicy: %v", err)
			}
			if !tt.check(p) {
				t.Error("read a value other than the one YAML gives")
			}
		})
	}
}

// FS-Y3QMN R5, R8: the shipped roles.yaml is the FS's defaults, exactly.
func TestLoadPolicy_EmbeddedIsTheDefaults(t *testing.T) {
	t.Setenv("ROLE_POLICY_FILE", "")
	p, err := LoadPolicy()
	if err != nil {
		t.Fatalf("LoadPolicy: %v", err)
	}
	guestOff := map[Feature]bool{
		PlanCreate: true, PlanSharing: true, PlanDelete: true, DrawingBoardSync: true, DrawingSaveToPlan: true,
		VideoRecommendations: true, ChecklistSuggestions: true, NoteSummaries: true, AINotes: true,
		StepSuggestions: true, BriefRefresh: true,
	}
	for _, f := range Features() {
		if got := p.FeatureOn(Guest, f); got == guestOff[f] {
			t.Errorf("guest %s on = %v", f, got)
		}
		if !p.FeatureOn(Member, f) {
			t.Errorf("member %s is off", f)
		}
	}
	for _, a := range Allowances() {
		if got := p.Limit(Guest, a); got != (Limit{Max: 2}) {
			t.Errorf("guest %s = %+v, want 2", a, got)
		}
		if got := p.Limit(Member, a); !got.Unlimited {
			t.Errorf("member %s = %+v, want unlimited", a, got)
		}
	}
	if got := p.GuestBounds(); got != (GuestBounds{MaxNewPerIPPerHour: 3, MaxNewPerDay: 100}) {
		t.Errorf("guest bounds = %+v", got)
	}
	// Closed for what the policy doesn't define.
	if p.FeatureOn("admin", Items) || p.FeatureOn(Member, "teleport") || p.Limit("admin", DayPlanGenerations) != (Limit{}) {
		t.Error("an unknown role or key must answer closed")
	}
}

// FS-Y3QMN R5, R6: ROLE_POLICY_FILE replaces the embedded file, and an
// unreadable one fails the load.
func TestLoadPolicy_File(t *testing.T) {
	path := filepath.Join(t.TempDir(), "roles.yaml")
	open := strings.Replace(validPolicy, "      video_recommendations: false\n", "      video_recommendations: true\n", 1)
	if err := os.WriteFile(path, []byte(open), 0o600); err != nil {
		t.Fatal(err)
	}

	t.Setenv("ROLE_POLICY_FILE", path)
	p, err := LoadPolicy()
	if err != nil {
		t.Fatalf("LoadPolicy(%s): %v", path, err)
	}
	if !p.FeatureOn(Guest, VideoRecommendations) {
		t.Error("the file's video_recommendations: true for guests was not read")
	}

	missing := filepath.Join(t.TempDir(), "nope.yaml")
	t.Setenv("ROLE_POLICY_FILE", missing)
	if _, err := LoadPolicy(); err == nil || !strings.Contains(err.Error(), missing) {
		t.Errorf("unreadable file: err = %v, want it to name %s", err, missing)
	}
}
