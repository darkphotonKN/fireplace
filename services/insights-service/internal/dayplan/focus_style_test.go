package dayplan

import (
	"context"
	"errors"
	"testing"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
)

// FS-BQ6GA R23–R26: the focus style, one per user for every plan, served on
// every Settings and saved by SetFocusStyle.

// settingsPaths are the operations that return the caller's Settings, each
// for f's plan and user (R25).
var settingsPaths = map[string]func(f *fixture) (Settings, error){
	"GetDayPlan": func(f *fixture) (Settings, error) {
		p, err := f.getDayPlan()
		return p.Settings, err
	},
	"PlanMyDay": func(f *fixture) (Settings, error) {
		p, err := f.planMyDay()
		return p.Settings, err
	},
	"SetDayPlanSettings": func(f *fixture) (Settings, error) {
		return f.svc.SetDayPlanSettings(context.Background(), f.planID, f.userID, ptr(60))
	},
	"SetDayPlanReset": func(f *fixture) (Settings, error) {
		return f.svc.SetDayPlanReset(context.Background(), f.planID, f.userID, true, 4, false)
	},
}

func TestFocusStyle_NeverSavedIsPathOnEverySettings(t *testing.T) {
	for name, settingsOf := range settingsPaths {
		t.Run(name, func(t *testing.T) {
			s, err := settingsOf(newFixture(nil))
			if err != nil {
				t.Fatal(err)
			}
			if s.FocusStyle != FocusStyleUpNext {
				t.Fatalf("FocusStyle = %q, want %q", s.FocusStyle, FocusStyleUpNext)
			}
		})
	}
}

// R24, R26: a save is returned as stored and served on every path, on every
// plan of the user, while another user keeps the default.
func TestFocusStyle_ASaveIsServedOnEveryPlanOfTheUserAndNoOneElse(t *testing.T) {
	for name, settingsOf := range settingsPaths {
		t.Run(name, func(t *testing.T) {
			f := newFixture(nil)
			other, stranger := *f, *f
			other.planID = uuid.New()    // another plan of the same user
			stranger.userID = uuid.New() // another user on the same plan

			saved, err := f.svc.SetFocusStyle(context.Background(), f.userID, FocusStyleDeck)
			if err != nil || saved != FocusStyleDeck {
				t.Fatalf("SetFocusStyle = %q, %v; want deck", saved, err)
			}

			for who, fx := range map[string]*fixture{"this plan": f, "another plan": &other} {
				s, err := settingsOf(fx)
				if err != nil || s.FocusStyle != FocusStyleDeck {
					t.Fatalf("%s: FocusStyle = %q, %v; want deck", who, s.FocusStyle, err)
				}
			}
			if s, err := settingsOf(&stranger); err != nil || s.FocusStyle != FocusStyleUpNext {
				t.Fatalf("another user: FocusStyle = %q, %v; want up_next", s.FocusStyle, err)
			}
		})
	}
}

// R24: a value outside the four is ErrFocusStyleInvalid, an InvalidInput, and
// writes nothing; the empty string is one of them.
func TestSetFocusStyle_AnUnknownStyleIsInvalidInputAndWritesNothing(t *testing.T) {
	for _, style := range []FocusStyle{"", "cards", "Path", "up-next", " deck"} {
		f := newFixture(nil)

		_, err := f.svc.SetFocusStyle(context.Background(), f.userID, style)

		if !errors.Is(err, ErrFocusStyleInvalid) || !errors.Is(err, commonconstants.ErrInvalidInput) {
			t.Fatalf("%q: err = %v, want ErrFocusStyleInvalid (an InvalidInput)", style, err)
		}
		if len(f.store.focusStyles) != 0 {
			t.Fatalf("%q: stored %v", style, f.store.focusStyles)
		}
	}
	for _, style := range []FocusStyle{FocusStyleSpotlight, FocusStyleUpNext, FocusStylePath, FocusStyleDeck} {
		f := newFixture(nil)
		if saved, err := f.svc.SetFocusStyle(context.Background(), f.userID, style); err != nil || saved != style {
			t.Fatalf("%q: saved %q, %v", style, saved, err)
		}
	}
}

// R24, ADR-0020: the save takes no plan, so plan-service is never asked, and
// it writes nothing but the style: no settings, reset, day plan, counter or
// model call. A later save replaces the earlier one.
func TestSetFocusStyle_AsksNoPlanAndWritesOnlyTheStyle(t *testing.T) {
	f := newFixture(nil)

	for _, style := range []FocusStyle{FocusStyleSpotlight, FocusStyleUpNext} {
		if _, err := f.svc.SetFocusStyle(context.Background(), f.userID, style); err != nil {
			t.Fatal(err)
		}
	}

	if f.plans.reads != 0 || f.gen.calls() != 0 {
		t.Fatalf("plan reads %d, model calls %d; want none", f.plans.reads, f.gen.calls())
	}
	if f.store.saves != 0 || len(f.store.settings) != 0 || len(f.store.resets) != 0 || len(f.store.plans) != 0 || f.counter.spentFor(f.key()) != 0 {
		t.Fatalf("saves %d settings %v resets %v plans %d spent %d; want only the style written",
			f.store.saves, f.store.settings, f.store.resets, len(f.store.plans), f.counter.spentFor(f.key()))
	}
	if got := f.store.focusStyles; len(got) != 1 || got[f.userID] != FocusStyleUpNext {
		t.Fatalf("focus styles = %v, want only the caller's, up_next", got)
	}
}
