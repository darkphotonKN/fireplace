---
id: I-QMRB1-2
status: done
implements: FS-QMRB1
blocked_by: [I-QMRB1-1, I-7VZMC-1]
labels: [feature]
title: "FS-QMRB1 slice 2: the plan page renders the account's layout, with widget slots and hidden videos not fetched"
---
Implements FS-QMRB1 §Requirements (R14–R22), §Amendments to FS-043WP

## What to Build

The plan page draws its sections from the stored layout instead of a fixed order. A user with
no stored layout sees today's page, unchanged. There's no editor yet (slice 3).

**Model (R14).** `client/src/lib/planLayout.ts`, pure and framework-free: the ids (R1), the
always-on and hideable sets (R2), `DEFAULT_LAYOUT` (R5), `isValid` (R4, mirroring the gateway's
validator), and `normalize(stored, builtWidgets)` with every rule in R14, including "a visible
widget with no registry entry goes to `hidden`". `normalize` is idempotent and returns the
default unchanged. It uses the generated `PlanLayout` types from slice 1.

**Widgets through FS-7VZMC's registry (R22).** Mount widgets **only** through
`client/src/components/widgets/registry.ts` (built by I-7VZMC-1: id → title, component, optional
on-hidden action). Define no second registry. A widget id with no entry is unbuilt: `normalize`
hides it and nothing draws it. Pass the registry (or the set of built ids) into `normalize`, so
the model stays pure.

**On-hidden on read (R22, FS-7VZMC R4).** Once the first read **succeeds**, call the on-hidden
action of every widget that the normalised layout has in `hidden` and whose entry has one, once
each (the Pomodoro pauses, the Break reminder turns off). After a failed read, call none.

**Read once (R15–R17).** `client/src/components/planLayout/usePlanLayout.ts` reads the layout once
per app load through `getPlanLayout` (slice 1), keeps it in a module-level cache shared across
plans and routes, normalises it, and exposes `{ status: 'loading' | 'ready' | 'failed', layout,
setCached }`. A failed read yields the default layout and `status: 'failed'`.

**Render (R16, R18–R21).** In `client/src/app/plan/[planId]/layout.tsx`, keep the title card as
it is and replace the fixed stack with a `PlanLayoutView`
(`client/src/components/planLayout/PlanLayoutView.tsx`):
- while `loading`, a quiet placeholder: no section mounts and no videos fetch (R16);
- rows top to bottom. A section with widgets gets a ~300px widget column on its `side` at md and
  up. A widget row splits in halves, and a lone widget takes the left half. Below md the widget
  column drops under its section and pairs stack (R18, R19);
- sections render as one flat, keyed list placed by CSS grid, so a layout change never changes a
  section's parent and never remounts it (R20). `items` holds `{children}`, so FS-043WP R3 still
  holds;
- move the Recommended videos card and its `getSuggestedVideos` effect out of `layout.tsx` into
  its own component (`client/src/components/RecommendedVideos.tsx`), mounted only when `videos`
  is in a row, so a hidden `videos` makes no call at all (R21).

Keep the existing stacking-context comments and `z-` classes on the Day plan and the title card
working (the focus and "i" tooltips).

Files expected to touch:
- `client/src/lib/planLayout.ts`, `client/src/lib/planLayout.test.ts` (new)
- `client/src/components/planLayout/{usePlanLayout.ts,PlanLayoutView.tsx}` (new) + `usePlanLayout.test.ts`, `PlanLayoutView.test.tsx` (tests mock `@/components/widgets/registry`)
- `client/src/components/RecommendedVideos.tsx` (new, moved out of the layout)
- `client/src/app/plan/[planId]/layout.tsx`, `client/src/app/plan/[planId]/layout.test.tsx`

## Acceptance Criteria

- [ ] `normalize` has one unit test per R14 bullet, is idempotent and leaves the default unchanged.
- [ ] With the default layout the page renders Day plan, Items, Schedule, Recommended videos in today's order; the existing `layout.test.tsx` expectations still pass.
- [ ] A stored layout with Schedule first renders Schedule first.
- [ ] With `videos` in `hidden`, `getSuggestedVideos` is never called.
- [ ] Until the read settles, no section mounts and `getSuggestedVideos` is not called.
- [ ] The layout is read once; moving between two plans makes no second read.
- [ ] A test widget in a mocked registry, on `left`, renders before its section at md and up and after it below md.
- [ ] No file defines a widget registry besides `client/src/components/widgets/registry.ts`.
- [ ] After a successful read, each hidden widget with an on-hidden action has it called exactly once; after a failed read, none is called.
- [ ] Route moves (`/plan/<id>`, `/m/<mid>`, `/n/<nid>`) remount no section and refetch nothing.
- [ ] Re-rendering with a layout that moves a section to another row keeps its mount count at 1.
- [ ] A failed read renders the default layout.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-QMRB1-1 (the endpoint, the generated types and `client/src/api/planLayout.ts`) and
I-7VZMC-1 (the widget registry and its on-hidden actions, FS-7VZMC R3/R4).

## Spec Reference

FS-QMRB1 §Requirements R14–R22; §Amendments to FS-043WP; §Acceptance Criteria › Client: model
and rendering; §Edge States (stored layout from another build, rule-breaking stored layout,
unbuilt widget, read fails, read slow, only some widgets built, a widget hidden on another
device, read fails while the Pomodoro runs, hiding videos mid-fetch).
User stories 1, 2, 5, 6, 8, 9, 10, 26, 27, 28, 30, 31, 33, 34.

## TDD Approach

- RED: in `planLayout.test.ts`, `normalize` of a stored layout with an unknown id, a duplicate
  and a missing `schedule`.
- GREEN: `normalize`.
- Then `layout.test.tsx`: a hidden `videos` makes no `getSuggestedVideos` call, and no section
  mounts before the read settles. Then the row rendering and the mount-count test.
