package dayplan

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"
)

// orderSchemaName names Order my day's structured-output schema in the
// request.
const orderSchemaName = "day_plan_order"

// orderSchema is the strict JSON schema Order my day's model answers in
// (FS-BQ6GA R6): the refs it was given, in order, each with a why. That every
// given ref appears exactly once cannot be said in a schema; parseOrder
// checks it.
var orderSchema = json.RawMessage(fmt.Sprintf(`{
  "type": "object",
  "additionalProperties": false,
  "required": ["order"],
  "properties": {
    "order": {
      "type": "array",
      "maxItems": %d,
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["ref", "why"],
        "properties": {
          "ref": {"type": "string", "description": "a to-do's ref exactly as given, e.g. e1"},
          "why": {"type": "string", "description": "one short line, under 15 words: why this to-do sits here"}
        }
      }
    }
  }
}`, MaxCustomEntries))

// maxWhyLen bounds a why, in characters once trimmed (R6). The prompt asks
// for under 15 words; this is the stored ceiling, so one member's item text
// cannot steer a shared plan's order into storing a long reason.
const maxWhyLen = 160

// orderedRef is one to-do of the model's order: the ref it was given and its
// why, trimmed.
type orderedRef struct {
	Ref string `json:"ref"`
	Why string `json:"why"`
}

// parseOrder decodes the model's order over refs, the refs the prompt gave.
// It is valid iff it parses, every ref in it is one of refs, every one of refs
// appears exactly once, and every why, once trimmed, is non-blank (R6) and at
// most maxWhyLen characters.
// Anything else is an error, never repaired.
func parseOrder(content string, refs []string) ([]orderedRef, error) {
	var out struct {
		Order []orderedRef `json:"order"`
	}
	if err := json.Unmarshal([]byte(content), &out); err != nil {
		return nil, fmt.Errorf("output is not valid JSON for the schema: %w", err)
	}
	if out.Order == nil {
		return nil, errors.New("output has no order array")
	}
	given := make(map[string]bool, len(refs))
	for _, r := range refs {
		given[r] = true
	}
	seen := make(map[string]bool, len(out.Order))
	for i, o := range out.Order {
		switch {
		case !given[o.Ref]:
			return nil, fmt.Errorf("order has an unknown ref %q", o.Ref)
		case seen[o.Ref]:
			return nil, fmt.Errorf("order has ref %q twice", o.Ref)
		}
		seen[o.Ref] = true
		why := strings.TrimSpace(o.Why)
		switch {
		case why == "":
			return nil, fmt.Errorf("order gives ref %q no why", o.Ref)
		case utf8.RuneCountInString(why) > maxWhyLen:
			return nil, fmt.Errorf("order gives ref %q a why over %d characters", o.Ref, maxWhyLen)
		}
		out.Order[i].Why = why
	}
	if len(seen) != len(refs) {
		return nil, fmt.Errorf("order has %d of the %d refs", len(seen), len(refs))
	}
	return out.Order, nil
}
