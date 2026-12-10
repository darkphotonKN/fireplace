// Package planlayout owns the plan page layout (FS-QMRB1 R1–R13): one layout
// per account, which sections and widgets show below the title card and in
// what arrangement. It is a client-only preference, so it lives in the gateway
// in its own table keyed by user id (ADR-0021), not on users (ADR-0020).
package planlayout

// Section ids (FS-QMRB1 R1). Stable: they are what the stored layout holds.
const (
	DayPlan  = "day_plan"
	Items    = "items"
	Schedule = "schedule"
	Videos   = "videos"
)

// Widget ids (FS-QMRB1 R1).
const (
	Pomodoro      = "pomodoro"
	Scratchpad    = "scratchpad"
	TodayTally    = "today_tally"
	BreakReminder = "break_reminder"
)

// Side values (FS-QMRB1 R3).
const (
	SideLeft  = "left"
	SideRight = "right"
)

// sections and widgets are the whole v1 vocabulary (R1), in default order.
var (
	sections = []string{DayPlan, Items, Schedule, Videos}
	widgets  = []string{Pomodoro, Scratchpad, TodayTally, BreakReminder}
)

// alwaysOn sections can move but never hide (R2). Every other id is hideable.
var alwaysOn = map[string]bool{DayPlan: true, Items: true, Schedule: true}

func isSection(id string) bool { return contains(sections, id) }
func isWidget(id string) bool  { return contains(widgets, id) }

func contains(ids []string, id string) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}

// Layout is the layout document (R3): rows top to bottom, plus the hidden ids.
// It is also the JSONB value stored per user.
type Layout struct {
	Rows   []Row    `json:"rows"`
	Hidden []string `json:"hidden"`
}

// Row is a section with up to two widgets beside it, or a row of one or two
// widgets with no section (R3, R4a). Side places the widget column; it only
// means something on a section row with widgets.
type Row struct {
	Section string   `json:"section,omitempty"`
	Widgets []string `json:"widgets"`
	Side    string   `json:"side"`
}

// Default is today's page (R5): the four sections, each alone, and every
// widget hidden.
func Default() Layout {
	rows := make([]Row, 0, len(sections))
	for _, s := range sections {
		rows = append(rows, Row{Section: s, Widgets: []string{}, Side: SideRight})
	}
	return Layout{Rows: rows, Hidden: append([]string{}, widgets...)}
}
