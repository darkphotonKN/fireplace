package dayplan

import (
	"context"
	"fmt"

	commonconstants "github.com/darkphotonKN/fireplace/common/constants"
	"github.com/google/uuid"
)

// Bounds of a day plan setting's daily time (FS-02JBZ R94): whole minutes,
// 30 to 720 in steps of 30.
const (
	MinDailyMinutes  = 30
	MaxDailyMinutes  = 720
	DailyMinutesStep = 30
)

// ErrDailyMinutesInvalid: daily minutes outside 30–720 or off the 30-minute
// step (R105). It is an InvalidInput, so the shared mapper answers
// InvalidArgument.
var ErrDailyMinutesInvalid = fmt.Errorf("%w: daily minutes must be %d-%d in steps of %d",
	commonconstants.ErrInvalidInput, MinDailyMinutes, MaxDailyMinutes, DailyMinutesStep)

// MaxResetHour bounds the reset hour (FS-KK5FT R1): a whole local hour, 0
// (12am) to 12 (12pm). A later hour would put the plan date outside the date
// rule's window for part of the day west of UTC.
const MaxResetHour = 12

// ErrResetHourInvalid: a reset hour outside 0–MaxResetHour (FS-KK5FT R4). It
// is an InvalidInput, so the shared mapper answers InvalidArgument.
var ErrResetHourInvalid = fmt.Errorf("%w: reset hour must be 0-%d",
	commonconstants.ErrInvalidInput, MaxResetHour)

// Settings is one user's day plan setting for one plan (R93, R94).
// DailyMinutes is the user's daily time on the plan, nil when unset. Asked is
// true once the user has saved anything for the plan, a nil DailyMinutes
// included; the zero DailyMinutes and Asked are a user who never has. Reset
// is the user's daily reset for the plan, stored apart from the rest and
// never touching Asked (FS-KK5FT D8, R6).
//
// FocusStyle is the user's focus style (FS-BQ6GA R25): an account-level
// preference, one per user for every plan, so it is the same value on every
// plan's Settings.
type Settings struct {
	DailyMinutes *int
	Asked        bool
	Reset        Reset
	FocusStyle   FocusStyle
}

// FocusStyle is how Focus mode presents the queue (FS-BQ6GA R23): one of the
// four styles, chosen per user, for every plan.
type FocusStyle string

const (
	FocusStyleSpotlight FocusStyle = "spotlight"
	FocusStyleUpNext    FocusStyle = "up_next"
	FocusStylePath      FocusStyle = "path"
	FocusStyleDeck      FocusStyle = "deck"
)

// DefaultFocusStyle is the style of a user who never saved one (R23).
const DefaultFocusStyle = FocusStyleUpNext

// Reset is one user's daily reset for one plan (FS-KK5FT R1), shared by both
// kinds of day plan. Enabled: the day starts fresh at Hour, local. Off: a
// read carries the last stored day forward (R8). Hour is kept, unused, while
// off (S4). Keep, keep to-dos (§Change R46): with the reset on, a new day
// starts with the last stored day's entries, unticked; kept, and ignored,
// while off (C4).
type Reset struct {
	Enabled bool
	Hour    int
	Keep    bool
}

// DefaultReset is the reset of a user who never saved one: on, at 12am, keep
// off (D2, §Change C2).
var DefaultReset = Reset{Enabled: true, Hour: 0, Keep: false}

// ResetStore persists daily resets per (plan, user) (FS-KK5FT R2), apart from
// SettingsStore: saving one never asks the hours, and the other way round.
type ResetStore interface {
	// DayPlanReset returns the user's reset for the plan; DefaultReset when
	// they never saved one.
	DayPlanReset(ctx context.Context, planID, userID uuid.UUID) (Reset, error)
	// SaveDayPlanReset stores r as the user's reset for the plan, replacing
	// any earlier one, and returns what is stored.
	SaveDayPlanReset(ctx context.Context, planID, userID uuid.UUID, r Reset) (Reset, error)
}

// SettingsStore persists day plan settings per (plan, user) (R95).
type SettingsStore interface {
	// DayPlanSettings returns the user's setting for the plan; the zero
	// Settings when they never saved one.
	DayPlanSettings(ctx context.Context, planID, userID uuid.UUID) (Settings, error)
	// SaveDayPlanSettings stores dailyMinutes as the user's setting for the
	// plan, replacing any earlier one, and returns what is stored.
	SaveDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (Settings, error)
}

