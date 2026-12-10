---
id: I-MKX8V-1
status: in-progress
implements: FS-MKX8V
blocked_by: []
labels: [feature]
title: "FS-MKX8V slice 1: search box narrows both readings, with the match wash"
---
Implements FS-MKX8V §Requirements (R1–R11, R14–R18, R21)

## What to Build

The first visible slice: type in the Items header and the long-term list narrows to what
matches, in the Milestones grid and the Checklist list, with matches washed in coral. One
behaviour end to end: pure matcher → search state in `Todo` → filtered, ordered, paged groups →
wash in both drawings → empty state and clearing.

- **Matcher** (new `client/src/lib/itemSearch.ts`): pure, no React. Trimmed, case-insensitive,
  whole-phrase query (R4, R5). Exact = substring of the name (R6). Fuzzy = in-order subsequence
  scored for contiguity with gap penalties, accepted at or above a threshold, tried only for
  queries of at least `FUZZY_MIN_QUERY` characters (R7). Threshold, minimum length and weights
  are exported named constants (tunables). A group-level function takes the grouped rows and a
  name function and returns the surviving groups, ordered exact-tier then fuzzy-tier, plan order
  within each (R9, R10), plus the set of matched item ids. Names come from `itemName()` in
  `lib/noteText.ts` (R3).
- **Search box** (`client/src/components/Todo.tsx`): `type="search"` input named "Search items"
  in the Items header beside the type filter and the View toggle, long-term list only, absent in
  Settings and Archived (R1, R2). A × "Clear search" button while it holds text; × keeps focus;
  Escape clears (R18).
- **Composition** (`Todo.tsx`): search runs over `rowGroups` (after the type filter, R14) and
  before `pageSlice` (R15). Any query change sets the page to 1. `readMilestones(todos)` and the
  progress strip are untouched (R16).
- **Wash** (`Todo.tsx` list rows; `client/src/components/ChecklistGrid.tsx` takes the matched-id
  set): `bg-primary/20` on each matched row, on a milestone card's title row, on a top-level note
  card's text, on a step row. A card shown only for a matching step has no wash of its own
  (R11). Token classes only.
- **Empty result** (`Todo.tsx`): `No items match "<q>"` with a "Clear search" action (R17). The
  empty-plan invitation and the filter-empty texts keep precedence (FS §Edge States).
- **Not persisted** (R21): component state only; cleared when `planId` changes and when the list
  is left for Settings or Archived. Nothing written to storage, the URL or the API.

Collapse and bounded-card behaviour while searching (slice 2) and drag / add (slice 3) are not
in this slice: until then a collapsed group can still hide a matching step.

## Acceptance Criteria

- [ ] `itemSearch.test.ts`: case and surrounding whitespace ignored; whitespace-only is no
      query; substring → exact; "dply" fuzzily matches "Deploy to prod"; a short query's letters
      scattered across a long name do not match; queries under `FUZZY_MIN_QUERY` never match
      fuzzily; a multi-word query is one phrase; an empty name never matches.
- [ ] Group ordering: groups with an exact match (item or child) precede fuzzy-only groups,
      plan order within each tier; children stay in plan order; a group shows when only a child
      matches.
- [ ] A note matches on `itemName()` only: a word past the first line of a summary-less body
      does not match.
- [ ] The search box renders in the Items header in both readings, not in Settings or Archived,
      with the accessible name "Search items".
- [ ] Typing narrows the grid and the list; matched rows carry `bg-primary/20`; a card shown only
      for its step has no wash on the card.
- [ ] Search ANDs with All / Notes / Checklist; changing either keeps the other.
- [ ] On page 2, typing a query returns to page 1; paging counts only the searched groups.
- [ ] The progress strip's "N of M milestones" is identical with and without a query.
- [ ] No match shows `No items match "<q>"`; "Clear search", ×, and Escape each clear the query.
- [ ] Switching plan, or opening Settings or Archived and returning, starts with an empty query;
      nothing is written to `localStorage`.
- [ ] No new dependency in `client/package.json`; no file outside `client/` changes.
- [ ] `npm test`, `npm run lint`, `npm run build` pass in `client/`.

## Blocked By

None

## Spec Reference

FS-MKX8V §Requirements R1–R11, R14–R18, R21; §User Stories 1–4, 7–16, 19–22; §Edge States
(whitespace query, short query, Notes filter, empty plan, filter-empty, rename/tick/archive while
searching, shared plan, design tension).

## Files expected to touch

- `client/src/lib/itemSearch.ts` (new)
- `client/src/lib/itemSearch.test.ts` (new)
- `client/src/components/Todo.tsx`
- `client/src/components/ChecklistGrid.tsx`
- `client/src/components/Todo.search.test.tsx` (new)
- `client/src/components/ChecklistGrid.test.tsx`

## TDD Approach

- RED: `itemSearch.test.ts` — "dply" against "Deploy to prod" is fuzzy; "dp" against it is no
  match; "PROD " against it is exact.
- GREEN: the subsequence scorer and threshold in `itemSearch.ts`.
- RED: `Todo.search.test.tsx` — typing a step's title leaves only its milestone card, whole,
  with the step row washed.
- GREEN: search state in `Todo`, filtering `rowGroups` before paging, matched ids into
  `ChecklistGrid`.
