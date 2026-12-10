---
id: I-7VZMC-5
status: open
implements: FS-7VZMC
blocked_by: [I-7VZMC-1]
labels: [feature]
title: "FS-7VZMC slice 5: the Break reminder: interval clock, held during Pomodoro breaks, pulse and toast with Snooze and Dismiss"
---
Implements FS-7VZMC §Requirements R40–R52

## What to Build

The `break_reminder` widget. Client only.

- **State module** (`client/src/lib/breakReminder.ts`, no React): the interval (30/45/60/90,
  default 60) and the clock under `fireplace:break-reminder` with a version field (R6, R40); a
  due time while running, the remaining time while held; start on show unless a live clock is
  stored; a due time more than one interval old restarts, one less old is due at once (R41);
  held while the Pomodoro is running a break, read through slice 1's Pomodoro module only (R42,
  R51); Snooze +10 min, Dismiss restarts, an interval change restarts and clears due (R45, R46);
  off on hide with the interval kept (R52); cross-tab through the `storage` event (R45, R48).
  Injectable clock.
- **Widget** (`client/src/components/widgets/BreakReminder.tsx`): "Next break in N min", "Held
  during your break", the interval picker (R43); the due state pulses (primary ring, static
  under reduced motion) with "Time to stand up and stretch.", Snooze 10 min and Dismiss (R44,
  R50); checked at least once a second and on visibility change (R49).
- **Toast**: one per due time per tab through the existing `use-toast` / `Toaster`, with the
  same line and Snooze / Dismiss as its `action` (R44). The Toaster's timing is not changed; the
  widget stays due until acted on.
- Register `break_reminder` with its on-hidden action in slice 1's registry.

## Acceptance Criteria

- [ ] A first show starts 60 min; the picker offers 30/45/60/90 and survives a reload.
- [ ] Fake timers at the due time: the widget pulses with both actions; exactly one toast.
- [ ] Snooze → due 10 min later; Dismiss → a full interval; either clears due in a simulated
      second tab.
- [ ] A running Pomodoro break holds the clock; ending, pausing or skipping it resumes it.
- [ ] An interval change restarts the clock and clears due.
- [ ] A stored due time more than one interval old restarts on load; less old is due at once.
- [ ] On-hidden clears the clock and due state and keeps the interval; hidden never toasts.
- [ ] Reduced motion → static highlight; renders at 300px and full width.
- [ ] `npm test`, `npm run lint`, `npm run build` pass; no new dependency; no browser
      notification API used.

## Blocked By

I-7VZMC-1 (widget kit and the Pomodoro state module)

## Spec Reference

FS-7VZMC §Requirements R40–R52; §User Stories 23–27, 29; §Acceptance Criteria "Break
reminder"; §Edge States break reminder rows.

## Predicted files

`client/src/lib/breakReminder.ts` (+ test),
`client/src/components/widgets/{BreakReminder.tsx, BreakReminder.test.tsx, registry.ts}`.

## TDD Approach

- RED: with a Pomodoro short break running, advancing the fake clock past the due time leaves
  the reminder not due.
- GREEN: the hold read from the Pomodoro module.
