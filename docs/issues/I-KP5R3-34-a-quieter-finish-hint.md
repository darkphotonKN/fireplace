---
id: I-KP5R3-34
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 34: a smaller finish hint that fades, shown on a first edit or when stuck"
---
Implements FS-KP5R3 §Change: A quieter finish hint

## What to Build

- **Smaller (R147).** `ui/FinishHint.tsx`: `text-[0.6875rem]` instead of `text-xs`; words, place,
  muted colour and `pointer-events-none` as now.
- **Fades (R148).** Shown fully for 2.5 s, then a 0.5 s opacity fade, then unmounted; with
  `prefers-reduced-motion: reduce`, gone at 2.5 s without the fade. The textarea's
  `aria-describedby` names the hint only while it is mounted.
- **First edit only (R149, R151).** A small hook shared by both editors (e.g.
  `ui/useFinishHint.ts`) decides on open: show if `localStorage` has no
  `drawingFinishHintSeen:<userId>` (or `drawingFinishHintSeen` with no user), writing it at
  once; storage that throws means no hint on open. `BoardPage.tsx` and `PlanDrawingPage.tsx` read
  `useAuth().user?.id` and pass it down through `DrawingEditor` to the editors as an optional
  prop. The editor stays auth-free (R6).
- **Stuck triggers (R150).** Pure, testable counting beside `ui/finishKey.ts`:
  - plain Enter (no ⌘, Ctrl, Alt or Shift, not composing, not `repeat`) counts toward three in a
    row. Any other key except a lone modifier, a paste, a cut or a composition resets it.
  - a ⌘, Ctrl or Alt combination counts toward two when its key isn't a modifier, it isn't
    composing, repeating or a finishing Enter, it isn't in the ordinary editing list (A, C, X, V,
    Z, Shift+Z, Y, the arrows, Home, End, Page Up, Page Down, Backspace, Delete), and the text is
    unchanged after it.
  - reaching either shows the hint again (or restarts its 2.5 s) and zeroes both counts. Counts
    are per edit. Nothing here prevents or stops a key.
- **Unchanged (R152).** `isFinishKey`, Escape and blur behaviour, the hint's words and platform
  test.

## Acceptance Criteria

- [ ] The hint is 11px, muted, no pointer events, R130's words and place; same size at 200%.
- [ ] No record: opening the text editor shows the hint, writes `drawingFinishHintSeen:<id>`, and
      `aria-describedby` names it. At 2.5 s it fades; at 3 s it is gone along with
      `aria-describedby`. Reduced motion: gone at 2.5 s, no fade.
- [ ] Record present: neither editor shows the hint on open.
- [ ] A first Label edit uses up the first showing for text too.
- [ ] No user uses `drawingFinishHintSeen`; another account gets its own first showing.
- [ ] `localStorage` throwing: no hint on open; the triggers still work.
- [ ] Three plain Enters in a row re-show it (and type three new lines); Enter, a letter, Enter,
      Enter doesn't; a held Enter counts once.
- [ ] Two of ⌘S, Ctrl+S, ⌘K or Ctrl+J re-show it. ⌘A, ⌘C, ⌘X, ⌘V, ⌘Z, ⌘⇧Z, Ctrl+Y, Alt+Left,
      ⌘Right and Alt+Backspace don't count, and nor does an Alt combination that types a
      character.
- [ ] A trigger while it is showing restarts the 2.5 s; counts reset after a showing and don't
      carry to the next edit.
- [ ] No counted key is prevented or stopped; modified Enter, Escape and click-outside behave as
      R127–R129 state.
- [ ] `BoardPage` and `PlanDrawingPage` pass the signed-in user's id.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None. It shares `ui/TextEditor.tsx` and `ui/LabelEditor.tsx` with I-KP5R3-32 (overlapping files,
no dependency).

## Spec Reference

FS-KP5R3 §Change: A quieter finish hint: R147–R152 (amends R130).

## Files Expected

- `client/src/drawing/ui/FinishHint.tsx`
- `client/src/drawing/ui/finishKey.ts`, `finishKey.test.ts` (the stuck counting), and/or a new
  `ui/useFinishHint.ts` with its test
- `client/src/drawing/ui/TextEditor.tsx`, `TextEditor.test.tsx`
- `client/src/drawing/ui/LabelEditor.tsx`, `LabelEditor.test.tsx`
- `client/src/drawing/DrawingEditor.tsx`, `DrawingEditor.test.tsx`
- `client/src/drawing/BoardPage.tsx`, `BoardPage.test.tsx`
- `client/src/drawing/PlanDrawingPage.tsx`, `PlanDrawingPage.test.tsx`
- Read only: `client/src/context/AuthContext.tsx` (`useAuth`)

## TDD Approach

- RED: the counter reports "show" after three plain Enters, not after Enter, "a", Enter, Enter;
  "show" after two ⌘S, not after ⌘A then ⌘C; presses with `repeat` set don't count.
- GREEN: the pure counter, then the hook (storage plus timers, fake timers in tests), then
  FinishHint and the editors, then the pages passing the user id.
