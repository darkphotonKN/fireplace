---
id: I-Y3QMN-8
status: done
implements: FS-Y3QMN
blocked_by: [I-Y3QMN-4]
labels: [feature]
title: "FS-Y3QMN slice 8: New plan, sharing, profile editing and AI extras say Members only"
---
Implements FS-Y3QMN §Requirements (R33), §Edge States (guest opens /create-plan, policy turns a feature off for members)

## What to Build

Each control whose feature is off for the caller is disabled with the shared "Members only · sign
up free" (slice 4), or hidden where D13 allows, and never calls its operation:
- New plan (`plan_create`): sidebar plans panel, My Plans, home's focus prompt, and `/create-plan`
  (shows the members-only state, no form submits).
- Sharing (`plan_sharing`): the plan's people / share UI.
- Profile editing: the profile page (a client rule; a guest has no server-side profile gate).
- AI extras: checklist suggestion in `Todo` (`checklist_suggestions`), the note summary
  (`note_summaries`), Generate AI notes (`ai_notes`).

Decide disabled vs hidden per control by reading `can(feature)`, never by `role === 'guest'`, so a
policy change moves the UI with it.

## Acceptance Criteria
- [ ] FS §Acceptance Criteria "Client": the New plan / Share / profile / AI controls row.
- [ ] With every feature on (member), each control renders and behaves as today.
- [ ] `npm test`, `npm run lint`, `npm run build` pass.

## Blocked By
I-Y3QMN-4

## Spec Reference
FS-Y3QMN §Requirements R33; User Stories 13, 14; D6, D13.

## TDD Approach
- RED: `can('plan_create') = false` → New plan disabled with the line, and no `createPlan` on click.
- GREEN: wire `can()` into each control.

Files expected to touch:
- `client/src/components/PlansPanel.tsx` (+ test)
- `client/src/app/myplans/page.tsx`
- `client/src/components/home/FocusPrompt.tsx`
- `client/src/app/create-plan/page.tsx`
- `client/src/components/PlanSharing.tsx` (+ test)
- `client/src/app/profile/page.tsx`
- `client/src/components/Todo.tsx`
- `client/src/components/NoteSummaryBlock.tsx`, `client/src/components/NotePage.tsx`
- `client/src/components/notes/NotesContainer.tsx`
