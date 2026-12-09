---
id: I-FSFEC-7
status: done
implements: FS-FSFEC
blocked_by: []
labels: [enhancement]
title: "FS-FSFEC §Change slice 7: a milestone card folds its done steps and shows five open rows"
---
Implements FS-FSFEC §Change: bounded milestone card (R48–R55, R58–R63)

## What to Build

A pure helper, `client/src/lib/boundedCard.ts`, and the grid card that reads it. The helper holds
the flag (`BOUNDED_MILESTONE_CARDS = true`, one exported constant) and the cap (5), and, given a
card's rows in plan order and a set of kept ids, returns the folded done count, the drawn rows and
the overflow count: open rows are task steps not done plus every note step; the window is the
first 5 open rows, never re-sorted; drawn rows are the window plus kept ids, in plan order; the
done count is done task steps not drawn; the overflow count is open rows not drawn. This slice
passes an empty kept set; I-FSFEC-8 fills it.

`ChecklistGrid.tsx` bounds a card when the flag is on (overridable by an optional prop, so tests
can pin either state), the card is a milestone (`milestones.get(item.id)`), and it has an
`openHref`. A bounded, expanded card draws, inside the steps list: the done line "✓ N done" (a
`Link` to the milestone page, named "N done steps: open ‹title›") when N > 0; the drawn rows; then
"+N more →" (a `Link` to the page, named "N more steps: open ‹title›") when N > 0; then the
add-step composer as today. Rows not drawn are not rendered. The steps' `SortableContext` holds
the drawn ids only. A task step's text on a bounded card clamps to 2 lines (`clampClass`,
`whitespace-pre-line break-words`, like `NOTE_ROW_CHIP`); rename still opens the input with the
full text. Note cards, non-milestones, cards without `milestoneHref`, collapsed cards, the meter,
the nudge, the composer, the trace, the menu and the Open link are unchanged. Flag off: every card
renders exactly as before this change.

Slice 7 alone makes a ticked step in the window fold away at once; I-FSFEC-8 keeps it. Both land
before the change is accepted.

## Acceptance Criteria

- [ ] Helper unit tests: open rows (tasks not done, all notes); window = first 5 open in plan order; folded done count; overflow count; kept ids drawn in plan order and excluded from both counts; empty input; ≤5 open and nothing done gives every row and zero counts.
- [ ] A milestone with 14 done and 8 open task steps draws "✓ 14 done", the first 5 open steps in plan order, and "+3 more →", above the add-step composer.
- [ ] Both links go to the `milestoneHref` URL with the names "14 done steps: open ‹title›" and "3 more steps: open ‹title›".
- [ ] Notes count as open rows: 3 open tasks and 4 notes interleaved draw the first 5 of the 7 and "+2 more →".
- [ ] Done steps with ≤5 open rows: done line, no overflow link. >5 open rows, nothing done: overflow link, no done line.
- [ ] A small card (≤5 open rows, nothing done) draws every step, no done line, no overflow link.
- [ ] Hidden steps render no checkbox, menu or grip; the step `SortableContext` holds only drawn ids.
- [ ] A step's text over two lines carries the 2-line clamp on a bounded card; Rename shows the full text.
- [ ] Note cards, a milestone card with no `milestoneHref`, and a collapsed card draw as today.
- [ ] The meter still counts every task step; an all-done milestone shows the done line, a full meter and the nudge.
- [ ] Flag off: a 14-done/8-open milestone draws all 22 steps, no done line, no overflow link, no step clamp (pinned by a test).
- [ ] Existing `ChecklistGrid` and `Todo.*` grid tests still pass; any fixture that relied on a milestone drawing its done steps or more than 5 open rows is updated to the bounded card, and says so.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client`.

## Blocked By

None

## Files expected to touch

- `client/src/lib/boundedCard.ts` (new): the flag, the cap and the pure helper
- `client/src/lib/boundedCard.test.ts` (new)
- `client/src/components/ChecklistGrid.tsx`: the steps block, the step text clamp, an optional flag override prop
- `client/src/components/ChecklistGrid.test.tsx`: bounded card and flag-off cases
- Possibly `client/src/components/Todo.*.test.tsx` fixtures (grid view) that assert on a done or sixth open step of a milestone card. `Todo.tsx` itself is not touched.

## Spec Reference

FS-FSFEC §Change: bounded milestone card: R48 (which cards), R49 (the flag), R50–R55 (rows,
window, done line, overflow, drawn rows), R58 (clamp), R59 (small cards), R60–R61 (drag and
move), R62 (unchanged), R63 (bounds); the matching Acceptance Criteria and Edge States, except
the kept-step ones (I-FSFEC-8).

## TDD Approach

- RED: `boundedCard.test.ts`, 14 done and 8 open task steps with no kept ids give done 14, the first 5 open ids, more 3.
- GREEN: the helper. Then RED in `ChecklistGrid.test.tsx`: that milestone, given `milestoneHref`, shows "✓ 14 done" and "+3 more →" links and not the sixth open step; GREEN: render from the helper. Then the flag-off pin.
