package planlayout

import (
	"errors"
	"testing"
)

func sectionRow(section string, side string, ws ...string) Row {
	return Row{Section: section, Widgets: append([]string{}, ws...), Side: side}
}

func widgetRow(ws ...string) Row {
	return Row{Widgets: append([]string{}, ws...), Side: SideRight}
}

// FS-QMRB1 R4: one case per clause of the row rule, plus the layouts it must
// accept. The clause the error names is the first one broken.
func TestValidate_RowRule(t *testing.T) {
	full := Layout{
		Rows: []Row{
			sectionRow(DayPlan, SideLeft, Pomodoro, TodayTally),
			sectionRow(Items, SideRight, Scratchpad),
			widgetRow(BreakReminder),
			sectionRow(Schedule, SideRight),
			sectionRow(Videos, SideRight),
		},
		Hidden: []string{},
	}
	core := func(extra ...Row) []Row {
		return append([]Row{sectionRow(DayPlan, SideRight), sectionRow(Items, SideRight), sectionRow(Schedule, SideRight)}, extra...)
	}

	tests := []struct {
		name   string
		layout Layout
		want   error // nil means valid
	}{
		{"default", Default(), nil},
		{"widgets on both sides and a widget row", full, nil},
		{"videos and every widget left out entirely", Layout{Rows: core(), Hidden: []string{}}, nil},
		{"widget row of two", Layout{Rows: core(widgetRow(Pomodoro, Scratchpad)), Hidden: []string{Videos}}, nil},

		{"(a) empty row", Layout{Rows: core(widgetRow()), Hidden: []string{}}, ErrRowShape},
		{"(a) three widgets beside a section", Layout{Rows: []Row{
			sectionRow(DayPlan, SideRight, Pomodoro, Scratchpad, TodayTally), sectionRow(Items, SideRight), sectionRow(Schedule, SideRight),
		}, Hidden: []string{}}, ErrRowShape},
		{"(a) widget row of three", Layout{Rows: core(widgetRow(Pomodoro, Scratchpad, TodayTally)), Hidden: []string{}}, ErrRowShape},
		{"(a) a widget in the section slot", Layout{Rows: core(Row{Section: Pomodoro, Widgets: []string{}, Side: SideRight}), Hidden: []string{}}, ErrRowShape},
		{"(b) a section among the widgets", Layout{Rows: []Row{
			sectionRow(DayPlan, SideRight, Items), sectionRow(Schedule, SideRight),
		}, Hidden: []string{}}, ErrTwoSections},
		{"(c) an id twice across rows", Layout{Rows: core(widgetRow(Pomodoro), widgetRow(Pomodoro)), Hidden: []string{}}, ErrDuplicateID},
		{"(c) an id in a row and in hidden", Layout{Rows: core(sectionRow(Videos, SideRight)), Hidden: []string{Videos}}, ErrDuplicateID},
		{"(d) an always-on section missing from the rows", Layout{Rows: []Row{
			sectionRow(DayPlan, SideRight), sectionRow(Items, SideRight),
		}, Hidden: []string{}}, ErrAlwaysOnMissing},
		{"(d, e) an always-on section in hidden", Layout{Rows: []Row{
			sectionRow(DayPlan, SideRight), sectionRow(Items, SideRight),
		}, Hidden: []string{Schedule}}, ErrNotHideable},
		{"(f) an unknown id in a row", Layout{Rows: core(widgetRow("clock")), Hidden: []string{}}, ErrUnknownID},
		{"(f) an unknown section in a row", Layout{Rows: core(sectionRow("notes", SideRight)), Hidden: []string{}}, ErrUnknownID},
		{"(f) an unknown id in hidden", Layout{Rows: core(), Hidden: []string{"clock"}}, ErrUnknownID},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := Validate(tt.layout)
			if tt.want == nil {
				if err != nil {
					t.Fatalf("Validate = %v, want valid", err)
				}
				return
			}
			if !errors.Is(err, tt.want) {
				t.Fatalf("Validate = %v, want %v", err, tt.want)
			}
		})
	}
}
