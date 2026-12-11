---
id: I-KP5R3-20
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 20: an Arrowheads group (none, one end, both) for selected lines and the next arrow"
---
Implements FS-KP5R3 §Change: Arrowheads

## What to Build

The style panel gains an **Arrowheads** segmented group after Width: None, One end, Both
(buttons "Arrowheads none/one end/both", tooltips "None"/"One end"/"Both", icons `Minus`,
`MoveRight`, `MoveHorizontal` from `lucide-react`).

- **Shows (R92):** with a selection holding at least one line, reading only the lines (no heads
  = None, exactly one head at either end = One end, two = Both, differing = `MIXED`); hidden for
  a selection with no line; with nothing selected, the Current arrowheads.
- **Picks on a selection (R93):** one change, one undo step, one save. None clears both flags;
  Both sets both; One end gives a headless line an end head, takes the start head off a
  two-headed line, and leaves a one-headed line (start-only included) alone. A pick that changes
  no line is no change.
- **The next arrow (R94):** every pick becomes the Current arrowheads (starting One end each
  mount). The Arrow tool draws and previews with it, replacing `LINE_TOOL_ARROWS.arrow`; the
  Line tool stays headless.
- **R95:** no stored-format change; a mid-gesture pick changes only the Current arrowheads.
  Update the stale doc comments (`ArrowFlags` "set only by the tool", `StylePanel` "No arrowhead
  toggles").

## Acceptance Criteria

- [ ] One selected line shows the group; boxes or text alone hide it; nothing selected shows it
      with One end pressed on a fresh mount.
- [ ] Headless reads None; end-only and start-only read One end; two heads read Both; a mixed
      pair presses none.
- [ ] Both on a headless line: two heads, one undo step; Undo restores it.
- [ ] None on three lines and a rectangle: every line headless, rectangle untouched, one step,
      one save.
- [ ] One end: two-headed → end only; start-only → unchanged (no step, no save); headless → end
      head.
- [ ] After Both with nothing selected, the Arrow tool draws and previews two heads; after None,
      a headless line; the Line tool is always headless.
- [ ] A reloaded drawing keeps every line's heads; the stored line's fields are unchanged.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Arrowheads: R91–R95.

## Files Expected

- `client/src/drawing/model/style.ts`, `style.test.ts` (the Current arrowheads and choices)
- `client/src/drawing/model/restyle.ts`, `restyle.test.ts` (lines read and write the choice)
- `client/src/drawing/model/shape.ts` (doc comment)
- `client/src/drawing/editor/editorState.ts`, `editorState.test.ts`
- `client/src/drawing/ui/StylePanel.tsx`, `StylePanel.test.tsx`
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`

## TDD Approach

- RED: `restyle` with `{ arrowheads: 'one' }` on a start-only line returns the same `shapes`
  (no change); on a two-headed line, `startArrow: false, endArrow: true`.
- GREEN: the arrowheads mapping in `restyle.ts`.
