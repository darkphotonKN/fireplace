---
id: I-BQ6GA-5
status: done
implements: FS-BQ6GA
blocked_by: []
labels: [feature]
title: "FS-BQ6GA slice 5: FireIntelligence's draw asks for flow order and a reason that says why it sits there (FS-02JBZ change)"
---
Implements FS-BQ6GA §Requirements R27–R31, §Amendments to FS-02JBZ (A1)

## What to Build

The FireIntelligence draw comes out ready for Focus, with no extra call (C2).

- **Prompt** (`internal/dayplan/prompt.go`, `systemRules`): replace "Put overdue items and nearer
  due dates first, both in the order of groups and within a group. Items under the plan's focus
  come next." with R27's flow-order rule (groups and entries read top to bottom in the order to do
  them; a prerequisite before what needs it, e.g. shopping before cooking, theory before practice;
  where nothing depends on anything, overdue and nearer due dates first, then the plan's focus).
  Keep the due-revisions rule as it is. Replace the reason rule with R28's.
- **Schema** (`schema.go`): reason description → "one short line: why today, and why at this
  point" (R29). Nothing else.
- **Unchanged and asserted** (R30): `parseGenerated`, `validate`, the rules draw, the rule gate, the
  hash, pinning. The system message stays byte-identical across calls.

No proto, contract or client change: safe to run in parallel with anything.

Expected files:
- `services/insights-service/internal/dayplan/prompt.go`, `prompt_test.go`, `schema.go`
- `services/insights-service/internal/dayplan/testdata/` golden prompt files, if `prompt_test.go`
  compares against them
- `services/insights-service/internal/insights/prompt_text_test.go` only if it pins day plan rules

## Acceptance Criteria
- [ ] The system rules carry the flow-order and positional-reason rules; the old due-date-first
      sentence is gone; the due-revisions rule is unchanged.
- [ ] The schema's reason description is updated; its shape is unchanged.
- [ ] Validation, rules-draw and hash tests pass unchanged.
- [ ] Tests pass.

## Blocked By
None

## Spec Reference
FS-BQ6GA §Requirements R27–R31, §Amendments to FS-02JBZ A1; FS-02JBZ §Change: Draw in flow order.

## TDD Approach
- RED: a prompt test asserting the system message contains the flow-order rule.
- GREEN: the new rule text.
