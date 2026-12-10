---
id: I-BQ6GA-8
status: done
implements: FS-BQ6GA
blocked_by: [I-BQ6GA-7]
labels: [feature]
title: "FS-BQ6GA slice 8: the Spotlight, Up next and Deck focus styles"
---
Implements FS-BQ6GA §Requirements R43, R52, R59, R60, R62, R65, R66, R70

## What to Build

The other three styles behind `FocusView`'s switch on `settings.focusStyle`, same props as Path, so
the choice is presentation only (U4). No hook or section change.

- **Spotlight** (`FocusSpotlight.tsx`, R59): one to-do fills the quiet card; eyebrow ("Start here"
  / "Next up") and counter; large text, italic why; "You skipped this earlier."; actions; a slim
  segmented progress bar (done filled, current tinted).
- **Up next** (`FocusUpNext.tsx`, R60): the current to-do (no bar), then "Up next" with the next two
  numbered and faded, a "skipped" tag where it applies, "+ N more" and " · incl. skipped".
- **Deck** (`FocusDeck.tsx`, R62): up to three stacked cards (offset, scaled); actions on the top
  one; Done flies it off right, Skip tucks it under, the state change after ~300 ms, immediate with
  `prefers-reduced-motion`; "Back from the bottom of the stack."; "N more in the stack". CSS
  transitions only, no dependency.
- `FocusView` maps `spotlight | up_next | path | deck`, unknown → Path (R70).
- Each style keeps R65's accessibility and fits 375px (R66).

Expected files:
- `client/src/components/FocusSpotlight.tsx`, `FocusUpNext.tsx`, `FocusDeck.tsx` (new)
- `client/src/components/FocusView.tsx`, `FocusView.test.tsx`

## Acceptance Criteria
- [ ] Each style renders its layout from the same queue with the same three actions and counter.
- [ ] Skipped cues per R52 in each.
- [ ] Deck's animation is skipped under reduced motion and never double-applies an action.
- [ ] An unknown style renders Path.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-BQ6GA-7

## Spec Reference
FS-BQ6GA §Requirements R59, R60, R62 (and R43, R52, R65, R66, R70); User Stories 17, 30.

## TDD Approach
- RED: Up next with five queued, one skipped among the last three, shows "+ 2 more · incl. skipped".
- GREEN: `FocusUpNext`.
