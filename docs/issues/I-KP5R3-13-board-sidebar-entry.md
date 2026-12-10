---
id: I-KP5R3-13
status: done
implements: FS-KP5R3
blocked_by: [I-KP5R3-5]
labels: [feature]
title: "[SUPERSEDED by FS-3YT0H, I-3YT0H-4] FS-KP5R3 slice 13: the Drawing board's entry in the sidebar menu"
---
> **SUPERSEDED, closed without building (2026-12-11).** The owner picked navigation variant C
> (charter D15): the board's way in is the board item in the **top bar**, not a sidebar entry. It is
> specified by FS-3YT0H (R4, R27) and built by **I-3YT0H-4** (the board item). FS-KP5R3 R25 now
> points there. `status: done` here means closed, not built. Do not
> develop this issue.

> (Historical, before D15) HELD: waiting on the owner's `/variants` pick. Do not run `/develop` until the pick is
> recorded (as a `## Change:` on FS-KP5R3, or in the coordinator's charter). Charter default D13:
> the entry's placement and presentation are the owner's choice. This slice must not be developed
> before then.

Implements FS-KP5R3 §Requirements (R25)

## What to Build

The sidebar gets a way to `/board`, placed and presented as the owner picked. Until the pick, the
board is reached by its address only.

To fill in from the pick: where it sits in the sidebar menu (relative to Home, the plans list and
the drawer); how it looks (icon, label, any state it shows); how it behaves in the docked, hidden
and narrow-drawer states (FS-S6WVY, FS-49CQ2). Charter Out still holds: no drawing counts per plan
in the sidebar.

## Acceptance Criteria

- [ ] Matches the picked variant in the docked sidebar, the hidden state and the narrow drawer.
- [ ] It is a real link to `/board`, reachable by keyboard, with an accessible name.
- [ ] No per-plan drawing counts.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By

- **External:** the owner's variants pick for the sidebar entry (charter D13).
- I-KP5R3-5 (the `/board` route exists)

## Expected files (provisional, confirm against the pick)

- `client/src/components/Sidebar.tsx` (+ `Sidebar.test.tsx`)
- possibly `client/src/components/PlansDrawer.tsx`, `PlansPanel.tsx`

Regenerates contract: no. Touches no in-flight file.

## Spec Reference

FS-KP5R3 §Requirements R25; §Decisions D13; §Out of Scope (presentation by the owner's pick).
