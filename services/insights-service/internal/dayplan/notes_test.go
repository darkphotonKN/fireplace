package dayplan

import (
	"strings"
	"testing"
	"time"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// FS-PGG2N R45, FS-KP5R3 R61: the day plan reads items through the plan
// tree, which leaves notes and drawings out, so a long note or an added
// drawing changes neither the day plan's prompt nor its plan-state hash, and
// so never triggers a regeneration.
func TestDayPlan_ANoteOrDrawingChangesNeitherPromptNorHash(t *testing.T) {
	tf := newTreeFixture()
	date := time.Date(2026, 10, 25, 0, 0, 0, 0, time.UTC)
	profile := PlanProfile{Type: "learning", Focus: "Graphs"}
	longBody := strings.Repeat("a very long note body ", 400)

	withLongNote := tf.items()
	for i := range withLongNote {
		if withLongNote[i].ID == tf.note {
			withLongNote[i].Description = longBody
		}
	}
	withDrawing := append(tf.items(), guided.PlanItem{ID: uuid.New(), Description: "Whiteboard of the BFS frontier", Type: "drawing", Scope: "longterm"})
	before := guided.NewPlanTree(tf.items())
	a := buildPrompt(promptInput{Tree: before, Profile: profile, Date: date})

	for name, tt := range map[string]struct {
		items []guided.PlanItem
		text  string
	}{
		"a long note":     {withLongNote, "very long note body"},
		"a drawing added": {withDrawing, "Whiteboard"},
	} {
		after := guided.NewPlanTree(tt.items)
		if (planState{Tree: before, Profile: profile, Date: date}).hash() != (planState{Tree: after, Profile: profile, Date: date}).hash() {
			t.Fatalf("%s changed the day plan's state hash", name)
		}
		b := buildPrompt(promptInput{Tree: after, Profile: profile, Date: date})
		if a != b || strings.Contains(b.User, tt.text) || strings.Contains(a.User, "remember the visited set") {
			t.Fatalf("%s: its text reached the day plan's prompt", name)
		}
	}
}
