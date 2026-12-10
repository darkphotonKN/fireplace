---
id: I-7VZMC-1
status: done
implements: FS-7VZMC
blocked_by: []
labels: [feature]
title: "FS-7VZMC slice 1: the widget kit (frame, registry, on-hidden actions) and the Pomodoro, P2 Strip"
---
Implements FS-7VZMC §Requirements R1–R18

## What to Build

The foundation every widget mounts through, and the first widget on it. Client only, no backend.

**Widget kit** in `client/src/components/widgets/`:
- A widget frame (title header, body, the design guideline's card surface and tokens) that
  lays out from 300px to full width (R2, R7).
- A registry keyed by exactly `pomodoro`, `scratchpad`, `today_tally`, `break_reminder`: title,
  component, and an optional on-hidden action (R1, R3, R4). This slice lands the shape and the
  `pomodoro` entry; slices 3–5 add theirs. The ids are fixed here.
- FS-QMRB1's layout mounts widgets only through this registry and calls the on-hidden action
  when it hides one or reads a layout with one hidden. Wiring that call is FS-QMRB1's; this
  slice exposes it.

**Pomodoro state module** (`client/src/lib/pomodoro.ts`, no React): the stored state of R10
under `fireplace:pomodoro` with a version field (R6); play/pause, reset and skip (R12); the
mode advance on running out, idle, no auto-start (R9, R13); count-once-per-end-time with one
idempotent read-modify-write (R14); local-midnight rollover of today's count (R15); pause for
the on-hidden action (R16); an in-tab subscription plus the `storage` event for other tabs
(R11). It also exposes "today's rounds" and "is a break running", which slices 4 and 5 read
(R51). All times are computed from the stored end time against an injectable clock.

**Pomodoro widget** (`client/src/components/widgets/Pomodoro.tsx`): the P2 Strip (R17): mode
label ("Focus · round 3 of 4", "Short break", "Long break", plus "Focus done" / "Break over"),
`mm:ss` in ~54px `tabular-nums` digits, one progress bar, four round pips, icon buttons
Play/Pause, Reset, Skip to next (`lucide-react`), "N today". No sound (R13). Accessible names
and a polite mode-change announcement (R18). Reduced motion respected (R7).

## Acceptance Criteria

- [ ] The registry holds the four fixed ids; the `pomodoro` entry has its on-hidden action.
- [ ] Fresh browser: "Focus · round 1 of 4", 25:00, empty bar, first pip marked, "0 today".
- [ ] Start / Pause / Start resumes from the remaining time; Reset restores full time, idle,
      round and count unchanged; Skip advances by R9 without counting.
- [ ] A focus round running out counts once and shows Short break (Long break after round 4)
      at full time, idle, "Focus done"; a break running out shows the next focus round, "Break
      over".
- [ ] Faked clock past the end time with the tab hidden: correct time on return, counted once.
- [ ] Two simulated tabs processing the same finished round: count +1 exactly; a reload doesn't
      recount; a round that ended with no tab open counts once at the next load.
- [ ] Yesterday's stored count reads "0 today"; pips unchanged.
- [ ] On-hidden pauses a running timer at its remaining time and leaves idle/paused alone.
- [ ] Remounting with another plan id shows the same timer.
- [ ] Corrupt or unknown-version storage reads as fresh; blocked storage works for the page.
- [ ] Renders without overflow at 300px and at full width, checked visually in a browser at
      both widths in both themes and recorded in the change's report, not as a unit test.
      *Coordinator decision (charter), review round 1.*
- [ ] `client/package.json` dependencies unchanged; `npm test`, `npm run lint`, `npm run build`
      pass.

## Blocked By

None

## Spec Reference

FS-7VZMC §Requirements R1–R18; §User Stories 1–10, 28–31; §Acceptance Criteria "Widget kit",
"Pomodoro"; §Edge States Pomodoro rows.

## Predicted files

`client/src/components/widgets/{WidgetFrame.tsx, registry.ts, Pomodoro.tsx, Pomodoro.test.tsx}`,
`client/src/lib/pomodoro.ts`, `client/src/lib/pomodoro.test.ts`.

## TDD Approach

- RED: state-module test: a running focus round whose end time has passed, processed twice (two
  "tabs" over one storage), leaves today's count at 1.
- GREEN: the idempotent advance keyed on the last counted end time.
