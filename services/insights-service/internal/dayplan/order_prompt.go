package dayplan

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/darkphotonKN/fireplace/services/insights-service/internal/guided"
	"github.com/google/uuid"
)

// orderRules is Order my day's system message (FS-BQ6GA R5): byte-identical
// across calls, so a stable prefix can hit the prompt cache. Prompt prose may
// say "milestone"; no type or field here does (ADR-0014).
const orderRules = `You order one user's to-dos for today in Fireplace, a productivity app.

You get the plan's type and focus, then the to-dos, one JSON object per line: a ref, the to-do's text, and the milestone it belongs to (null when it has none).

Return every ref exactly once, in the order a person would do these to-dos today:
- Put a to-do before any to-do that needs it done first (shopping before cooking, theory before practice questions).
- When nothing stands out, any order is fine, even a near-random one.
- Give every to-do one why: one short line, under 15 words, saying why it sits at this point in the order.
- Copy refs exactly as given. Never invent, drop or repeat one.`

// orderPromptInput is everything Order my day's user message is built from:
// the plan's type and focus, its tree for the milestones' texts, and the
// called set in position order.
type orderPromptInput struct {
	Profile PlanProfile
	Tree    guided.PlanTree
	Called  []Entry
}

// orderLine is one called entry as the model sees it. Field order is the
// serialization order.
type orderLine struct {
	Ref       string  `json:"ref"`
	Text      string  `json:"text"`
	Milestone *string `json:"milestone"`
}

// orderRef is the short ref of the called set's i-th entry: e1, e2, … in
// position order (R5, S2), mapped back to entries server-side.
func orderRef(i int) string {
	return fmt.Sprintf("e%d", i+1)
}

// buildOrderPrompt assembles Order my day's prompt (R5): the fixed system
// rules, then the plan's type and focus and one line per called entry (its
// ref, its text, and its parent item's text when the parent is in the plan
// tree, else null). Nothing else: no item tree, no snippets, no ticked entries.
func buildOrderPrompt(in orderPromptInput) Prompt {
	parents := make(map[uuid.UUID]string, len(in.Tree.Items))
	for _, it := range in.Tree.Items {
		parents[it.ID] = it.Description
	}
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	for i, e := range in.Called {
		line := orderLine{Ref: orderRef(i), Text: e.Text}
		if e.ParentItemID != nil {
			if text, ok := parents[*e.ParentItemID]; ok {
				line.Milestone = &text
			}
		}
		// Encoding a struct of strings cannot fail.
		_ = enc.Encode(line)
	}

	var b strings.Builder
	b.WriteString("PLAN TYPE: ")
	b.WriteString(orNone(in.Profile.Type))
	b.WriteString("\nPLAN FOCUS: ")
	b.WriteString(orNone(in.Profile.Focus))
	b.WriteString("\nTO-DOS (one JSON object per line):\n")
	b.Write(buf.Bytes())
	fmt.Fprintf(&b, "REQUEST: Order these %d to-dos for today. Return every ref exactly once, each with its why.", len(in.Called))
	return Prompt{System: orderRules, User: b.String()}
}
