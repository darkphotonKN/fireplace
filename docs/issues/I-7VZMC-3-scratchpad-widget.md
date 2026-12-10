---
id: I-7VZMC-3
status: open
implements: FS-7VZMC
blocked_by: [I-7VZMC-1, I-7VZMC-2]
labels: [feature]
title: "FS-7VZMC slice 3: the Scratchpad widget: load, debounced autosave, the length limit and the conflict view"
---
Implements FS-7VZMC §Requirements R27–R34

## What to Build

The `scratchpad` widget on slice 1's frame and registry, over slice 2's endpoints.

- `client/src/api/scratchpad.ts`: thin wrappers over the generated client for get and put;
  `VERSION_CONFLICT` added to the `ErrorCode` list (with a calm message) in
  `client/src/api/client.ts` (R34).
- `client/src/components/widgets/Scratchpad.tsx` (given the plan id): load on mount and on plan
  change, "Loading…", a failed load with Retry, 404 "This plan isn't reachable." (R27); the text
  box labelled "Scratchpad", placeholder "Capture a stray thought…", growing to a cap (R28).
- Autosave about 800ms after the last keystroke, and at once on blur and on unmount or plan
  switch with unsaved text; one save in flight, later edits saved from the returned version;
  "Saving…" / "Saved" (R29).
- A count past 9,000 code points; over 10,000 a destructive count, "Too long to save", autosave
  holds, no truncation (R30).
- On `VERSION_CONFLICT`: re-read and show the conflict view (their text read-only above your
  editable draft, Keep mine / Use theirs, stacked at 300px), with autosave held meanwhile (R31).
- Re-read on window focus only when nothing is unsaved and no save is in flight (R32).
- Other save failures keep the text with Retry; a 404 on save shows the unsaved text read-only
  (R33). Branch on `code` only.
- Register `scratchpad` in slice 1's registry.

## Acceptance Criteria

- [ ] Loading, failed read with Retry, and 404 states as R27.
- [ ] Fake timers: one save about 800ms after the last keystroke; at once on blur and unmount;
      "Saving…" then "Saved".
- [ ] Edits during a save are saved after it, from the returned version.
- [ ] Count past 9,000; over 10,000 destructive, "Too long to save", no request sent.
- [ ] A 409 re-reads and shows the conflict view; Keep mine saves the draft from the new
      version; Use theirs replaces the draft; no autosave meanwhile.
- [ ] Window focus re-reads only when clean.
- [ ] A failed save keeps the text with Retry; a 404 on save shows the unsaved text read-only.
- [ ] Types come from the generated client only; renders at 300px and full width.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

I-7VZMC-1 (widget frame and registry), I-7VZMC-2 (the endpoints and the regenerated client)

## Spec Reference

FS-7VZMC §Requirements R27–R34; §User Stories 11–17; §Acceptance Criteria "Scratchpad
(client)"; §Edge States scratchpad client rows.

## Predicted files

`client/src/api/scratchpad.ts` (+ test), `client/src/api/client.ts`,
`client/src/components/widgets/{Scratchpad.tsx, Scratchpad.test.tsx, registry.ts}`.

## TDD Approach

- RED: a save answered 409 makes the widget re-read and show both the newer text and the draft.
- GREEN: the conflict branch on `code === 'VERSION_CONFLICT'`.