// SetDayPlanSettings saves the caller's day plan setting for the plan (R102):
// dailyMinutes, or nil to go back to the default, and returns the saved
// setting, asked from then on, with the stored daily reset beside it, which
// it never writes (FS-KK5FT R5, R6). A later save replaces it.
//
// It refuses daily minutes off the range or step with ErrDailyMinutesInvalid
// (R105), and a plan the caller cannot access is NotFound from plan-service,
// asked as the caller (R106). It never draws: no model call, no rules draw,
// nothing written to the stored day plan, the refresh counter or the ledger
// (R103). The value applies the next time the user plans their day.
func (s *Service) SetDayPlanSettings(ctx context.Context, planID, userID uuid.UUID, dailyMinutes *int) (Settings, error) {
	if !validDailyMinutes(dailyMinutes) {
		return Settings{}, fmt.Errorf("%w: got %d", ErrDailyMinutesInvalid, *dailyMinutes)
	}
	if _, err := s.plans.GetPlanProfile(ctx, planID, userID); err != nil {
		return Settings{}, fmt.Errorf("dayplan: read plan: %w", err)
	}
	saved, err := s.settings.SaveDayPlanSettings(ctx, planID, userID, dailyMinutes)
	if err != nil {
		return Settings{}, fmt.Errorf("dayplan: save settings: %w", err)
	}
	if saved.Reset, err = s.resets.DayPlanReset(ctx, planID, userID); err != nil {
		return Settings{}, fmt.Errorf("dayplan: reset: %w", err)
	}
	return s.withFocusStyle(ctx, userID, saved)
}

// SetDayPlanReset saves the caller's daily reset for the plan (FS-KK5FT R3,
// §Change R48): enabled, the hour and keep, the last two kept even when off
// (S4, C4). It returns the caller's whole setting, the hours as stored and
// the reset as saved. A later save replaces it.
//
// It refuses an hour outside 0–MaxResetHour with ErrResetHourInvalid (R4),
// and a plan the caller cannot access is NotFound from plan-service, asked as
// the caller. It writes nothing but the reset: no draw, no carry, no day
// plan, tick, counter, ledger or hours row, so Asked is unchanged (R5). The
// reset, keep included, applies from the next read (D7, C5).
func (s *Service) SetDayPlanReset(ctx context.Context, planID, userID uuid.UUID, enabled bool, hour int, keep bool) (Settings, error) {
	if hour < 0 || hour > MaxResetHour {
		return Settings{}, fmt.Errorf("%w: got %d", ErrResetHourInvalid, hour)
	}
	if _, err := s.plans.GetPlanProfile(ctx, planID, userID); err != nil {
		return Settings{}, fmt.Errorf("dayplan: read plan: %w", err)
	}
	saved, err := s.resets.SaveDayPlanReset(ctx, planID, userID, Reset{Enabled: enabled, Hour: hour, Keep: keep})
	if err != nil {
		return Settings{}, fmt.Errorf("dayplan: save reset: %w", err)
	}
	settings, err := s.settings.DayPlanSettings(ctx, planID, userID)
	if err != nil {
		return Settings{}, fmt.Errorf("dayplan: settings: %w", err)
	}
	settings.Reset = saved
	return s.withFocusStyle(ctx, userID, settings)
}

// dayPlanSettings is the user's whole setting for the plan: the hours, the
// reset and the focus style, each its default when never saved (R101,
// FS-KK5FT R6, FS-BQ6GA R25).
func (s *Service) dayPlanSettings(ctx context.Context, planID, userID uuid.UUID) (Settings, error) {
	settings, err := s.settings.DayPlanSettings(ctx, planID, userID)
	if err != nil {
		return Settings{}, fmt.Errorf("dayplan: settings: %w", err)
	}
	if settings.Reset, err = s.resets.DayPlanReset(ctx, planID, userID); err != nil {
		return Settings{}, fmt.Errorf("dayplan: reset: %w", err)
	}
	return s.withFocusStyle(ctx, userID, settings)
}

// validDailyMinutes reports whether m is unset or within R94's range and step.
func validDailyMinutes(m *int) bool {
	return m == nil || (*m >= MinDailyMinutes && *m <= MaxDailyMinutes && *m%DailyMinutesStep == 0)
}
