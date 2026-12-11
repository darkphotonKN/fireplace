---
id: I-KP5R3-29
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 29: Enter is a new line in both editors, modified Enter finishes, with a hint"
---
Implements FS-KP5R3 §Change: Enter is a new line

## What to Build

- **One finishing rule (R127, R128).** A small pure helper beside the editors (e.g.
  `ui/finishKey.ts`): Enter with ⌘, Ctrl, Alt or Shift, not composing (`isComposing` or
  `keyCode` 229), is a finish; plain Enter is not. Both editors use it: `TextEditor` commits on
  it, `LabelEditor` commits on it, each `preventDefault` + `stopPropagation`. Plain Enter is left
  to the textarea in both (the Label editor stops finishing on it; Shift+Enter stops being its
  new line).
- **Unchanged (R129).** Escape finishes a text and cancels a Label; blur rules stay.
- **Hint (R130).** While an editor is open, "⌘↵ to finish" on a Mac (platform string matching
  Mac, iPhone or iPad), "Alt↵ to finish" elsewhere; just below the editor's box (left-aligned for
  text, centred under a Label), `text-xs`, muted foreground, not zoom-scaled,
  `pointer-events: none`; the textarea's `aria-describedby` points at it. The platform test
  lives in the helper and takes the platform string as input so it is testable.
- Update the components' doc comments (the Label editor's "Enter finishes and Escape cancels",
  the line Label's "breaking only at Shift+Enter").

## Acceptance Criteria

- [ ] Text editor: Enter types a new line; ⌘/Ctrl/Alt/Shift+Enter each finish with the text kept
      and no extra new line.
- [ ] Box and line Label editors: Enter types a new line; ⌘/Ctrl/Alt/Shift+Enter each finish; a
      line Label finished with a new line paints on two lines.
- [ ] A finishing Enter is prevented and stopped (the page's "Enter edits the selected shape"
      doesn't reopen the editor).
- [ ] Escape and click-outside behave as before in both editors.
- [ ] A composing Enter neither finishes nor is prevented.
- [ ] The hint reads "⌘↵ to finish" for a Mac platform string and "Alt↵ to finish" otherwise,
      shows below the open editor, is its textarea's description, keeps its size at 200%, and is
      gone after the finish.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

None

## Spec Reference

FS-KP5R3 §Change: Enter is a new line: R127–R130.

## Files Expected

- `client/src/drawing/ui/finishKey.ts` (new), `finishKey.test.ts` (new)
- `client/src/drawing/ui/TextEditor.tsx`, `TextEditor.test.tsx`
- `client/src/drawing/ui/LabelEditor.tsx`, `LabelEditor.test.tsx`
- `client/src/drawing/DrawingEditor.test.tsx` only if an existing test pressed Enter to finish a
  Label

## TDD Approach

- RED: `isFinishKey({ key: 'Enter', metaKey: true, … composing: false })` is true; plain Enter is
  false; `finishHint('MacIntel')` is "⌘↵ to finish", `finishHint('Win32')` "Alt↵ to finish".
- GREEN: the helper, then the two editors' `onKeyDown` and the hint element.
