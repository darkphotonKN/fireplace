# FS-MKX8V: Search a plan's items and milestones

> Status: work-order · SPECIFICATION.md: client `## Checklists` "Search a plan's items and milestones" → this FS · Related ADRs: docs/adr/0014-milestones-are-a-client-reading-of-items.md · Related FS: FS-0007 (collapse), FS-0008 (paging, type filter, page jumps R16/R17), FS-0009 (drag, Move up / Move down), FS-FSFEC (milestones, progress strip R16, fit-first bounded card), FS-PGG2N (a note's card text), FS-F6AEE (duplicate)

**Client only.** No HTTP, gRPC, database, contract, generated-client or proto change, so this
FS carries no `## API surface` section. No new npm dependency. The client already holds every
long-term item of the plan; search is a view concern layered on top, as the type filter and
paging are (ADR-0014: milestones are a client reading of items).

## Summary

A plan with many milestone cards and items makes one hard to find. The long-term Items header
gets a search box. Typing narrows the Milestones grid and the Checklist list to the top-level
items that match or hold a match, each shown whole, with every matching row washed in the
brand's coral. Matching is forgiving: an exact phrase finds it, and so does the same phrase with
letters left out.

## Requirements

Decision source: every requirement below is a **charter default** the owner approved up front
(charter stage 2, decisions D1–D11; not challenged in `challenge-me`). Each carries its decision
number and reason. A requirement marked *derived* is not in the locked list; it is the reading of
a locked decision that the code forces, and its reason names the decision it follows from.

### Where it lives

1. **R1. One search box in the Items header** (D1). It sits in the header of the long-term
   Items card (`Todo.tsx`) beside the type filter "All | Notes | Checklist" and the View toggle.
   It is offered whenever the long-term list is showing, in both readings (milestone and
   checklist), and is absent in Settings and in the Archived list. *Reason: that is the primary
   section the owner named.*
2. **R2. Accessible name and controls** (D1, D7). The input is `type="search"` with the
   accessible name "Search items" and the placeholder "Search items". While it holds text, a ×
   button (accessible name "Clear search") sits inside it. Styled from the design tokens only
   (`client/docs/design-guideline.md`).

### What it matches

3. **R3. Searched text is the item's name** (D3). Each long-term item is matched on
   `itemName(item)` (`lib/noteText.ts`): a task's `description`, a note's first line of card
   text (its summary if it has one, else its body). That covers milestone titles, step titles,
   top-level notes and notes under a milestone. A note's body beyond that first line is never
   searched. *Reason: a smaller v1. A note has no title field (client CONTEXT.md, "body"); the
   name it goes by everywhere short is `itemName()`, so that is its title for search.*
4. **R4. Normalisation** (D2). The query is trimmed; matching is case-insensitive. A query that
   is empty after trimming is **no query**: the list shows as if search were not there.
5. **R5. One phrase** (D11). The whole trimmed query is one phrase, spaces included. There is no
   splitting into words and no AND across words.
6. **R6. Exact match** (D2). An item matches exactly when its name contains the query as a
   substring.
7. **R7. Fuzzy match** (D2). An item that does not match exactly matches fuzzily when the
   query's characters occur in its name **in order** (a subsequence), and the match scores at
   or above a threshold. The score rewards matched characters that sit together and penalises
   the gaps between them, so a short query whose letters are scattered across a long name does
   not count. Fuzzy matching is only tried for queries of at least `FUZZY_MIN_QUERY` characters
   (shorter queries match exactly or not at all). The threshold, the minimum query length and
   the scoring weights are named constants in the matcher, so they are tunables: retuning them
   changes no requirement. *Reason: "fuzzy + exact" is the pairing the owner asked for. In-order
   subsequence catches a word typed with letters left out ("dply" finds "Deploy"); a substituted
   or transposed letter is not caught in v1.*
8. **R8. A pure, hand-rolled matcher** (D2). Matching lives in one pure module in
   `client/src/lib` (no React, no DOM), unit-tested with vitest. It answers, for a query and a
   name, *exact*, *fuzzy* or *no match*, and for a list of groups, which groups survive and which
   items in them matched. No dependency is added. *Reason: no dependency, easily tested.*

### What it shows

9. **R9. Whole top-level items** (D4). Search narrows the plan's top-level items: a card in the
   grid, a parent row and its children in the list. A top-level item is shown when it or **any
   of its children** match, and it is shown whole, with all of its children, matching or not.
   *Reason: the owner asked for the whole card.*
10. **R10. Exact before fuzzy** (D2). Shown top-level items are ordered in two tiers: first those
    holding an exact match (in the item or any child), then those holding only fuzzy matches.
    Within each tier they keep plan order. Children inside a shown item always keep plan order.
    *Reason: exact matches first, as decided; plan order inside a tier keeps the result
    predictable.*
11. **R11. The match wash** (D4). Every item that matched (exact or fuzzy) gets a row-level
    coral background wash from the `primary` token at low alpha (`bg-primary/20`, i.e.
    `hsl(var(--primary) / 0.2)`). Row-level means: a list row; in the grid, a step row, a
    milestone card's title row, or a top-level note card's text. A card shown only because a
    step matched carries no wash of its own. Not a raw colour, not a solid fill, not a ring.
    *Reason: the owner asked for the matches highlighted in "our classic orange", as a
    background.*
12. **R12. Matches are never hidden** (D5). While a query is active, every shown group draws
    open: a collapsed list group shows its children, a collapsed milestone card shows its steps,
    and a bounded milestone card (`lib/boundedCard.ts`) draws every row, with no done-steps chip
    and no "N more" line. This is display only: the remembered collapse state
    (`lib/collapsedGroups.ts`) is not changed and not saved, and clearing the query shows every
    group exactly as it was remembered. That holds for the add bar's Tab-nest too: nesting the
    bar under a parent that was folded before the search draws it open (as every group is) but
    saves nothing, where without a query the same gesture opens the parent and remembers it.
    When the add itself is made, R20 clears the query first, and from then on the ordinary add
    rules apply, opening the parent the item joins and remembering it, as today. *Reason: a
    hidden match defeats the search, and searching saves nothing: a fold should not change
    behind a view that draws every group open.*
13. **R13. Collapse controls rest while searching** (*derived* from D5). While a query is
    active, the per-group collapse chevrons and the header's "Collapse all / Expand all" are not
    offered. *Reason: R12 draws every group open whatever is remembered, so those controls could
    only change remembered state the user cannot see.*

### How it composes

14. **R14. AND with the type filter** (D6). Search runs over what the type filter lets through,
    grouped as the type filter already groups it (a child whose parent is filtered out stands as
    top-level, as today). Changing the type filter keeps the query; changing the query keeps the
    type filter.
15. **R15. Search before paging** (D6). Pages are cut from the searched groups, so what is paged
    is what is shown (FS-0008 R4 extended). Page sizes are unchanged in both readings. Any
    change to the query (typed, cleared, or cleared by an add) sends the list to page 1.
16. **R16. The progress strip reads the whole plan** (D6). The milestone progress strip and its
    "N of M milestones" are unaffected by search, as they are by the type filter and paging
    (FS-FSFEC R16).

### Clearing it

17. **R17. Empty result** (D7). When a query is active and nothing matches, the list area shows
    `No items match "<q>"` (`<q>` is the trimmed query) with a "Clear search" action that clears
    the query. The add bar or composer stays where it is.
18. **R18. × and Escape clear** (D7). The × button clears the query and keeps focus in the
    input. Escape while the input has focus clears the query; Escape on an already-empty input
    does nothing.
19. **R19. Reorder is off while searching** (D8). While a query is active, no item can be
    dragged: grips are absent or disabled in both readings, and the keyboard pick-up does
    nothing. FS-0009's "Move up" / "Move down" actions are not offered either (*derived*).
    Nor can a row be re-parented: Tab (indent) and Shift+Tab (outdent) on a list row or its
    rename input do nothing, and the key is swallowed as it is today, so focus stays put. The
    actions panel's "Nest under above" / "Move out", in the list and on a grid step, is not
    offered either (*derived*). Clearing the query brings all of them back. *Reason: order
    within a searched subset is ambiguous; Move up / Move down follow because they make the
    same write as a drag (FS-0009 R6.3) and so inherit the same ambiguity. This deliberately
    differs from the type filter, under which drag stays available (FS-0009 R7.1): that filter
    keeps plan order, while search reorders by tier (R10). Indent is off for the same reason:
    it picks the new parent from plan order (the unsearched rows), but search reorders groups
    by tier, so Tab could nest a result under a row the user cannot see. The panel's nest /
    move out is the pointer path to the same write (`indentTodo` / `outdentTodo`) and goes
    with the keys.*
20. **R20. Adding clears the search** (D9). Adding an item while a query is active, from the add
    bar in the checklist reading or the milestone composer in the grid, clears the query as the
    add is made, so the new item lands in the unsearched list and FS-0008 R16/R17 take the view
    to it. Nesting the add bar (Tab) or choosing the add type does not clear the query; only the
    add does. The milestone composer counts whether it is naming a new card or filling the
    card it traces: a step added through the composer clears the query too. A card's own
    "+ add step" is neither the add bar nor the composer, so it does not clear the query: its
    step lands inside a card that is on screen and stays shown (the card already held a match,
    and R9 shows it whole). *Reason: the arrival is seen, the same spirit as FS-0008 R16/R17.*
21. **R21. Not persisted** (D10). The query is component state only: never written to
    localStorage, the URL or the server. Reloading, switching to another plan, leaving the Items
    list for Settings or Archived, or leaving for a milestone or note page and coming back all
    start with an empty query.

## User Stories

1. As a plan owner with many milestones, I want to type part of a milestone's title and see only
   the cards that hold it, so that I find it without paging through the grid.
2. As a plan owner, I want a step's title to find the milestone that holds it, so that I can
   find a card by what is inside it.
3. As a plan owner, I want the found card shown whole, so that I see the step in its context
   (the milestone, its siblings, its progress).
4. As a plan owner, I want the matching rows washed in coral, so that the match stands out
   inside a card full of other steps.
5. As a plan owner, I want a match inside a collapsed group or a bounded card to show, so that
   search never finds something and then hides it.
6. As a plan owner, I want the groups I had collapsed to be collapsed again when I clear the
   search, so that searching doesn't undo how I arranged the list.
7. As a plan owner, I want "dply" to find "Deploy to prod", so that a word typed with letters
   left out still finds it.
8. As a plan owner, I want exact matches listed before loose ones, so that the thing I typed
   correctly is at the top.
9. As a plan owner, I want a short query not to light up every long title that happens to
   contain its letters somewhere, so that the results stay meaningful.
10. As a plan owner, I want the search to work the same in the Checklist reading, so that I
    don't have to switch views to search.
11. As a plan owner, I want search to respect the Notes / Checklist filter, so that I can search
    only my notes or only my tasks.
12. As a plan owner, I want results paged like the list, starting on page 1, so that a new
    search never opens on an empty or arbitrary page.
13. As a plan owner, I want the progress strip to keep showing the whole plan, so that a search
    doesn't make my plan look smaller or more finished than it is.
14. As a plan owner, I want to be told plainly when nothing matches, with a way to clear it, so
    that an empty list doesn't look like a lost plan.
15. As a keyboard user, I want Escape to clear the search, so that I can get back to the full
    list without reaching for the mouse.
16. As a mouse or touch user, I want a × in the box, so that clearing is one tap.
17. As a plan owner, I want dragging switched off while I search, so that I can't make a
    reorder whose meaning in the full list I can't see.
18. As a plan owner, I want adding an item to clear the search, so that I see the item I just
    made instead of having it vanish into a filtered list.
19. As a plan owner, I want a fresh, empty search box when I come back to a plan or reload, so
    that I never open a plan that looks half empty because of a forgotten search.
20. As a member of a shared plan, I want the same search, so that I can find items in a plan I
    work on but don't own.
21. As a plan owner, I want to tick, rename or open items from the search results as I would
    anywhere, so that search is a way to reach work, not a read-only view.
22. As a screen-reader user, I want the search box named "Search items" and the clear button
    named, so that I know what the field is and how to empty it.
23. As a keyboard user, I want Tab on a row to do nothing while I search, so that I can't nest
    a result under a row the search has hidden from me.
24. As a plan owner, I want the groups I folded to stay folded in memory when I nest the add
    bar under one while searching, so that searching never changes how I arranged the list.

## Acceptance Criteria

- [ ] A search box named "Search items" sits in the long-term Items header beside the type filter
      and the View toggle, in both readings, and is absent in Settings and Archived (R1, R2).
- [ ] The matcher in `client/src/lib` is pure and unit-tested: case-insensitive, trimmed, whole
      phrase; substring → exact; in-order subsequence at or above the threshold → fuzzy;
      scattered letters across a long name → no match; queries shorter than `FUZZY_MIN_QUERY`
      never match fuzzily (R4–R8).
- [ ] Notes are matched on `itemName()` only; a word that appears only past the first line of a
      note's body does not match it (R3).
- [ ] A top-level item shows when it or any child matches, with all its children; items holding
      an exact match come before fuzzy-only ones, plan order within each tier (R9, R10).
- [ ] Matched items carry the `bg-primary/20` row wash in both readings; a card shown only for a
      matching step has no wash of its own (R11).
- [ ] While searching, collapsed groups and bounded cards draw every row; the chevrons and
      "Collapse all / Expand all" are not offered; after clearing, every group is collapsed or
      open exactly as remembered, and nothing was written to `collapsedGroups` storage (R12, R13).
- [ ] Search ANDs with the type filter, and each keeps the other when changed (R14).
- [ ] Pages are cut from the searched groups, and any query change returns to page 1 (R15).
- [ ] The progress strip reads the same with and without a query (R16).
- [ ] No match shows `No items match "<q>"` with "Clear search", which clears it (R17).
- [ ] The × clears and keeps focus; Escape in the input clears (R18).
- [ ] While a query is active nothing can be dragged (mouse, touch or keyboard), Move up /
      Move down are not offered, Tab / Shift+Tab on a row neither indents nor outdents it, and
      the panel's "Nest under above" / "Move out" is not offered; clearing brings all of them
      back (R19).
- [ ] An add from the add bar or the milestone composer (naming or filling) clears the query,
      and the view lands on the new item's page; a card's own "+ add step" keeps the query
      (R20).
- [ ] Tab-nesting the add bar while searching writes nothing to `collapsedGroups` storage, even
      under a parent folded before the search; the add that follows clears the query, then
      opens and remembers the parent as any add does (R12, R20).
- [ ] The query is not stored anywhere; reload, plan switch, Settings / Archived and a round trip
      through a milestone or note page all start empty (R21).
- [ ] No file outside `client/` changes, and `package.json` gains no dependency.
- [ ] `npm test`, `npm run lint` and `npm run build` pass in `client/`.

## Edge States

- **Whitespace-only query:** no query (R4); no empty state, no wash, drag stays on.
- **Query of one or two characters:** exact only (R7), so "a" washes every name containing "a"
  but does not fuzzily match.
- **Type filter on Notes:** milestones are filtered out and their note children stand as
  top-level (today's grouping); search runs over those, so a note under a milestone is found as
  its own top-level row (R14).
- **Empty plan:** the first-milestone invitation (FS-FSFEC R46) or "No items yet" shows as today,
  whatever the query; there is nothing to search.
- **Type filter empties the list, then a query:** the filter-empty text ("No notes yet." /
  "No tasks yet.") wins, since the query had nothing to narrow.
- **Item renamed while searching:** results recompute from the current items, so a rename that no
  longer matches drops the item (or its card) from the results once saved.
- **Item ticked, archived or deleted while searching:** ticking doesn't change matching; archived
  and deleted items leave the results as they leave the list. If that empties the result, R17's
  empty state shows; if it empties the current page, the page clamps as today (FS-0008 R10).
- **Duplicate while searching (FS-F6AEE):** not an add from the bar or composer, so the query
  stays; the copy has the same name, so it matches and shows beside its source.
- **The add bar nested under a parent (Tab) while searching:** the target is the last group on
  the searched page (the item above the bar as drawn) and resolves over all groups as today.
  If that parent was folded before the search, it draws open (R12) but nothing is written to
  the remembered collapse state. The add then clears the query (R20), opens the parent it
  joins and remembers that, as any add does, and FS-0008 R16 jumps to the family. Shift+Tab
  in the bar still un-nests it while searching; neither key touches an item.
- **Tab or Shift+Tab on a row while searching:** nothing moves and nothing is written; focus
  stays on the row (R19).
- **A card's own "+ add step" while searching:** the query stays (R20). The step is an add, so
  the ordinary add rule applies: the card it joins is opened and remembered as today. If the
  new step's name matches and lifts the card from the fuzzy tier to the exact tier, the card
  moves with its tier, as a rename would.
- **Composer tracing a milestone while searching:** the first add (creating the milestone) clears
  the query; later steps land in the unsearched grid as today.
- **Another part of the page writes the plan's items (Day plan sections):** the re-read items are
  searched with the same query, as typed.
- **Rows the matcher can't read:** an item with an empty name never matches.
- **Very long plans:** matching is per keystroke over items already in memory; no debounce and no
  request.
- **Shared plan:** a member searches exactly as the owner does; nothing in search is
  permissioned (FS-12ZMF).
- **Design tension:** `client/docs/design-guideline.md` asks for "one coral moment per view" and
  says coral is "not large fills". Several rows can be washed at once. R11 is the owner's
  explicit ask and stands, held to a low-alpha row wash from the token, never a solid fill or a
  raw colour. A note row's text sits on `note-paper`; the wash is on the row around it.

## Out of Scope

- A toggle for "show only the matching items, not the whole card" (named by the owner as future
  work).
- The daily list (retired) and the Archived list.
- Searching across plans, semantic search, and note bodies beyond the first line of card text.
- Multi-word AND, operators, or field filters (due date, done).
- Catching substituted or transposed letters (edit-distance matching).
- Highlighting the matched characters inside a name: the wash is row-level.
- Persisting the query, or putting it in the URL.
- Any server, gateway, contract, generated-client or proto change, and any new npm dependency.
