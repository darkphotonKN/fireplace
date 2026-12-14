---
id: I-KP5R3-45
status: done
implements: FS-KP5R3
blocked_by: []
labels: [enhancement]
title: "FS-KP5R3 slice 45: a Margin toggle beside collapse-all that hides drawings, tethers and clips from the All reading, remembered per device in localStorage"
---
Implements FS-KP5R3 §Change: Margin drags that land, and a margin toggle (§Requirements R217–R220, §Acceptance Criteria, §Edge States)

## What to Build

- **Storage** (R219): a small guarded helper (new `client/src/lib/marginVisibility.ts`, modelled
  on `lib/collapsedGroups.ts`): key `planMargin`, `"hidden"` while hidden, anything else shown;
  every touch in try/catch, failure means shown. One key for all plans. Read after mount (first
  paint shown), as `VIEW_KEY` is. No cross-tab sync.
- **The toggle** (R217): in `Todo.tsx`'s toolbar straight after collapse-all, before Archived,
  styled as collapse-all, accessible name "Margin", `aria-pressed` while shown, tooltip "Hide
  the margin" / "Show the margin". Offered only in the long-term list under All, any reading or
  width, while the plan has a live drawing.
- **Hidden** (R218): under All, drawings are left out of what is drawn in every reading (no
  margin reading, so the grid is today's card grid; no woven tiles in the fold; no indented rows
  in the list), no thumbnails fetched, search under All skips drawings. Moves still go through
  the whole-set helpers, so hidden drawings ride with their row (R57). Drawings, Notes and
  Checklist filters and the Drawings pill count unchanged.
- **Arrival** (R220): `#drawing-<id>` for a live drawing while hidden shows the margin (and
  stores it) before the existing arrival runs.

## Acceptance Criteria

- [ ] The toggle appears after collapse-all under All on a plan with a live drawing; not under
      other filters, in the archived view, or on a plan with no drawings.
- [ ] Hidden: no margin, header, tiles, clips, woven tiles or drawing rows under All in either
      reading or width; no thumbnail requests; search under All doesn't match a drawing.
- [ ] Drawings filter still lists them with the count.
- [ ] Hidden, a row moved, then shown: its drawings are still beside it.
- [ ] Survives a reload and applies to every plan; with `localStorage` throwing, the margin shows
      and the toggle works for the session.
- [ ] `#drawing-<id>` while hidden shows the margin and runs the arrival.
- [ ] Tests: the helper's own test (`lib/marginVisibility.test.ts`), `components/Todo.drawings.test.tsx`
      (or a new `Todo.margin-toggle.test.tsx`); `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None. It edits `Todo.tsx` (toolbar, the All filtering, the arrival effect), as slices 43, 44 and 47
do: schedule it apart from them in the same worktree.

## Spec Reference

FS-KP5R3 §Change: Margin drags that land, and a margin toggle: R217, R218, R219, R220; amends G26,
R67, R68, R71, R72.

Files expected: new `client/src/lib/marginVisibility.ts` and `client/src/lib/marginVisibility.test.ts`,
`client/src/components/Todo.tsx`, `client/src/components/Todo.drawings.test.tsx` or a new
`client/src/components/Todo.margin-toggle.test.tsx`.

## TDD Approach

- RED: the helper returns shown when `getItem` throws, and hidden for `"hidden"`.
- GREEN: the helper; then in the Todo test, clicking "Margin" removes the margin and the tiles
  and a remount keeps it hidden.
