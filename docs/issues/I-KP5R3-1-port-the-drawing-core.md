---
id: I-KP5R3-1
status: done
implements: FS-KP5R3
blocked_by: []
labels: [feature]
title: "FS-KP5R3 slice 1: port the sketch drawing core (model, editor, input, clipboard, document format) into the client, no UI, no backend"
---
Implements FS-KP5R3 §Requirements (R1–R6)

## What to Build

The editor's logic, ported from the sketch trial with its tests. It has no canvas, no UI, no
route and no server. It can start at once.

Source: `~/Documents/Code/Trials/sketch-trial/runs/mine/web/src`. Destination:
`client/src/drawing/`.

- **`model/`**: shapes, geometry, bounds, hit testing, selection, marquee, move, resize, restyle,
  labels, text, arrowheads, paste, delete, style. Port it whole with its `*.test.ts`.
- **`editor/`**: `editorState` and `history` (undo/redo), with their tests.
- **`input/`**: the key mappers and their hooks (clipboard, delete, enter, escape, select all,
  undo/redo), with their tests. Every hook ignores key events whose target is an input, textarea
  or contenteditable (R3), as sketch's do. Keep that.
- **`clipboard/`**: `inMemoryClipboard`, with its test.
- **`document/drawingDocument.ts`**: the v3 parse/serialize from sketch's
  `persistence/drawingDocument.ts`, pure, without the v1/v2 migration (R4). `parse` answers
  `missing | ok | unreadable`. Port the v3 round-trip and unreadable cases of its test.
  (It sits outside the charter's listed dirs, but it is the document's serializer, the format
  the servers store opaquely. Noted in the FS Background.)

Port rules:
- Imports are rewritten to `@/drawing/...` or relative paths inside `client/src/drawing/`.
- Nothing imports from sketch's `persistence/` (beyond the document module), `session/`,
  `boards/`, `sharing/`, `tokens/`, `theme/`, `cosmos/`, `api/` or `App.tsx` (R5).
- No new npm runtime dependency (`client/package.json` `dependencies` unchanged).
- Match the client's lint and TS strictness (`npm run lint`, `npm run build` type-check).
  Fix what they flag in the port. Don't relax rules.
- Behaviour unchanged: the sketch tests are the oracle. Change a test only to fix an import path
  or a vitest/jsdom difference, and say which in the PR.

## Acceptance Criteria

- [ ] `client/src/drawing/{model,editor,input,clipboard,document}/` exist with their ported tests,
      all passing under `npm test`.
- [ ] v3 serialize → parse returns the same shapes. Malformed JSON, a wrong version or a bad shape
      parses as `unreadable`. An empty or absent string parses as `missing`.
- [ ] No import reaches a sketch module outside the port list. No new runtime dependency.
- [ ] `npm run lint` and `npm run build` pass.

## Blocked By

None

## Expected files

- `client/src/drawing/model/*` (new, with tests)
- `client/src/drawing/editor/*` (new, with tests)
- `client/src/drawing/input/*` (new, with tests)
- `client/src/drawing/clipboard/*` (new, with tests)
- `client/src/drawing/document/drawingDocument.ts` + test (new)

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R1–R6; §User Stories 4–8; §Acceptance Criteria "Editor and look" (first
three); charter Bounds (port list).

## TDD Approach

- RED: copy sketch's `model/shape.test.ts` and `document` round-trip test in first. They fail on
  missing modules.
- GREEN: port the modules they import, then work outward through the remaining suites.
