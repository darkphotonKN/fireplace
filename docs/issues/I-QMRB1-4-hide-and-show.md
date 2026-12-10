---
id: I-QMRB1-4
status: done
implements: FS-QMRB1
blocked_by: [I-QMRB1-3]
labels: [feature]
title: "FS-QMRB1 slice 4: hide Recommended videos and widgets, and show them again from the hidden list"
---
Implements FS-QMRB1 §Requirements (R28)

## What to Build

In edit mode, a hideable block can be hidden from its handle, and the edit bar lists every
hidden block that can be shown, each with **Show**. This is also how a widget gets onto the
page, since every widget starts hidden.

**Model.** Add `hide(layout, id)`, `show(layout, id)` and `showable(layout, registry)` to
`client/src/lib/planLayout.ts`:
- `hide` moves a hideable id to `hidden`. Hiding a section with widgets leaves those widgets in
  its place as a widget row. A row left empty disappears. Always-on ids can't be hidden.
- `show` gives a section a row of its own at the bottom, and a widget a new widget row of its own
  at the bottom.
- `showable` returns `videos` if hidden, plus hidden widgets with a registry entry (R22). An
  unbuilt widget is never listed.

**UI.** A **Hide** button in `BlockHandle` for `videos` and widgets only ("Hide Recommended
videos"). A hidden list in `EditBar` with one **Show** per `showable` entry. Both go through
`useLayoutSave` like any other change. Hiding a widget calls its on-hidden action from
`client/src/components/widgets/registry.ts`, where it has one (R22, FS-7VZMC R4). Showing
`videos` mounts it, which fetches then (R21); hiding it unmounts it, and a late answer renders
nothing.

Files expected to touch:
- `client/src/lib/planLayout.ts`, `client/src/lib/planLayout.test.ts`
- `client/src/components/planLayout/{BlockHandle.tsx,EditBar.tsx}` + tests
- `client/src/app/plan/[planId]/layout.test.tsx` (hide and show of videos, and the fetch)

## Acceptance Criteria

- [ ] Hide is offered on `videos` and widgets only, never on Day plan, Items or Schedule.
- [ ] Hiding a section with widgets leaves a widget row in its place; a row left empty disappears.
- [ ] The hidden list shows `videos` when it's hidden and only widgets with a registry entry; an id missing from the registry is never listed.
- [ ] Hiding a widget calls its on-hidden action once; hiding one without an action calls nothing.
- [ ] Show puts a section in a row of its own at the bottom, and a widget in a widget row of its own at the bottom.
- [ ] Hiding `videos` unmounts it; showing it again calls `getSuggestedVideos` once.
- [ ] Each hide and show saves through the debounced path.
- [ ] Every result of `hide` and `show` passes `isValid`.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Blocked By

I-QMRB1-3 (the edit bar, the handle and the save path).

## Spec Reference

FS-QMRB1 §Requirements R28 (with R21, R22); §Acceptance Criteria › Client: edit mode (the hide
and hidden-list and on-hidden items); §Edge States (hidden videos shown again, hiding videos
mid-fetch, only some widgets built). User stories 7, 8, 23, 24.

## TDD Approach

- RED: `hide(layout, 'videos')` on a row where `videos` has a widget beside it leaves a widget
  row holding that widget in the same place.
- GREEN: `hide`, then `show` and `showable`, then the UI.
