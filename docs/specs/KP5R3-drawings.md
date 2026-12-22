# FS-KP5R3: Drawing board and drawings in plans

> Status: shipped · SPECIFICATION.md: client `## Drawings` "Personal drawing board", "Save a drawing from the board into a plan", "Drawings among a plan's items"; plan-service `### Nested Items + Notes` "Drawing items and their documents"; api-gateway `## Drawings` "Drawing board stored per account", "Plan drawings and saving the board into a plan" → this FS · Also changes, with no line of its own: insights-service "Plan-context read path over gRPC" (FS-none) gains a type rule (R62) · Related FS: FS-PGG2N (a non-task item type with its own page, the closest precedent), FS-7VZMC (a gateway-local document with a version check: the scratchpad), FS-12ZMF (owner-or-member plan access), FS-FSFEC / FS-043WP (milestones, which drawings never join), FS-S6WVY (the sidebar), FS-0009 (item order), FS-3YT0H (navigation: the board's entry and `/board`'s chrome, D15) · Amended 2026-12-11 by write-a-spec for charter D15: R19, R25, D13's row, one acceptance line, one edge row and Out of Scope · Amended 2026-12-11 by write-a-spec for charter D16 (the owner's pick for D14, variant C "Margin sketches"): Summary, D5/D14 rows and a D16 row, G19, G25–G33, R26, R29, R32, R33, R35, R57, R59, R64–R74, User Stories 35–40, the held acceptance rows, edge rows and Out of Scope. Behaviour D4–D6 is unchanged · Amended 2026-12-11 for charter D17 (references only): D13/D15 rows, R19, R25, R73 and Out of Scope now name FS-3YT0H's board item and its R4/R27; no requirement changes · Amended 2026-12-11 by write-a-spec for charter D18 and D19 (the owner's defaults for the open questions): D18/D19 rows, the in-flight Background bullet, G26, G28, G31, R38, R46 (removed), R69, a new R75 (the link-only read), the matching acceptance and edge rows and the API surface · Amended 2026-12-11 by write-a-spec for charter D21 (R33's own signal): a D21 row, G33, R33, R63, a new R76 (the problem's `copy` member), R64, the save-to-plan acceptance rows, the save-to-plan and clip-note edge rows, and the API surface (createBoardCopy and updateBoardCopy errors, the problem's `copy` member, the new code). Additive · Amended 2026-12-14 by the owner: R74 and its acceptance line drop the drawing page's margin place and "Open board ↗", keeping "Clipped from your board"; R25 gains the board item's hint on the plan drawing page · Related ADRs: docs/adr/0022-drawing-documents-are-opaque-and-stored-apart.md (governing), docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0021-client-only-preferences-live-in-the-gateway.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0010-three-databases-one-postgres-instance.md, docs/adr/0009-consolidate-to-gateway-plan-insights.md, docs/adr/0007-user-edits-win.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md

## Summary

Fireplace gets a place to sketch. Every account has one **Drawing board** at `/board`, a full-
screen canvas with the tools of the sketch trial (boxes, ellipses, lines, arrows, text, labels,
styles, undo, clipboard), drawn in the fire look and saved as you go. When a sketch belongs to a
plan, **Save to plan** puts a **copy** of it into that plan as a new kind of item, a
**drawing**. The board stays **linked** to its last copy, so saving again can update that copy,
but never over edits someone made in the plan since. Inside a plan, a drawing opens full screen
in the same editor at `/plan/<planId>/d/<itemId>`, and the owner and members can edit it. The
plan's grid shows a stored **thumbnail** instead of rendering the drawing.

The behaviour and data are settled here. How the board↔plan link and a plan's drawings are
**presented** was the owner's pick from `/variants` (D14), and the pick is **margin sketches**
(D16). The plan reads as a notebook page: milestones and notes keep the wide column, and each
drawing sits in a narrow **margin** beside the item it follows in the plan's order. A **paper
clip** is the link: the board's clip note names the plan and the drawing's neighbour, and the same
clip holds the linked copy in the margin. Saving is a dialog with a mini-map of where the clip
lands. On a narrow item area the margin folds inline, and drawings become tiles among the cards.
These requirements are marked *(owner pick D16)*. Where the board sits in the navigation was
picked (D15) and is specified by FS-3YT0H, not here.

Terms: **Drawing board** (or **board**), **drawing**, **copy**, **link**, **document** and
**thumbnail** are new. They are used as this summary uses them, and routed to `domain-model` for
`client/CONTEXT.md`, `services/plan-service/CONTEXT.md` and `services/api-gateway/CONTEXT.md`.
This FS doesn't define them there.

## Background: what ships today (measured 2026-12-11, base 6783dad plus the owner's dirty tree)

- **Item types.** `checklist_items.type` is `task | note` (`chk_checklist_type`, migration
  000019). `chk_note_not_done (type = 'task' OR done = false)` already keeps every non-task
  undone. plan-service names the types in `internal/itemtype`. Its type rules sit in
  `internal/checklistitem/service.go`: create, update and list refuse any other type, and update
  holds the done, parent, convert and summary rules, `UpdateDates` and `Duplicate`. New plan-service
  packages are wired in `config/services.go`. Note comments (FS-65B3N) are a sibling package,
  served on `ChecklistService` through the `checklistServer` embedding there.
- **The owner's item cache is parked.** The Redis item cache that was in flight in
  plan-service is set aside (charter D18), so `checklistitem/service.go`, `config/services.go`
  and the rest are free to change, and no item read is cached. *(charter default D18)*
- **Readers that treat "not a note" as a task.** insights' `GetPlanContext` prompts (behind
  getChecklistSuggestion and getSuggestedVideos) write every item that isn't a note as "A
  <scope> task: …" (`internal/insights/service.go promptLine`). On the client, `lib/homeWork.ts`
  counts `type !== "note"` as work, and `ChecklistGrid` draws every top-level non-note as a
  milestone card. Readers that are already task-only: the guided plan tree and plan-state hash
  (`guided.PlanItem.InPlanTree`), day ticks, the day plan's pickable items, `lib/milestones.ts`,
  `lib/nesting.ts`.
- **Gateway.** The item response `type` is `enum:"task,note"` (`internal/gateway/plan/model.go`).
  The create and update request `type` and the list `?type=` filter are task|note too. The
  scratchpad (`internal/scratchpad`, FS-7VZMC) is the pattern for a gateway-local document: a
  version compare-and-set and `409 VERSION_CONFLICT`. Per-account tables cascade from `users`
  (`plan_layouts`, ADR-0021). Huma caps a request body at 1 MiB unless an operation raises it,
  and its own 413 currently leaves as `INTERNAL_ERROR` (`apierr.CodeForStatus`).
- **gRPC** messages are capped at 4 MiB on receive by default. No service changes that.
- **Client.** `/plan/[planId]/layout.tsx` frames every plan route (`m/`, `n/`) with the plan's
  blocks. `LayoutContent` frames every route with the sidebar. The generated client is
  `openapi-fetch` (`src/api/client.ts`), which also holds the `ErrorCode` list.
- **The sketch trial** (`~/Documents/Code/Trials/sketch-trial/runs/mine/web/src`): `model/`
  (1.2k lines), `editor/` (0.9k), `canvas/` (0.7k), `input/` (0.6k), `clipboard/`, and `ui/`
  `Toolbar`, `StylePanel`, `LabelEditor`, `TextEditor`. Each has a vitest suite. `canvas/paint.ts`
  imports `theme/cosmicThemes`. The stored format is `persistence/drawingDocument.ts`, a pure
  `{ "version": 3, "shapes": [...] }` serializer with v1/v2 migration.

## Decisions and why

### Charter defaults

From the drawings charter (`.charter/drawings.md`). The owner approved them on 2026-12-11 ("lock
and start without waiting for me"). Each is marked *(charter default Dn)* where it lands in the
requirements. None was run through challenge-me.

| # | Decision | Why |
|---|---|---|
| D1 | One Drawing board per account, stored on the server, autosaved. "New board" starts a fresh drawing, confirming first if the current one has changes not saved to a plan | Multiple boards were never discussed |
| D2 | The tools are exactly sketch's: select, rectangle, ellipse, line, arrow, text, styles, labels, resize, undo/redo, copy/cut/paste/duplicate | "The drawing work is free". A pen would be new work |
| D3 | The fire look: warm paper surface, ember dot grid and glow, ink palette from the logo (#E07A5F #F2A98A #B9583F #EC9B5F + ink) in light and dark, as Fireplace tokens | The owner liked it in the spike |
| D4 | Save to plan: a dialog with a name, a search and a picker over the plans the caller owns or is a member of. No "create a plan" inside it. With no plans it says so and links to creating one | A smaller v1 |
| D5 | Saving makes a COPY: a top-level item of type `drawing` in that plan, title = name. A confirmation with View | The owner's framing. Its presentation is now D14's, picked as D16 (the confirmation's wording and its Open, R32) |
| D6 | The board stays linked to its last copy. Saving again offers to update that copy or to pick another plan (a new copy, and the link moves). If the copy was edited in the plan since, or deleted, the update is refused with a stable code, and a new copy may be saved. Never a silent overwrite | ADR-0007 |
| D7 | A plan drawing opens full screen in the same editor at `/plan/<planId>/d/<itemId>`. Owner and members may edit. Autosave with a version check | The same access as notes (FS-12ZMF, ADR-0015) |
| D8 | Grid: thumbnail, title, edited time, "Drawing" chip. List: icon + title, no thumbnail fetched. The type filter gains "Drawings" | The owner's description of the views. The layout is now D14's. The fetch rules stay |
| D9 | The client makes the thumbnail at every save (board-to-plan and plan-editor saves), a small WebP (~480×300, aim ≤ 30 KB), stored beside the document, served by a thumbnail-only read. The grid never renders documents | A perf constraint from the discussion |
| D10 | Document cap 2 MB (the whole save body), refused with a stable code | Estimated at 1–2 MB in the discussion |
| D11 | Drawings never reach AI prompts or the plan-state hash | ADR-0019 |
| D12 | A drawing is never done. It can be archived, deleted and reordered. In v1 it can't be nested under a milestone, converted to another type, duplicated or dated | Not discussed, so the smallest v1 |
| D13 | The board is reachable at `/board`. Its sidebar entry's placement and presentation wait for the owner's variants pick. That one slice is held | The owner asked for variants. **Superseded by D15** (2026-12-11): the entry is FS-3YT0H's board item in the top bar |
| D15 | Navigation structure is variant C: the account's places on top (Home, the board item, the account), everything plan-shaped in the sidebar. `/board` keeps the top bar and a slim rail instead of "no sidebar". Presentation was picked as D17: the board item shows a plain icon, not a sketch | Owner pick 2026-12-11. Specified by FS-3YT0H |
| D14 | The PRESENTATION of the drawing↔plan link is an owner pick from variants: where the link shows (board, save flow, confirmation), how drawings are organized in a plan and what they visibly link to, and how a plan links back to its drawings. Plans stay the centre, and drawings are woven in, not bolted on. The BEHAVIOUR in D5/D6 stays locked | Added 2026-12-11, the owner's words relayed. **Picked as D16** |
| D18 | The owner's plan-service item cache is parked for this run. The in-flight-files bound is lifted, and no drawing write has a cache to invalidate (R46 removed) | Owner 2026-12-11: "forget my cache stuff just remove them" |
| D19 | Defaults for the questions the D16 fold-in left open: (Q1) a copy lands last in its plan, at MAX(sequence)+1 over the plan's top-level long-term items, set by CreateDrawing (R38); (Q2) the plan page and the drawing page learn the viewer's board link from a link-only read, `GET /api/board/link`, never the document (R75, G31); (Q3) G28 stands as written; (Q4) G26 stands as written | Owner 2026-12-11: "pick sensible defaults following best practices in the repo". MAX+1 per plan can't land a copy before older items after hard deletes, as the global COUNT+1 can; a 2 MiB document is never fetched to learn four ids |
| D16 | The link's presentation is V2 variant C, "Margin sketches": the plan reads as a notebook page, milestones and notes in the wide column, each drawing in a margin beside the item it follows in the plan's order. A paper clip is the link, and the board's clip note names the plan and the neighbour. Saving is a dialog with a mini-map of where the clip lands. Below ~900px it folds to woven tiles (V2-A). D5/D6 behaviour unchanged | Owner pick 2026-12-11 ("pick C, margin sketches, build it"). It keeps the plan the centre and still puts each drawing next to what it is about |
| D21 | R33's partial save (the copy written in the plan, the board's link not written or not advanced) gets its own signal: **503 · DRAWING_COPY_UNLINKED**, an additive code, with a problem extension member `copy` = `{planId, itemId}`. A plain **503 · SERVICE_UNAVAILABLE** from the copy operations then always means nothing was written. The update path gets its own wording, a partial save stamps touched-today, and the client's fallback lines are folded into the edge rows | Coordinator default under the owner's "best practices" (2026-12-11). A 503 that meant either "nothing written" or "the copy stands" left the client to guess from a re-read of the plan, which could report a save that didn't happen. Clients switch on `code` (ADR-0004), so the difference belongs in the code, and the copy's id in the problem |

### Gap defaults

Questions the charter leaves open at the acceptance-criteria level, settled here as the smallest
sensible v1. Each is marked *(gap default Gn)*.

| # | Question | Default |
|---|---|---|
| G1 | What the link records | On the board row: `planId`, `itemId`, `copyVersion` (the copy's document version the board last wrote or created) and `boardVersion` (the board version that was copied). Returned on every board read |
| G2 | "Edited in the plan since" | The copy's document version differs from the link's `copyVersion`. A rename, reorder or archive doesn't change the document version, so it doesn't count as an edit |
| G3 | Does updating the copy rename it? | No. An update replaces the document and the thumbnail only. The copy keeps its title, because a rename made in the plan must not be silently overwritten |
| G4 | An archived copy | Counted as gone. The update is refused, and a new copy may be saved |
| G5 | Codes | `DRAWING_TOO_LARGE` (413), `DRAWING_COPY_CHANGED` (409), `DRAWING_COPY_GONE` (409), `ITEM_IS_A_DRAWING` (400), all new. A stale autosave reuses `VERSION_CONFLICT` (409, FS-7VZMC) |
| G6 | Thumbnail format and cap | WebP. PNG is accepted only as the fallback for a browser that can't encode WebP. 100 KiB hard cap. The format is checked by its leading bytes. Required on every plan drawing save and every copy |
| G7 | Document shape | A JSON object, required. Anything else is a shape error (422). Never parsed further by a server (ADR-0022) |
| G8 | Copy title | Trimmed, 1–200 characters, decided by plan-service when the copy is created. A later rename goes through the existing item update and its existing rules |
| G9 | Board with nothing saved | A read answers no document, version 0 and no link. The editor opens empty |
| G10 | New board | Removes the board's document and link. Confirmation is needed when the board has shapes and either no link, or a link whose `boardVersion` isn't the board's current version |
| G11 | Two tabs, or two members, saving one drawing | Every save carries the version it started from. A stale one is refused and the editor shows a conflict: Load theirs, or Keep mine (save mine over theirs from the new version). Never silent |
| G12 | Autosave timing | 800 ms after the last change, at once when the tab is hidden, and before any in-app navigation. One save in flight. An unchanged document sends nothing |
| G13 | What a copy copies | The board as last stored. The client finishes any pending autosave first and names the board version it is copying. A mismatch is refused |
| G14 | Not here (plan drawing page) | Unknown, deleted, archived, not a drawing, another plan's, or an unreachable plan → "This drawing isn't here" with a link back to the plan. Network or 5xx → "Couldn't load this drawing" with Try again |
| G15 | The plan drawing page's chrome | Back to the plan, the title (click to rename), the save status. Archive and delete stay in the item's menu in the plan |
| G16 | Readers | Task-only readings leave drawings out. Prompt context carries only tasks and notes. The calendar never sees a drawing, because drawings are never dated |
| G17 | A drawing's item menu | Rename, Move up, Move down, Archive, Delete. No Duplicate, Dates, Make a task, Make a note, Indent or Outdent |
| G18 | Edited time | The item's `updatedAt`, which every drawing save bumps in the same transaction |
| G19 | Before the presentation lands (an interim between slice 11 and slice 15; the pick itself is D16) | The plan's grid and list skip drawings, so none is drawn as a task or a milestone. Every drawing is reachable at its address. The archived list shows an archived drawing's title as text, not a link. The archived-list rule outlives the interim |
| G20 | Thumbnail caching | The thumbnail read answers with `ETag` = the document version and `Cache-Control: private, no-cache`. `If-None-Match` with the current version answers 304 |
| G21 | How the thumbnail is drawn | The drawing's shapes, fitted with padding into 480×300 on the light paper with light ink, so every viewer sees the same preview |
| G22 | Leaving with unsaved changes | In-app navigation waits for the save to finish. A failed save stops it with "Couldn't save your changes" and Leave anyway. While a change is unsaved, the browser's own leave prompt is armed |
| G23 | Over the cap while drawing | Before sending, the client measures the body. Over 2 MiB, the status reads "Too large to save" and autosave holds until it fits. Nothing is ever truncated |
| G24 | An empty board | Save to plan is disabled while the board has no shapes. The server doesn't inspect shapes |

Gaps the D16 pick leaves at the acceptance-criteria level, settled the same way (marked *(gap
default Gn)*). The variant shows one sample plan, so these are the cases it doesn't draw.

| # | Question | Default |
|---|---|---|
| G25 | A drawing's **neighbour** (the item it is "beside") | The nearest live top-level item before it in the plan's top-level long-term order that isn't a drawing. Archived items don't count. Drawings with no such item before them form a **lead row**: an empty plan cell with those drawings in its margin, and the words "at the top of the margin" wherever a neighbour would be named |
| G26 | When the margin reading applies | The All filter, the grid reading, an item area at least ~900px wide (the area's own width, not the viewport's), and at least one drawing on the page. Any other case keeps today's card grid, so a plan with no drawings looks as it does today. Decided *(charter default D19)* |
| G27 | Paging with a margin | Grid pages keep counting plan-column items, as today. Each drawing rides on the page of the row it follows, and the lead row sits on page 1. The list reading pages the same way, by non-drawing rows. Drawings never split from their neighbour across a page |
| G28 | Moving a row, moving a drawing | Moving a milestone or note (Move up/down or a drag) carries the drawings that follow it, so they stay beside it. Moving a drawing moves only that drawing: Move up/down steps it one place in the top-level order, which can carry it into the row before or after. Dragging a margin tile into another row's margin places it after that row's item, at the drop point among the drawings there. Every move sends the full top-level permutation (FS-0009). Client-only. Decided *(charter default D19)* |
| G29 | A long plan in the mini-map | At most five rows. A new copy shows the target's last four rows and the ghost slot. An update shows the copy's row with one row either side. Rows left out show as "…". An empty plan shows only the ghost slot, with "This plan has no items yet" |
| G30 | Searching (FS-MKX8V) in the margin reading | The margin reading holds. A row shows when its item or any of its drawings matches. Matches carry the match wash, and a matching drawing's neighbour shows unwashed as context |
| G31 | Whose clip shows | The viewer's own board link only, from the viewer's own link-only read (`GET /api/board/link`, R75), never the whole board read. Another member's board link is never visible. A failed link read shows no clip, never an error over the plan *(charter default D19)* |
| G32 | "Opens the plan at that spot" | `/plan/<planId>#drawing-<itemId>`. The plan opens on the page holding that drawing (as an added item's page is found, FS-0008), scrolls it into view and gives it a brief highlight. An id that isn't on the plan opens the plan at the top |
| G33 | The board's clip note when the board is ahead of the copy, or the copy is gone | Ahead (the board version is past the link's `boardVersion`): a third line, "Changed since you clipped it". Gone, the copy isn't among the linked plan's live items while the plan is in the plans list: "The clip in ‹plan› is gone". Gone, the plan isn't in the plans list (deleted, or out of reach), or the copy is missing while the plans read failed so the plan's name is unknown: the plan-neutral "The clip is gone". Both with "Save to plan clips a new copy", and the note doesn't link. These are R35's states, which the variant doesn't draw. *(plan-neutral line: charter default D21, so the note never names a plan it can't see or calls a reachable plan gone)* |

## Requirements

### The editor (client, ported)

- **R1.** The drawing editor is a port of the sketch trial's `model/`, `editor/`, `canvas/`,
  `input/` and `clipboard/`, plus the `Toolbar`, `StylePanel`, `LabelEditor` and `TextEditor` pieces
  of `ui/`, together with their tests, into `client/src/drawing/`. It is the same editor on the
  board and on a plan drawing. *(charter Bounds)*
- **R2.** The tools are exactly sketch's: select (click, shift-click, marquee), rectangle, ellipse,
  line, arrow, text, stroke/fill/width/font styles, labels on boxes, resize handles, undo/redo,
  copy/cut/paste/duplicate, select all, delete, and Escape to drop the tool or the selection.
  Nothing is added. *(charter default D2)*
- **R3.** Keyboard shortcuts behave as in sketch. They act only while the canvas has focus, never
  while a text field (the title, a dialog, the label or text editor) has it.
- **R4.** The document format is sketch's v3 (`{ "version": 3, "shapes": [...] }`), ported from
  `persistence/drawingDocument.ts` as a pure parse/serialize module. The v1/v2 migration isn't
  ported, because no older documents exist. A document the editor can't read opens as "This
  drawing can't be opened" and is never overwritten by an autosave. *(ADR-0022 Decision 1)*
- **R5.** Not ported: accounts, the boards list, sharing, tokens, the cosmos starfield, the cosmic
  themes, the Vite shell, sketch's persistence and session layers. No npm runtime dependency is
  added. *(charter Bounds)*
- **R6.** The editor's state is local to the mounted editor. It reaches the server only through
  the save seam of the page that hosts it (R16, R40). The editor knows nothing about boards,
  plans or versions.

### The fire look (client)

- **R7.** The canvas is warm paper with an ember dot grid and a soft ember glow, in light and
  dark. The ink palette comes from the logo: `#E07A5F`, `#F2A98A`, `#B9583F`, `#EC9B5F`, plus an
  ink tone per theme. All of it is Fireplace tokens in `globals.css`, documented in
  `client/docs/design-guideline.md`. sketch's cosmic theme lookups in `canvas/paint.ts` are
  replaced by these tokens. *(charter default D3)*
- **R8.** A shape's stored colour is the palette value, so a drawing reads the same in either
  theme. Ink too dark for the dark paper gets sketch's halo treatment (`canvas/ink.ts`), mapped to
  the fire tokens.

### Documents, versions and the size cap

- **R9.** A **document** is the editor's JSON object. Every server stores it and returns the same
  JSON value without reading, validating or migrating it. The gateway checks only that the
  `document` member is a JSON object: anything else is `422 · VALIDATION_FAILED`. *(ADR-0022,
  gap default G7)*
- **R10.** **Size cap:** a save body (a board save or a plan drawing save, the thumbnail
  included) is at most **2 MiB** (2,097,152 bytes). The gateway raises those operations' body
  limit to exactly that and refuses a larger body with **413 · DRAWING_TOO_LARGE** before any
  gRPC call. plan-service refuses a document over 2 MiB on its own RPCs too, as `InvalidArgument`,
  as defence in depth. *(charter default D10, ADR-0022 Decision 4)*
- **R11.** The cap keeps every drawing message under gRPC's 4 MiB default in both directions. No
  service changes its gRPC message size options.
- **R12.** Every stored document has a **version**: 0 when none is stored yet, +1 per write. A
  save names the version it started from. A save from any other version writes nothing and is
  refused with **409 · VERSION_CONFLICT**. The compare and the write are one atomic statement.
  *(charter defaults D1, D7, gap default G11)*
- **R13.** A save whose document is the same JSON text as the stored one, at the current
  version, writes nothing and answers the current state.

### The Drawing board

#### Storage and API (api-gateway)

- **R14.** The board lives in api-gateway, in a new package `internal/drawingboard` and a new
  table `drawing_boards` (one migration, the next free number): `user_id` (UUID PK, `REFERENCES
  users(id) ON DELETE CASCADE`), `document` (BYTEA NOT NULL), `version` (BIGINT NOT NULL),
  `updated_at` (TIMESTAMPTZ NOT NULL), and the link: `linked_plan_id`, `linked_item_id`
  (UUID NULL, no FK, ADR-0010), `linked_copy_version`, `linked_board_version` (BIGINT NULL).
  The four link columns are all null or all set. *(charter Bounds, ADR-0021, ADR-0022 Decision
  3, gap default G1)*
- **R15.** Reading the board answers `document` (null when no row), `version` (0 when no row),
  `updatedAt` (null when no row) and `link` (null when unset). Nothing is written by a read.
  *(gap default G9)*
- **R75.** **The link-only read** (`GET /api/board/link`) answers `{link}`: the board's link (G1's
  four fields), or null when the board is unlinked or has no row. It never carries the document,
  the version or `updatedAt`, and nothing is written. The plan page and the plan drawing page
  learn the viewer's link from it (G31, R68, R74) and never call the whole board read; the board
  page keeps reading the whole board (R15, R35). *(charter default D19)*
- **R16.** Saving the board sends `{document, version}`. It follows R10, R12 and R13. The first
  save from version 0 creates the row. The user is always the verified token's. No body carries a
  user id. *(charter default D1)*
- **R17.** **New board** removes the board's row (document and link). Its answer is 204,
  whether a row existed or not. The next save starts again from version 0. A save another tab
  makes from an older version then answers 409. *(charter default D1, gap default G10)*
- **R18.** Deleting the account deletes the board (the cascade). Deleting a plan or a copy never
  touches the board. The link just points at nothing (R31).

#### On screen (client)

- **R19.** `/board` is a page for a signed-in user where the editor fills everything below the top
  bar and beside the sidebar's slim rail, with no plan blocks. The top bar stays (with the board
  item marked) and, at docked widths, the sidebar shows as its rail whatever the remembered state;
  opening it floats the panel over the canvas without moving it. Below md there is no rail, only
  the top bar's menu button and drawer. The chrome's rules are FS-3YT0H R18–R21. A signed-out
  visitor is sent to sign in, as other private routes are. *(charter default D1; owner pick D15,
  amended 2026-12-11: was "fills the viewport, with no sidebar")*
- **R20.** The board loads on mount. While it loads, the canvas is inert with a quiet loading line.
  A failed load shows "Couldn't load your board" with Try again, and the editor never opens over
  a failed load (so an autosave can't overwrite a board it didn't read).
- **R21.** Autosave follows G12. A small status reads "Saving…", "Saved", "Couldn't save · Try
  again" or "Too large to save". A failed save keeps the drawing on screen and retries on the next
  change. *(charter default D1, gap defaults G12, G23)*
- **R22.** A 409 on save shows the conflict (G11): "Your board changed in another tab." **Load
  theirs** discards this tab's unsaved changes and shows the stored board. **Keep mine** saves
  this tab's drawing from the stored version. Autosave holds while the conflict shows.
- **R23.** **New board** asks first when the board has shapes that aren't in a plan (G10): "Start a
  new board? This drawing isn't saved to a plan." with Start new and Cancel. With nothing unsaved
  to a plan it starts at once. *(charter default D1)*
- **R24.** Leaving follows G22. *(gap default G22)*
- **R25.** The way to `/board` from every page is the board item in the top bar, specified by
  FS-3YT0H (R4, R27), not a sidebar entry. This FS builds none of it. On the plan drawing page,
  where the canvas under it is a drawing too, the board item keeps its name and adds a hint on
  hover and keyboard focus, read as its description: "Your own board: a separate canvas from
  this plan drawing". *(owner pick D15, amended 2026-12-11: was "the sidebar entry waits for the
  owner's pick", D13; the hint added 2026-12-14 by the owner)*

### Save to plan: the linked copy

The behaviour below is locked (D4–D6). Where the link and its outcomes show on the board, in the
save flow and in the confirmation is the margin-sketches pick: the clip note (R64), the save
dialog with its mini-map (R65, R66) and the confirmation (R32). *(owner pick D16)*

- **R26.** **Save to plan** is offered on the board while it has shapes (G24). It asks for a
  **name** (prefilled with the link's copy title when linked, else empty) and a **plan**, chosen
  from a searchable list of the plans the caller owns or is a member of (the existing plans
  list, owned ∪ shared). It never creates a plan. With no plans it says "You don't have a plan
  yet" and links to plan creation. *(charter default D4)* It is the dialog of R65. The variant
  draws neither the name nor the search. Both stay, because D4 locks them.
- **R27.** Before saving, the client finishes any pending board autosave and sends the board
  version it is copying (G13). A mismatch is **409 · VERSION_CONFLICT** and nothing is created.
- **R28.** **A new copy** creates, in the chosen plan, a top-level item of type `drawing` titled
  with the name. Its document is the stored board's, and its thumbnail is the one the client sent
  (R50). The copy is a separate drawing: later board edits never reach it, and its edits never
  reach the board. The board's link then points at the new copy, with `copyVersion` = 1 and
  `boardVersion` = the copied board version. *(charter default D5)*
- **R29.** When the board is linked, saving offers **"Update the copy in ‹plan›"** besides choosing
  a plan for a new copy. A new copy, in any plan, the linked one included, moves the link to it.
  The earlier copy stays as it was. On screen the update reads **"Update the clip"** (R65).
  *(charter default D6; wording: owner pick D16)*
- **R30.** **Updating the copy** replaces the linked copy's document and thumbnail with the
  stored board's, from the link's `copyVersion`. It doesn't rename the copy (G3). The link's
  `copyVersion` and `boardVersion` then advance. *(charter default D6, gap default G3)*
- **R31.** Updating is refused, writing nothing:
  - **409 · DRAWING_COPY_CHANGED** when the copy's version isn't the link's `copyVersion`:
    someone edited it in the plan since (G2).
  - **409 · DRAWING_COPY_GONE** when the copy is deleted or archived, no longer a drawing, its plan
    is deleted, or the caller no longer owns or belongs to that plan.

  After either refusal the client offers a new copy instead ("The copy in ‹plan› was edited
  there since. Save a new copy?" / "The copy in ‹plan› is gone. Save a new copy?"). It never
  overwrites. *(charter default D6, ADR-0007, gap defaults G2, G4)*
- **R32.** After a successful save the user is told it is in the plan, in a toast at the foot of
  the board: a new copy reads **"Clipped into ‹plan›'s margin"**, an update reads **"Updated beside
  ‹neighbour›"** (G25). Each carries **Open**, which opens the plan at the copy (G32), and a
  dismiss. The dialog closes. *(charter default D5; presentation and wording: owner pick D16,
  replacing D5's "Linked to ‹plan› under Drawings" with View: margin sketches has no Drawings
  section to be under, and the drawing is one click on from its spot)*
- **R33.** The copy is written in plan-service first, then the link on the board row (ADR-0022
  Decision 5). If the link write fails once the copy is written (a new copy created, or the
  linked copy updated), the answer is **503 · DRAWING_COPY_UNLINKED**, and the problem carries
  the extension member **`copy`** = `{planId, itemId}`, naming the copy that stands. The board's
  link is left as it was: a new copy doesn't move it, and an update doesn't advance it, so it
  still names that copy at the old `copyVersion`. *(charter default D21)*
  - A plain **503 · SERVICE_UNAVAILABLE** from either copy operation always means nothing was
    written: the gateway answers it only when plan-service wasn't reached or refused before
    writing. The client takes the code and `copy` as given. It never re-reads the plan to guess
    which case it is in, and has no "couldn't tell whether it reached" outcome. *(charter
    default D21)*
  - **A new copy:** the dialog closes and the toast reads **"Saved to ‹plan›, but not linked"**
    with **Open** → `/plan/<planId>#drawing-<itemId>` (G32), both from `copy`. The clip note keeps
    showing the earlier link, or "Not clipped into a plan yet", which agrees with "not linked".
  - **An update:** the dialog closes and the toast reads **"Updated the copy in ‹plan›, but the
    board's link wasn't advanced. Your next update may be refused as changed."** with the same
    Open. It never says "not linked": the clip note still names that copy ("Clipped in ‹plan›",
    and "Changed since you clipped it" when the board is past the link's `boardVersion`). The
    copy's version is now past the link's `copyVersion`, so a next update is refused with
    `DRAWING_COPY_CHANGED` (R31) and the user clips a new copy. *(charter default D21)*
  - A partial save stamps touched-today: an item was created or written, so FS-KSJFR R11 rules
    here over R14 ("a failed mutation doesn't touch"). *(charter default D21)*
- **R34.** Access: the gateway asks the plan-access seam for owner-or-member on the target plan
  (new copy) or the linked plan (update). No relation on a new copy is **404 · NOT_FOUND**. On an
  update it is `DRAWING_COPY_GONE` (R31), because the plan was the user's to reach when the link
  was made. *(FS-12ZMF, ADR-0015)*
- **R35.** The board shows what it is linked to, and whether it has changes the copy lacks (the
  board version is past the link's `boardVersion`). It shows on the clip note (R64, G33). The
  data is the link on the board read (R15), the plan's name from the plans list, and the linked
  plan's items for the neighbour (R64). A link whose plan isn't in that list is shown as gone.
  *(presentation: owner pick D16)*
- **R64.** **The clip note.** In a corner of the board, over the canvas, sits a clipped paper note
  with a paper-clip mark. *(owner pick D16)*
  - Linked: **"Clipped in ‹plan›"**, then **"beside ‹neighbour›"** (G25), with an out-arrow. The
    whole note is one link that opens the plan at the copy (G32). When the plans read failed, so
    the plan's name is unknown, the first line reads **"Clipped in a plan"** and the note still
    links. *(charter default D21)*
  - Not linked: **"Not clipped into a plan yet"**, then "Save to plan puts a copy in its margin".
    It links nowhere.
  - Ahead of the copy, or gone: G33.

  The neighbour comes from the linked plan's items (the existing items list, top-level long-term),
  read when the board loads and again after each save. While that read is pending or has failed,
  the note shows without its "beside" line. It never shows an error.
- **R65.** **The save dialog.** Save to plan opens a modal centred over a scrim, in two columns.
  *(owner pick D16)*
  - **Left:** the heading "Save to plan", the name (R26), then, when linked, the update option
    first: **"Update the clip"** with "beside ‹neighbour›, in ‹plan›". Under it, "Or clip a new copy
    into a plan. The link moves to it." When not linked, "Clip a copy into a plan:" instead. Then
    the plan search and the plans, one option each: the plan's name, a "member" tag on a shared
    plan, and "Lands in the margin beside its last item". The linked plan stays in the list, since
    a new copy may go there too (R29).
  - **Right:** "Where it lands in ‹plan›", the mini-map (R66), "Plan on the left, sketches in the
    margin.", then **Cancel** and the confirm button: **Update** when the update is chosen, else
    **Clip copy**.
  - The choice starts on the update when linked, else on the first plan in the list.
  - After a refusal (R31) the dialog stays open. The update option is disabled, and its line
    becomes the refusal: "Edited in the plan since you saved, so it won't be overwritten. Clip a
    new copy instead." (`DRAWING_COPY_CHANGED`) or "The clip in ‹plan› is gone. Clip a new copy
    instead." (`DRAWING_COPY_GONE`). The choice moves to the first plan. The variant's wording
    says "into another plan". That is dropped, because R29 allows the same plan.
  - With no plans, R26's empty state replaces the plans and the mini-map.
- **R66.** **The mini-map** is a small two-column sketch of the chosen plan. The plan column lists
  its non-drawing top-level items by title, notes drawn as notes. The margin column shows a filled
  slot beside an item for each drawing that follows it. The landing spot is outlined: for an
  update, the linked copy's slot; for a new copy, a ghost slot at the end, beside the last item
  (where R38 places it). It is bounded by G29. Its data is the chosen plan's items (the existing
  items list), read when a plan is chosen. While that read is pending, the map is a quiet
  placeholder. If it fails, the map reads "Couldn't show this plan's margin", and saving still
  works. *(owner pick D16, gap default G29)*

### Drawings as plan items (plan-service)

- **R36.** `drawing` is a third item type. One plan-service migration:
  - widens `chk_checklist_type` to `('task', 'note', 'drawing')`;
  - adds `CHECK (type <> 'drawing' OR parent_id IS NULL)` and `CHECK (type <> 'drawing' OR
    (start_date IS NULL AND due_date IS NULL))`. The existing `chk_note_not_done` already keeps a
    drawing undone;
  - creates `plan_drawings`: `item_id` (UUID PK, `REFERENCES checklist_items(id) ON DELETE
    CASCADE`), `document` (BYTEA NOT NULL), `thumbnail` (BYTEA NOT NULL), `thumbnail_type`
    (TEXT NOT NULL, `image/webp` | `image/png`), `version` (BIGINT NOT NULL), `updated_at`
    (TIMESTAMPTZ NOT NULL).

  The down migration drops the table and the two checks and restores the type check (it fails if
  drawing rows exist, so they must be deleted first). `itemtype` gains `Drawing = "drawing"`.
  *(charter Bounds, ADR-0022 Decision 2)*
- **R37.** Item reads (get, list, archived, upcoming, by user, date window) return a drawing as an
  item with `type: "drawing"` and never carry its document or thumbnail. *(ADR-0022)*
- **R38.** A drawing is created only with its document, in one transaction: the item row (top-
  level, long-term, undone) and its `plan_drawings` row at version 1. The copy lands **last** in its
  plan: CreateDrawing sets its `sequence` to MAX(sequence)+1 over the plan's top-level long-term
  items (1 when there are none), in that transaction, not the global COUNT+1 the generic item
  create uses. *(charter default D19)* The generic item create can't make one: it keeps refusing any type but
  task|note, so no drawing ever exists without a document. The title is trimmed and must be
  1–200 characters (`InvalidArgument`). *(charter default D5, gap default G8)*
- **R39.** A drawing's document is read by a drawing-only read. That read answers `NotFound` for an
  item that is missing, not in the path's plan, not a drawing, or archived. *(charter default D7,
  gap default G14)*
- **R40.** Saving a drawing writes its document and thumbnail with the R12 version check
  (`Aborted` with `VERSION_CONFLICT` on a mismatch) and R13's no-op. In the same transaction it
  bumps the item's `updated_at`, which is the drawing's edited time (G18). Its `NotFound` cases are
  R39's.
- **R41.** The thumbnail is read by a thumbnail-only read (bytes, type, version), with R39's
  `NotFound` cases. *(charter default D9)*
- **R42.** The thumbnail must start with a WebP (`RIFF….WEBP`) or PNG signature and be at most
  100 KiB. Anything else is `InvalidArgument` (`400 · VALIDATION_FAILED`). *(gap default G6)*
- **R43.** **What a drawing refuses** (on the existing item operations) answers **400 ·
  ITEM_IS_A_DRAWING** (`FailedPrecondition` with the code), writing nothing:
  - `done: true`;
  - a `parent_id` on a drawing (nesting it), or a drawing as another item's parent;
  - a `type` change away from `drawing`;
  - setting either date;
  - duplicating a drawing.

  A `type: "drawing"` on create or update stays refused as today's unknown type (`400 ·
  VALIDATION_FAILED`). *(charter default D12, gap default G17)*
- **R44.** A drawing can be renamed (its `description` is its title), archived, unarchived,
  deleted and reordered through the existing item operations. Deleting it deletes its document
  (the cascade). Deleting the plan deletes both. *(charter default D12)*
- **R45.** Every RPC keeps carrying the caller as `user_id`, per the current convention pending
  ADR-0001. Plan access is the caller's to enforce (ADR-0015). plan-service only checks that the
  item belongs to the request's `plan_id` (FS-12ZMF R12).
- **R46.** *Removed 2026-12-11.* The owner's item cache is parked, so there is no cache for a
  drawing write to invalidate in this run. *(charter default D18)*

### Plan drawing endpoints (api-gateway)

- **R47.** The gateway serves a drawing's document, save and thumbnail on the plan route, behind
  the owner-or-member access check. A caller with no relation, or no such plan, gets **404 ·
  NOT_FOUND**, the same as for the plan itself. The item response's `type` gains `drawing`. The
  create and update request `type` and the list `?type=` filter stay `task | note`. *(charter
  default D7, FS-12ZMF)*
- **R48.** The thumbnail is answered as the image itself (`image/webp` or `image/png`), with G20's
  `ETag` and `Cache-Control`, and 304 for a matching `If-None-Match`. *(gap default G20)*

### Thumbnails (client)

- **R49.** The client makes the thumbnail itself, at every save that writes a plan drawing: each
  plan-editor autosave that sends a changed document, each new copy and each copy update. It
  renders the document's shapes fitted with padding into 480×300 on the light paper with light ink
  (G21), encodes WebP (quality stepped down until it fits 30 KB if it can, 100 KiB at most), and
  falls back to PNG only where the browser can't encode WebP. The board's own autosave makes no
  thumbnail. *(charter default D9, gap defaults G6, G21)*
- **R50.** The thumbnail rides in the same save body as base64, so the document and its preview
  never disagree. *(charter default D9)*

### The plan drawing page (client)

- **R51.** `/plan/<planId>/d/<itemId>` opens the drawing full screen in the editor (R1–R8),
  covering the plan page and the sidebar. It inherits plan access: the owner and members may open
  and edit it. *(charter default D7)*
- **R52.** The page loads the drawing through the drawing read. It answers G14's not-here and
  load-failure states. A document the editor can't read follows R4. *(gap default G14)*
- **R53.** The page's chrome is G15's: **Back to ‹plan›** (always `/plan/<planId>`, never history-
  back), the title (click to rename through the item update, Enter or blur saves, Esc cancels,
  empty refused as today), and the save status. *(gap default G15)*
- **R54.** Autosave follows G12 and R49. Conflicts follow R22's choices with "Someone else changed
  this drawing.". Leaving follows G22. A 404 on save shows "This drawing was deleted" with Back.
  The unsaved drawing stays on screen, read-only. *(charter default D7, gap defaults G11, G12,
  G22)*

### Drawings in a plan's readings (client)

- **R55.** The client's item types gain `drawing`, and every place that reads items branches on it
  explicitly. Nothing treats "not a note" as a task. *(gap default G16)*
- **R56.** Task-only readings leave drawings out: milestones and their progress (already),
  nesting (already), home's work, Next up and counts (`lib/homeWork.ts`), the completion nudge,
  and anything counting done or undone items. *(charter default D12, gap default G16)*
- **R57.** Until the presentation (R67–R74) lands, the plan's grid and list skip drawings, the
  archived list shows an archived drawing's title as plain text, and a drawing is reached through
  its address. The archived-list rule stays after it lands. A reorder of the visible items still sends the whole sibling set, with
  each hidden drawing kept in its relative place, because the reorder RPC refuses anything that
  isn't a permutation of the siblings (FS-0009). *(gap default G19)*
- **R58.** A drawing's item menu has Rename, Move up, Move down, Archive and Delete only. *(gap
  default G17)*
- **R59.** **How drawings are organized in a plan, and how the plan links back to them**, is the
  margin (R67–R74). *(owner pick D16)* These rules hold throughout: *(charter defaults D8, D9)*
  - a drawing's preview in a plan is its stored thumbnail (R41), never a rendered document;
  - a reading that shows no preview (D8's list reading) fetches no thumbnail;
  - a grid page fetches at most one thumbnail per drawing it shows;
  - a drawing's tile shows its title and edited time (`updatedAt`), a list row its icon and
    title (D8), and both open `/plan/<planId>/d/<itemId>`;
  - the item type filter gains **Drawings** beside All, Notes and Checklist;
  - search over a plan's items (FS-MKX8V) matches a drawing's title like any item's text (G30).
- **R60.** Drawings are never shown in the calendar (they have no dates) or the day plan.
- **R67.** **The margin reading.** Where G26 applies, the plan's top-level items are laid out in
  rows. Each non-drawing item (its milestone or note card, unchanged) sits in a wide **plan
  column**. Beside it, in a narrow **margin** (about 230px, behind a dashed rule), are the drawings
  that follow it in the plan's order (G25), stacked as tiles. A row with drawings has a short
  dashed tether from its card to its margin. Above the rows, a header reads "Plan" over the plan
  column and "Margin" over the margin. *(owner pick D16, gap defaults G25–G27)*
- **R68.** **A margin tile** is the drawing's thumbnail (R59), its title and its edited time. Tiles
  sit at a slight alternating tilt, under a degree. The viewer's own linked copy (G31) carries a
  paper clip on its top edge and the line "from your board". The tile is a real link to
  `/plan/<planId>/d/<itemId>`, apart from its menu (R58) and its drag handle. *(owner pick D16)*
- **R69.** **The plan's order is the margin.** A drawing's place in the margin is its position in
  the plan's top-level order and nothing else. No field records it. A new copy lands last in its
  plan (R38), so it sits beside the last item until it is moved, and a copy saved late may sit
  away from what it is about. Moves follow G28. Each sends the whole top-level sibling set as a
  permutation (FS-0009), with no server change. *(owner pick D16, gap default G28, charter default
  D19)*
- **R70.** **The Drawings filter** shows only drawings, in the plan's order. In the grid reading
  they are tiles in today's card grid, each captioned "beside ‹neighbour›". In the list reading
  they are rows with the drawing icon, the title and a trailing "beside ‹neighbour›". The
  Drawings pill shows how many drawings the plan has. The Notes and Checklist filters show no
  drawings and are unchanged. *(owner pick D16)*
- **R71.** **The list reading** (All) puts each drawing on its own row, indented under the item it
  follows, with the drawing icon and a muted title. The viewer's linked copy adds "from your
  board". No thumbnail is fetched. The indent is display only: a drawing stays a top-level item
  and is never nested (R43). *(owner pick D16)*
- **R72.** **The narrow fold.** On an item area under ~900px wide, the margin folds inline. In the
  grid reading each drawing becomes a tile in the card grid straight after the item it follows,
  in the plan's order (V2-A's woven tiles), with R68's content and clip. There is no margin
  header. The list reading doesn't change with width. *(owner pick D16)*
- **R73.** **The plan's way to the board** is "Board ↗" on the margin header, linking `/board`.
  Where there is no margin header (G26, R72), the top bar's board item (FS-3YT0H) is the way.
  *(owner pick D16)*
- **R74.** **The drawing page's clip.** When the drawing is the viewer's own linked copy (G31),
  R53's bar shows "Clipped from your board" under the title, as plain words. It doesn't say
  where in the margin the drawing sits and doesn't link the board: the top bar's board item
  (FS-3YT0H) is the way there. The page doesn't read the plan's items for its chrome. *(owner
  pick D16, amended 2026-12-14 by the owner: the margin place and "Open board ↗" dropped)*

### Drawings and AI (insights-service)

- **R61.** A drawing never reaches a model prompt or the plan-state hash. The guided plan tree,
  the plan-state hash, day ticks and pickable items are already task-only. That is unchanged, and
  tests pin it for `drawing`. *(charter default D11, ADR-0019)*
- **R62.** `GetPlanContext`'s prompt lines carry only tasks and notes. Any other type, `drawing`
  and any type added later, is left out instead of being written as a task. Notes stay as
  FS-PGG2N R45 has them. *(charter default D11)*

### Errors

- **R63.** New codes in `common/errcode` (additive, ADR-0004), each with a doc comment in the
  file's style:
  - `DRAWING_TOO_LARGE` (413): attached by the gateway (R10).
  - `DRAWING_COPY_CHANGED` (409): attached by the gateway when plan-service refuses the copy
    update's version (R31).
  - `DRAWING_COPY_GONE` (409): attached by the gateway (R31, R34).
  - `ITEM_IS_A_DRAWING` (400): decided by plan-service and sent as an ErrorInfo detail on
    `FailedPrecondition` (R43).
  - `DRAWING_COPY_UNLINKED` (503): attached by the gateway when the copy was written but the
    board's link wasn't written or advanced (R33). Its problem carries `copy` = `{planId,
    itemId}`. *(charter default D21)*

  `apierr` gains what it needs to answer 413 with a chosen code, and 503 with a chosen code and
  the `copy` member. Huma's own 413 on these operations leaves as `DRAWING_TOO_LARGE`, not
  `INTERNAL_ERROR`. The client's `ErrorCode` list gains all five, and the client branches on
  `code`, never `detail`.
- **R76.** **The problem's `copy` member** *(charter default D21)*. The gateway's one problem
  model (ADR-0004) gains an optional extension member `copy`, an object with `planId` and
  `itemId` (uuids, both required inside it), named in the contract's camelCase like the link's
  own fields (`DrawingBoardLink`). It is present only on `DRAWING_COPY_UNLINKED` and omitted on
  every other problem, so every other error body is byte-for-byte as before. `code` and
  `errors` stay as ADR-0004 has them (`errors` present and empty here). The change is additive:
  an optional response property on the shared problem schema, and a new code.

## User Stories

1. As a planner, I want a board I can sketch on any time, so that I can think something through
   before it belongs anywhere.
2. As a planner, I want the board to keep what I drew, so that I can close the tab and come back
   to it.
3. As a planner, I want the board to save as I draw, so that there is no save button to forget.
4. As a planner, I want boxes, ellipses, lines, arrows and text, so that I can draw diagrams and
   flows.
5. As a planner, I want to label a box and style its stroke, fill and text, so that a sketch
   reads clearly.
6. As a planner, I want to select, move, resize and delete shapes, so that I can rearrange a
   sketch.
7. As a planner, I want undo and redo, so that a mistake costs nothing.
8. As a planner, I want copy, cut, paste and duplicate, so that repeating a shape is quick.
9. As a planner, I want the board to look like Fireplace, warm paper and ember ink, in light and
   dark, so that it doesn't feel like another app.
10. As a planner, I want to start a fresh board, so that the next idea gets a clean page.
11. As a planner, I want to be asked before a fresh board throws away a sketch that isn't in a
    plan, so that I don't lose it by accident.
12. As a planner, I want to save a sketch into one of my plans, so that it sits with the work it
    is about.
13. As a planner, I want to name it as I save it, so that I can tell it apart in the plan.
14. As a planner with many plans, I want to search the plan list in the save dialog, so that I
    find the right one fast.
15. As a planner on a shared plan, I want to save a drawing into a plan I'm a member of, so that
    my partner sees it too.
16. As a new user with no plans, I want to be told I need a plan first and where to make one, so
    that the dialog isn't a dead end.
17. As a planner, I want the plan to get a copy, so that I can keep sketching on the board without
    changing what I saved.
18. As a planner, I want to see which plan my board is linked to, so that I know where my last
    save went.
19. As a planner, I want to update that copy after more sketching, so that the plan has the latest
    version without piling up copies.
20. As a planner, I want an update refused when someone changed the copy in the plan, so that I
    never wipe out their edits.
21. As a planner, I want to save a new copy when an update is refused, so that my work still gets
    into the plan.
22. As a planner, I want to save the board into a different plan, so that one sketch can seed
    several plans.
23. As a planner, I want a way from the save confirmation to the drawing in the plan, so that I can
    check it landed.
24. As a plan member, I want to open a drawing in the plan full screen, so that I have room to
    work on it.
25. As a plan member, I want to edit a plan drawing with the same tools, so that it keeps evolving
    with the plan.
26. As a plan member, I want my partner's and my edits never to silently overwrite each other, so
    that neither of us loses work.
27. As a planner, I want a drawing in my plan to show a small preview, so that I recognise it
    without opening it.
28. As a planner, I want the plan page to stay fast with many drawings, so that drawings don't
    slow down my checklist.
29. As a planner, I want to rename, archive, delete and reorder a drawing, so that I can manage it
    like my other items.
30. As a planner, I want drawings kept out of my milestones, progress and day plan, so that a
    sketch never counts as work to do.
31. As a planner, I want drawings kept out of AI suggestions, so that a sketch's title isn't read as
    a task.
32. As a planner, I want to filter a plan's items to its drawings, so that I can find them all.
33. As a planner, I want to be told when a drawing is too big to save, so that I can trim it
    before I lose anything.
34. As a planner opening a deleted or unreachable drawing, I want a clear "isn't here", so that
    I'm not left on a blank canvas.
35. As a planner, I want my plan's milestones and notes to keep the wide column when it has
    drawings, so that the plan is still the centre of the page.
36. As a planner, I want each drawing beside the item it follows, so that a sketch sits next to
    what it is about.
37. As a planner, I want to see before I save where in the plan the copy will land, so that I
    know where to look for it.
38. As a planner, I want the board to say which plan and which item its copy sits beside, so that
    "where did my sketch go" has an exact answer.
39. As a planner, I want to move a drawing next to a different item, and have a milestone's
    drawings move with it, so that the margin stays true to the plan.
40. As a planner on a narrow screen, I want drawings among my cards in the plan's order, so that
    the plan still reads well without room for a margin.

## Acceptance Criteria

### Editor and look

- [ ] The ported modules sit under `client/src/drawing/` with their sketch tests passing under the
      client's vitest. No new npm runtime dependency (`package.json` dependencies unchanged).
- [ ] The tools, shortcuts and behaviours in R2–R3 work as in sketch. Shortcuts don't fire while a
      text field has focus.
- [ ] The v3 document round-trips: serialize → parse returns the same shapes. An unreadable
      document opens "This drawing can't be opened" and is never autosaved over.
- [ ] The canvas uses the fire tokens in light and dark. No cosmic theme import remains. The
      tokens are documented in `client/docs/design-guideline.md`.

### Board (api-gateway)

- [ ] The migration creates `drawing_boards` per R14. Down drops it. Deleting a user deletes the
      row.
- [ ] GET with no row → 200 `{document: null, version: 0, updatedAt: null, link: null}`, and
      nothing is written.
- [ ] PUT from 0 with no row → v1. From the current version → v+1. The same document at the
      current version → unchanged. Stale → `409 · VERSION_CONFLICT`. Two concurrent PUTs from one
      version → one 200 and one 409 (repository test against Postgres).
- [ ] A body of 2,097,152 bytes is accepted. 2,097,153 → `413 · DRAWING_TOO_LARGE` as
      `application/problem+json`. A `document` that isn't an object, a missing `version`, or an
      unknown member → `422 · VALIDATION_FAILED`.
- [ ] DELETE → 204, with or without a row. The next GET is the empty state.
- [ ] *(charter default D19)* GET `/api/board/link` → 200 `{link: null}` with no row or no link,
      else `{link: {planId, itemId, copyVersion, boardVersion}}` matching the board read's link.
      The answer has no `document`, `version` or `updatedAt` member, and nothing is written.
- [ ] The stored document is returned as the same JSON value that was sent.

### Board (client)

- [ ] `/board` renders the editor in everything below the top bar and beside the rail (R19). A
      signed-out visitor is sent to sign in.
- [ ] Load, load failure, autosave statuses, conflict (Load theirs / Keep mine), too-large hold,
      and leave behaviour per R20–R24.
- [ ] New board confirms only when G10 says so, then the canvas is empty and a GET returns the
      empty state.

### Save to plan

- [ ] A new copy creates a top-level `drawing` item titled with the trimmed name in the chosen
      plan, with the board's stored document and the sent thumbnail at version 1. The board's link
      now names it, with `copyVersion` 1 and `boardVersion` = the copied version.
- [ ] *(charter default D19)* A new copy lands last in its plan: its `sequence` is MAX(sequence)+1
      over the plan's top-level long-term items (1 in an empty plan), also after hard deletes left
      the plan's sequences below the global item count (R38).
- [ ] A stale `boardVersion` → `409 · VERSION_CONFLICT`, and nothing is created.
- [ ] Updating the linked copy replaces its document and thumbnail, leaves its title, bumps its
      version, and advances the link.
- [ ] After a member edits the copy in the plan, updating → `409 · DRAWING_COPY_CHANGED`. After the
      copy is deleted or archived, the plan is deleted, or the caller leaves the plan → `409 ·
      DRAWING_COPY_GONE`. Nothing is written in either case. The client then offers a new copy.
- [ ] A new copy into a plan the caller has no relation to → `404 · NOT_FOUND`.
- [ ] A new copy into another plan, or a second copy into the same plan, moves the link. The
      earlier copy is unchanged.
- [ ] *(charter default D21)* A failed link write after a created copy → `503 ·
      DRAWING_COPY_UNLINKED` with `copy` = `{planId, itemId}` of the new copy. The copy exists, and
      the board keeps its old link. After an updated copy → the same code with `copy` naming the
      linked copy. The copy is written, and the link's `copyVersion` and `boardVersion` stay as
      they were.
- [ ] *(charter default D21)* `503 · SERVICE_UNAVAILABLE` from a copy operation only when nothing
      was written (plan-service unreachable before the copy). No other problem carries `copy`.
- [ ] *(charter default D21)* The client reads R33 from the code and `copy` alone, never from a
      re-read of the plan: a new copy toasts "Saved to ‹plan›, but not linked" with Open to
      `/plan/<planId>#drawing-<itemId>`; an update toasts R33's update wording with the same Open.
      Both stamp touched-today. A plain 503 shows "Couldn't reach the plan. Nothing was saved. Try
      again." in the dialog.
- [ ] The dialog lists owned and shared plans with a search, offers update when linked, shows the
      no-plans state with a link to plan creation, and is disabled for an empty board.
- [ ] *(owner pick D16)* The dialog is R65's: the update option first when linked ("Update the
      clip", beside ‹neighbour›, in ‹plan›), the linked plan still offered for a new copy, the
      mini-map outlining the copy's slot for an update and a ghost slot at the end for a new copy
      (G29's bounds and the empty plan), Update / Clip copy as the confirm, and after a refusal
      the update disabled with R65's wording and the choice on a plan.
- [ ] *(owner pick D16)* The clip note shows linked ("Clipped in ‹plan›", "beside ‹neighbour›"),
      not linked, ahead ("Changed since you clipped it") and gone (G33). Linked, it opens
      `/plan/<planId>#drawing-<itemId>`. A failed items read drops only the "beside" line.
- [ ] *(charter default D21)* With the plans read failed, a linked note reads "Clipped in a
      plan" and still links. A copy missing from a plan in the list reads "The clip in ‹plan› is
      gone". A plan missing from the list, or a missing copy whose plan name is unknown, reads
      "The clip is gone" (G33).
- [ ] *(charter default D21)* A `409 · VERSION_CONFLICT` on save reloads the board and says so. If
      that reload fails, the dialog says the board couldn't be reloaded and never claims it was.
- [ ] *(owner pick D16)* The toast reads "Clipped into ‹plan›'s margin" or "Updated beside
      ‹neighbour›", and its Open goes to the plan at the copy (G32).

### Plan drawings (plan-service and gateway)

- [ ] The migration widens the type check, adds the two drawing checks and `plan_drawings`. Down
      reverses them on a database with no drawings.
- [ ] List, get, archived and upcoming answers carry `type: "drawing"` items with no document or
      thumbnail field.
- [ ] Create with `type: "drawing"` → `400 · VALIDATION_FAILED`, as today.
- [ ] On a drawing: `done: true`, nesting it, making it a parent, changing its type, setting a date,
      and duplicating it each → `400 · ITEM_IS_A_DRAWING`, and nothing is written.
- [ ] Rename, archive, unarchive, reorder and delete work on a drawing. Delete removes its
      `plan_drawings` row.
- [ ] GET drawing → its document, version and updatedAt. A missing, archived, non-drawing or
      other-plan item → `404 · NOT_FOUND`. A stranger → `404 · NOT_FOUND`.
- [ ] PUT drawing follows R12/R13, requires a valid thumbnail (bad signature or over 100 KiB →
      `400 · VALIDATION_FAILED`), bumps the item's `updatedAt`, and honours the 2 MiB cap.
- [ ] GET thumbnail answers the image with its content type, `ETag` and `Cache-Control`. A
      matching `If-None-Match` → 304.
- [ ] A 2 MiB document plus a 100 KiB thumbnail passes gateway → plan-service and back with
      default gRPC options (an integration test or a handler test with a real-size payload).
- [ ] `openapi.yaml` and the client's generated types are regenerated, and `make gates` passes
      with no breaking change. `make proto-gen` output is committed with the proto.

### Plan drawing page and readings (client)

- [ ] `/plan/<planId>/d/<itemId>` opens the drawing full screen for the owner and a member, with
      Back, title rename, save status and autosave. Every plan-drawing save sends a thumbnail.
- [ ] Not-here, load failure, conflict, deleted-while-open and too-large states per R52–R54.
- [ ] No reading draws a drawing as a task or milestone. Home's counts and Next up ignore drawings.
      Until R67–R74 land, the grid and list skip them (G19).
- [ ] A drawing's menu offers Rename, Move up, Move down, Archive, Delete only.
- [ ] *(owner pick D16)* Drawings show in the plan per R67–R73, with R59's rules: no thumbnail
      fetched in the list reading, thumbnails never documents in the grid, the Drawings filter,
      and search matching titles (G30).
- [ ] *(owner pick D16)* With a plan ordered milestone, drawing, note, drawing, milestone, drawing,
      a wide item area shows three rows, each drawing in the margin beside the item before it. A
      drawing first in the order sits in the lead row (G25). A plan with no drawings shows
      today's card grid (G26).
- [ ] *(owner pick D16)* Paging never splits a drawing from its neighbour (G27). Moving a milestone
      carries its drawings. Moving or dragging a drawing changes only its own place. Every move
      sends the full top-level permutation (G28).
- [ ] *(owner pick D16)* Under ~900px of item area the margin folds to tiles in the card grid in
      plan order (R72). The list reading indents drawings under their neighbour (R71).
- [ ] *(owner pick D16)* Only the viewer's own linked copy wears the clip and "from your board"
      (G31). A failed link read shows no clip and no error.
- [ ] *(charter default D19)* The plan page and the plan drawing page read the viewer's link from
      `GET /api/board/link` and never call `GET /api/board` (R75).
- [ ] *(owner pick D16)* The drawing page's bar shows "Clipped from your board" for the viewer's
      linked copy, with no margin place and no board link (R74). The margin header links
      `/board` (R73).
- [ ] *(owner pick D16)* `/plan/<planId>#drawing-<itemId>` opens the page holding that drawing,
      scrolled to it and briefly highlighted (G32).

### AI

- [ ] `GetPlanContext` prompt text for a plan with a drawing doesn't contain the drawing's title.
- [ ] The guided plan tree, plan-state hash, pickable items and day ticks ignore a `drawing` item
      (tests pin it).

## Edge States

| Situation | Behavior |
|---|---|
| First visit to `/board` | Empty canvas, version 0, no link. Nothing is stored until the first change (R15, R16). |
| Board open in two tabs, both drawing | The second save answers 409, and that tab shows Load theirs / Keep mine (R22). |
| New board in tab A while tab B has unsaved changes | B's next save is from an old version → 409 → conflict (R17, R22). |
| New board with a sketch never saved to a plan | Confirmation first (R23). |
| New board right after saving to a plan, nothing changed since | No confirmation (G10). |
| Board edited after its last copy | The clip note adds "Changed since you clipped it" (G33). New board asks first (R23, R35). |
| Linked copy archived or deleted, its plan still in the plans list | The clip note reads "The clip in ‹plan› is gone" and doesn't link (G33). An update attempt is still refused by the server (R31). |
| Linked copy's plan deleted, or the user removed from it | The plan isn't in the plans list, so the note reads the plan-neutral "The clip is gone" and doesn't link (G33, D21). |
| Plans list read failed, linked copy present | "Clipped in a plan", with the "beside" line when the items read landed. The note still links (R64, D21). |
| Plans list read failed, linked copy missing from its plan's items | "The clip is gone", never naming a plan it can't see (G33, D21). |
| Plans list still loading | No clip note yet: "gone" can't be told from "linked" (R64). |
| Linked copy moved in the plan since | The clip note and the update option name its new neighbour, read fresh (R64). |
| A copy saved into a plan whose last item is unrelated | It lands at the end, beside the last item, until moved (R69). |
| A copy saved into a plan after hard deletes elsewhere | Still last: MAX+1 is per plan, not the global item count (R38). |
| A drawing first in the plan's order | It sits in the lead row, "at the top of the margin" (G25). |
| Plan with drawings but every one filtered out by Notes or Checklist | Today's card grid, no margin (G26, R70). |
| A milestone moved past another | Its drawings move with it (G28). |
| Two members, one plan | Each sees the clip only on their own board's copy (G31). |
| Link-only read fails on the plan page | No clip anywhere on the page, no error (G31, R75). |
| Item area under ~900px, or a phone | Woven tiles in the card grid, no margin header (R72). |
| `/plan/<planId>#drawing-<id>` for a drawing not in the plan | The plan opens at the top (G32). |
| Save to plan with no plans | "You don't have a plan yet" and a link to plan creation. Nothing is saved (R26). |
| Save to plan on an empty board | Disabled (G24). |
| Save to plan while an autosave is in flight | The client waits for it, then copies that version (R27). |
| Board saved in another tab between the flush and the copy | `409 · VERSION_CONFLICT`. The client reloads the board, and the dialog stays open with "Your board changed in another tab and is reloaded. Save again." (R27). |
| …and that reload fails (unreachable, or the stored board can't be opened) | The dialog stays open with "Your board changed in another tab and couldn't be reloaded here. Nothing was saved. Try again." It never says the board was reloaded. Saving again runs the flush, the copy's 409 and the reload again (R27, D21). |
| Dialog opened while the plans list is loading | "Loading your plans…" in place of the plans (R65). |
| Plans list read failed | "Couldn't load your plans · Try again", where Try again reads the list again. The update option, when linked, is still offered (R65). |
| Search matches no plan | "No plan matches" (R26). |
| The board can't be stored before the copy (the flush failed, or it is over the cap) | Nothing is sent. The dialog stays open with "Couldn't save your board first, so nothing was clipped." (R27). |
| A copy answered `413 · DRAWING_TOO_LARGE` | The dialog stays open with "This drawing is too large to save to a plan." (R10). |
| A new copy answered `404 · NOT_FOUND` (the plan was deleted, or the user removed, since the list was read) | The dialog stays open with "That plan isn't there any more. Pick another." Nothing was written (R34). |
| A copy answered `503 · SERVICE_UNAVAILABLE` | Nothing was written. The dialog stays open with "Couldn't reach the plan. Nothing was saved. Try again." (R33, D21). |
| A copy answered anything else, or the thumbnail couldn't be made | The dialog stays open with "Couldn't save to the plan. Try again." |
| Update after a member edited the copy | `409 · DRAWING_COPY_CHANGED`, then the client offers a new copy (R31). |
| Update after the copy was renamed, reordered or archived… | Rename and reorder: the update succeeds and keeps the new title (G2, G3). Archived: `DRAWING_COPY_GONE` (G4). |
| Update after the copy was deleted, or its plan deleted | `409 · DRAWING_COPY_GONE`, then the client offers a new copy (R31). |
| Update after the user was removed from the copy's plan | `409 · DRAWING_COPY_GONE` (R34). |
| Copy created but the link write failed | `503 · DRAWING_COPY_UNLINKED` with `copy`. The copy exists, and the board keeps its old link. The dialog closes, and the toast reads "Saved to ‹plan›, but not linked" with Open to `/plan/<planId>#drawing-<itemId>`. The clip note keeps the earlier link, or "Not clipped into a plan yet". Touched-today is stamped (R33, D21). |
| Copy updated but the link write failed | `503 · DRAWING_COPY_UNLINKED` with `copy` naming the linked copy. The copy holds the new document, and the link keeps its old `copyVersion` and `boardVersion`. The toast reads "Updated the copy in ‹plan›, but the board's link wasn't advanced. Your next update may be refused as changed." with Open. The clip note still names that copy. The next update → `DRAWING_COPY_CHANGED`, and the user clips a new copy. Touched-today is stamped (R33, D21). |
| An update while another tab clips a new copy (the link moves before this update's link write) | The update is written, but the link isn't the one it started from, so it isn't overwritten (R29): `503 · DRAWING_COPY_UNLINKED` naming the updated copy, with the update wording. The board stays linked to the newer copy (R33, D21). |
| Same board saved as a copy twice into one plan | Two separate drawings. The link names the second (R29). |
| Document over 2 MiB on any save | The client holds with "Too large to save". A direct API call → `413 · DRAWING_TOO_LARGE` (R10, G23). |
| A huge single text shape | The same cap. Nothing is truncated (G23). |
| Thumbnail over 100 KiB or not WebP/PNG (direct call) | `400 · VALIDATION_FAILED` (R42). |
| Browser can't encode WebP | PNG thumbnail, the same cap (R49). |
| Document the editor can't read | "This drawing can't be opened". Autosave never runs over it (R4). |
| Two members edit one plan drawing | The second save → 409 → Load theirs / Keep mine (R54). |
| Drawing deleted by a member while open | The next save → 404 → "This drawing was deleted". The drawing stays on screen read-only (R54). |
| Drawing archived while open | The next save → 404, the same message. Unarchiving brings it back (R39). |
| Member removed from the plan while editing | The next save → 404 → the "deleted" message (R47, R54). |
| `/plan/<planId>/d/<id>` for a task, note, milestone, archived or unknown id, or another plan's item | "This drawing isn't here" with Back (R52). |
| Plan id or item id not a uuid | 422 on the read → "isn't here" (R52). |
| Network or 5xx on load | "Couldn't load this drawing" with Try again (R52). |
| `PATCH done: true` on a drawing | `400 · ITEM_IS_A_DRAWING` (R43). |
| Drag or indent a drawing under a milestone, or an item under a drawing | `400 · ITEM_IS_A_DRAWING`. The client offers neither (R43, R58). |
| Duplicate on a drawing (direct call) | `400 · ITEM_IS_A_DRAWING`. Not in the menu (R43, R58). |
| `type: "drawing"` sent on create or update | `400 · VALIDATION_FAILED` (R43). |
| A plan with only drawings | No milestones, no progress, nothing on home's Next up (R56). |
| Plan deleted | Its drawings and documents go with it. A board linked to one sees `DRAWING_COPY_GONE` on update (R18, R44). |
| Account deleted | The board row goes with the user (R18). The account's plans follow plan-service's existing cascade. |
| Suggestions or video search on a plan with drawings | Their titles aren't in the prompt (R62). |
| Day plan on a plan with drawings | Unaffected: drawings aren't in the tree or the hash (R61). |
| Calendar | Drawings never appear: they can't be dated (R60). |
| Thumbnail fetched again, unchanged | 304 from `If-None-Match` (R48). |
| Narrow screen (below `md`) | The editor fills everything below the top bar (no rail, R19). The toolbar and style panel follow sketch's layout, which must fit 375px. |

## API surface

### HTTP: the Drawing board (gateway, new resource)

Typed Huma operations with strict bodies (ADR-0005). The user is the token's. No path id.

**`DrawingBoardResp`**

| Field | Type | Notes |
|---|---|---|
| `document` | object \| null | The stored document as sent. Null when no board is stored |
| `version` | integer (int64, ≥ 0) | 0 when none is stored. +1 per write |
| `updatedAt` | date-time \| null | Null when none is stored |
| `link` | `DrawingBoardLink` \| null | Null when unlinked |

**`DrawingBoardLink`**

| Field | Type | Notes |
|---|---|---|
| `planId` | uuid | The linked copy's plan |
| `itemId` | uuid | The linked copy |
| `copyVersion` | integer (int64, ≥ 1) | The copy's document version the board last wrote |
| `boardVersion` | integer (int64, ≥ 1) | The board version that was copied |

**`DrawingBoardLinkResp`** *(charter default D19)*

| Field | Type | Notes |
|---|---|---|
| `link` | `DrawingBoardLink` \| null | Null when unlinked or no board is stored. Never the document (R75) |

**`DrawingBoardReq`** (writable fields only)

| Field | Type | Notes |
|---|---|---|
| `document` | object, required | Opaque (R9) |
| `version` | integer (int64), required, minimum 0 | The version the edit started from |

**`CreateBoardCopyReq`**

| Field | Type | Notes |
|---|---|---|
| `planId` | uuid, required | The target plan |
| `title` | string, required | 1–200 characters after trimming: a plan-service domain rule, so no `maxLength` in the schema |
| `boardVersion` | integer (int64), required, minimum 1 | The board version being copied (R27) |
| `thumbnail` | string (`format: byte`, base64), required | WebP or PNG, ≤ 100 KiB decoded (R42, a domain rule) |

**`UpdateBoardCopyReq`**

| Field | Type | Notes |
|---|---|---|
| `boardVersion` | integer (int64), required, minimum 1 | As above |
| `thumbnail` | string (`format: byte`), required | As above |

**`BoardCopyResp`**

| Field | Type | Notes |
|---|---|---|
| `item` | `ChecklistItemResponse` | The copy, `type: "drawing"` |
| `link` | `DrawingBoardLink` | The board's new link |

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|---|---|---|---|---|---|
| getDrawingBoard | GET `/api/board` | — | — | 200 `DrawingBoardResp` | `401 · UNAUTHENTICATED`; `503 · SERVICE_UNAVAILABLE` |
| getDrawingBoardLink | GET `/api/board/link` | — | — | 200 `DrawingBoardLinkResp` | `401 · UNAUTHENTICATED`; `503 · SERVICE_UNAVAILABLE` |
| putDrawingBoard | PUT `/api/board` | — | `DrawingBoardReq` (body ≤ 2 MiB) | 200 `DrawingBoardResp` | `401 · UNAUTHENTICATED`; `409 · VERSION_CONFLICT`; `413 · DRAWING_TOO_LARGE`; `422 · VALIDATION_FAILED` (not an object, missing or negative version, unknown member); `503 · SERVICE_UNAVAILABLE` |
| deleteDrawingBoard | DELETE `/api/board` | — | — | 204 | `401 · UNAUTHENTICATED`; `503 · SERVICE_UNAVAILABLE` |
| createBoardCopy | POST `/api/board/copies` | — | `CreateBoardCopyReq` | 201 `BoardCopyResp` | `400 · VALIDATION_FAILED` (title empty or over 200, bad thumbnail); `401 · UNAUTHENTICATED`; `404 · NOT_FOUND` (no relation, no plan); `409 · VERSION_CONFLICT` (board version stale or no board); `413 · DRAWING_TOO_LARGE`; `422 · VALIDATION_FAILED` (shape, bad uuid); `503 · SERVICE_UNAVAILABLE` (plan-service unreachable: nothing written); `503 · DRAWING_COPY_UNLINKED` + `copy` (the copy created, the link not moved, R33, D21) |
| updateBoardCopy | PUT `/api/board/copy` | — | `UpdateBoardCopyReq` | 200 `BoardCopyResp` | `400 · VALIDATION_FAILED` (bad thumbnail); `401 · UNAUTHENTICATED`; `409 · VERSION_CONFLICT` (board version stale); `409 · DRAWING_COPY_CHANGED`; `409 · DRAWING_COPY_GONE` (also: no link); `413 · DRAWING_TOO_LARGE`; `422 · VALIDATION_FAILED`; `503 · SERVICE_UNAVAILABLE` (plan-service unreachable: nothing written); `503 · DRAWING_COPY_UNLINKED` + `copy` (the copy updated, the link not advanced, R33, D21) |

**The problem's `copy` member** *(charter default D21, R76)*: an optional extension member on the
gateway's one problem schema, present only with `DRAWING_COPY_UNLINKED`. Additive: an optional
property on a response schema, and a new code. No request changes.

| Field | Type | Notes |
|---|---|---|
| `copy` | object, optional | Omitted on every other problem |
| `copy.planId` | uuid, required | The plan the copy stands in |
| `copy.itemId` | uuid, required | The copy: a new copy's id, or the linked copy's on an update |

### HTTP: plan drawings (gateway, new resource on the plan route)

Behind the owner-or-member access check (R47). The path's `id` is the plan, as on every plan
route.

**`PlanDrawingResp`**

| Field | Type | Notes |
|---|---|---|
| `itemId` | uuid | |
| `document` | object | As stored |
| `version` | integer (int64, ≥ 1) | |
| `updatedAt` | date-time | |

**`PutPlanDrawingReq`** (writable fields only)

| Field | Type | Notes |
|---|---|---|
| `document` | object, required | Opaque |
| `version` | integer (int64), required, minimum 1 | The version the edit started from |
| `thumbnail` | string (`format: byte`), required | WebP or PNG, ≤ 100 KiB decoded |

**`PlanDrawingSavedResp`**: `version` (int64), `updatedAt` (date-time). The document isn't
echoed.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|---|---|---|---|---|---|
| getPlanDrawing | GET `/api/plans/{id}/drawings/{itemId}` | `id`, `itemId` uuid | — | 200 `PlanDrawingResp` | `401 · UNAUTHENTICATED`; `404 · NOT_FOUND` (no relation, no plan, item missing, archived, not a drawing, another plan's); `422 · VALIDATION_FAILED` (bad uuid); `503 · SERVICE_UNAVAILABLE` |
| putPlanDrawing | PUT `/api/plans/{id}/drawings/{itemId}` | `id`, `itemId` uuid | `PutPlanDrawingReq` (body ≤ 2 MiB) | 200 `PlanDrawingSavedResp` | `400 · VALIDATION_FAILED` (bad thumbnail); `401 · UNAUTHENTICATED`; `404 · NOT_FOUND` (as GET); `409 · VERSION_CONFLICT`; `413 · DRAWING_TOO_LARGE`; `422 · VALIDATION_FAILED`; `503 · SERVICE_UNAVAILABLE` |
| getPlanDrawingThumbnail | GET `/api/plans/{id}/drawings/{itemId}/thumbnail` | `id`, `itemId` uuid; header `If-None-Match` | — | 200 `image/webp` \| `image/png` bytes, headers `ETag: "<version>"`, `Cache-Control: private, no-cache`; 304 on a matching `If-None-Match` | `401 · UNAUTHENTICATED`; `404 · NOT_FOUND` (as GET); `422 · VALIDATION_FAILED`; `503 · SERVICE_UNAVAILABLE` |

### Changed operations

| Op | Change |
|---|---|
| every op returning `ChecklistItemResponse` | `type` enum gains `"drawing"`. Additive for a response |
| updateChecklist PATCH `/api/plans/{id}/checklists/{checklist_id}` | Gains `400 · ITEM_IS_A_DRAWING` (done, parent, type change on a drawing, or a drawing as parent). Request shape unchanged |
| updateChecklistDates, duplicateChecklist | Gain `400 · ITEM_IS_A_DRAWING` |
| reorder, archive, delete, list, get | Unchanged. They work on drawings like any item |
| createChecklist, list `?type=` | Unchanged: `type` stays `task \| note` |
| getCalendar | Unchanged (drawings are never dated) |
| every serialized op's problem (`Problem` schema) | Gains the optional `copy` member (R76). Present only with `DRAWING_COPY_UNLINKED`, so no existing error body changes. Additive *(charter default D21)* |

New `common/errcode` codes: `DRAWING_TOO_LARGE` (413), `DRAWING_COPY_CHANGED` (409),
`DRAWING_COPY_GONE` (409), `ITEM_IS_A_DRAWING` (400), `DRAWING_COPY_UNLINKED` (503, charter
default D21). See R63 for who decides each. All additive (ADR-0004 Decision 4): `make gates`
reports no breaking change.

### gRPC: plan-service (`common/api/proto/plan/checklist.proto`, additive)

Served on `ChecklistService` by a new `internal/drawing` package, beside items and note comments.

| RPC | Request | Response | Errors |
|---|---|---|---|
| `CreateDrawing` (new) | `plan_id`, `user_id`, `title`, `bytes document`, `bytes thumbnail`, `thumbnail_type` | `ChecklistItem item` (placed last, R38), `int64 version` (1) | `InvalidArgument` (title empty or over 200, document over 2 MiB, bad thumbnail); `NotFound` (no plan) |
| `GetDrawing` (new) | `plan_id`, `user_id`, `item_id` | `item_id`, `bytes document`, `int64 version`, `updated_at` | `NotFound` (missing, archived, not a drawing, another plan's); `InvalidArgument` (bad uuid) |
| `SaveDrawing` (new) | `plan_id`, `user_id`, `item_id`, `bytes document`, `bytes thumbnail`, `thumbnail_type`, `int64 expected_version` | `int64 version`, `updated_at` | `Aborted` + ErrorInfo `VERSION_CONFLICT` (version mismatch); `NotFound` (as GetDrawing); `InvalidArgument` |
| `GetDrawingThumbnail` (new) | `plan_id`, `user_id`, `item_id` | `bytes image`, `content_type`, `int64 version` | `NotFound` (as GetDrawing) |
| `UpdateItem`, `UpdateItemDates`, `DuplicateItem` (changed) | unchanged | unchanged | + `FailedPrecondition` + ErrorInfo `ITEM_IS_A_DRAWING` (R43) |
| `ChecklistItem.type` | may now be `"drawing"`. No field change | | |

The gateway maps `SaveDrawing`'s `Aborted` to `409 · VERSION_CONFLICT` on putPlanDrawing and to
`409 · DRAWING_COPY_CHANGED` on updateBoardCopy, and `NotFound` on updateBoardCopy to `409 ·
DRAWING_COPY_GONE`.

### Storage

- api-gateway: `drawing_boards` (R14). One migration, the next free number when it lands.
- plan-service: the type check, two drawing checks and `plan_drawings` (R36). One migration, the
  next free number when it lands.
- insights-service: none.

## Out of Scope

- **Charter Out:** embedded images, realtime collaboration or presence, version history, a
  freehand pen, more than one board per account, per-account drawing quotas, AI on drawings, the
  plan-page drawing widget, sidebar drawing counts per plan, export or sharing outside a plan,
  any drawing library dependency.
- **The board's way in and `/board`'s chrome (D15):** FS-3YT0H's.
- **The pick's other variants (D16):** V2-A's woven tiles anywhere but the narrow fold (R72),
  its thread mark and popover; all of V2-B (the sketch shelf, its ribbon and sheet). Margin
  sketches is the only presentation built.
- A stored "beside" or anchor field on a drawing. The margin is derived from the plan's order
  (R69).
- Seeing another member's board link, or any board but your own.
- Creating a drawing directly in a plan (not from the board). A plan drawing enters only as a copy.
- Copying a plan drawing back onto the board, or linking a board to an existing drawing.
- Drawings nested under a milestone, dated, done, duplicated or converted (D12).
- Server-side reading, validation, search, rendering or migration of documents (ADR-0022).
- Server-made thumbnails, or stored thumbnails for the board itself.
- Live updates of a drawing from other tabs or members. Conflicts are caught on save.
- Comments on drawings.
- Changing the list `?type=` filter, the create or update `type` enum, or the calendar.
- Raising gRPC message limits.
- `CONTEXT.md` entries for the new terms. These are routed to `domain-model`.

## Change: Room to breathe
Status: shipped
Date: 2026-12-11

Today the board is exactly the visible canvas. Every pointer a move, a resize, a line-end drag or
a Marquee reads is clamped to the canvas's CSS size (`model/geometry.ts clampToCanvas`, used by
`move.ts`, `resize.ts`, `marquee.ts` and, through a move, `paste.ts`), so nothing can go past the
edge, and there is no way to see more or less of a drawing. This change gives the editor a
**view**, an offset and a zoom over a drawing with no edges. Shapes keep their coordinates in
**drawing space** (CSS px at 100%, which is what is stored today); only what the canvas shows
changes. The terms *view*, *drawing space* and *screen space* are used as defined here and routed
to `domain-model` for `client/CONTEXT.md`.

Client only: `client/src/drawing/` (`canvas/CanvasSurface.tsx`, `DrawingEditor.tsx`, the model's
clamp users, `canvas/paint.ts`, the two overlays, a new zoom control). No document, server, proto
or API change: the stored format already takes any finite number (R4, `drawingDocument.ts`), and
the view isn't saved. R1–R76 stand. This section and the five after it add to R2's list ("Nothing
is added" holds for everything else). Decisions marked *charter default C1* are the board-room
charter's, approved by the owner. *Gap default* marks a detail picked here, with its reason.
Interactions: the paper and glow stay fixed to the view while the grid follows it (§Change: Warm
paper, softer glow, R115); a line's bend handle and its snap distance are screen sizes (§Change:
Bent arrows, R99–R100); the number keys stay free because there is no hand tool (§Change: Number
keys for tools).

### Requirements

- **R77.** **No edges.** A shape can sit anywhere in drawing space, negative coordinates included.
  A move, a resize, a line-end drag, a Marquee, a paste and a duplicate no longer clamp the
  pointer or the placement to the visible canvas. `clampToCanvas` goes, and so does the
  `CanvasExtent` the editor's move, Marquee, paste and duplicate actions carry for it. A paste or
  duplicate lands at the copied shapes' place plus the usual offset, even outside the view.
  *(charter default C1: the board has no edges; the stored format already takes any finite
  number)*
- **R78.** **The view.** The editor shows drawing space through a view: an offset and a zoom from
  **10% to 400%**. `CanvasSurface` turns every pointer position into drawing space before it
  reaches the editor's state (presses, moves, double-clicks, the hover cursor), and the scene is
  painted through the view. The model and the stored shapes never see screen coordinates.
  *(charter default C1)*
- **R79.** **Zoom.** Ctrl+wheel, ⌘+wheel and a trackpad pinch (browsers report it as a wheel with
  Ctrl held) over the canvas zoom continuously about the pointer: the drawing point under the
  pointer stays under it. The zoom stops at 10% and 400%. The rate is about 10% per mouse-wheel
  notch; a pinch (Ctrl without ⌘) zooms proportionally to its delta at its own, faster rate, a
  100 px pinch doubling, with one event capped at a notch (tunables). The canvas listens to the wheel
  non-passively and prevents its default, so a wheel or pinch over the canvas never zooms or
  scrolls the page. *(charter default C1: Excalidraw/Figma habit; the rate is a gap default, a
  tunable)*
- **R80.** **Pan.** A plain wheel or a two-finger scroll over the canvas pans the view by its
  delta, and Shift+wheel pans sideways. Wheel deltas in lines count 16 px a line. Holding Space
  and dragging with the primary button, or dragging with the middle button, pans the view with
  the pointer, with a `grab` cursor while Space is held and `grabbing` while dragging. There is
  no hand tool. *(charter default C1: no hand tool, so 1–6 stay; Shift+wheel and line deltas are
  gap defaults: a mouse wheel has no sideways axis, and Firefox reports lines)*
- **R81.** **Space** pans only while the editor has the keys (R3). While a text field, the text
  editor or the Label editor has focus, Space types a space. Space held during a draw, move,
  resize, bend or Marquee does nothing until that gesture ends, and a pan never starts, ends or
  cancels a shape gesture. Space never changes the tool, and a handled Space is
  `preventDefault`ed so the page doesn't scroll. *(gap default: R3's focus rule, one gesture at a
  time)*
- **R82.** **The zoom control.** A small cluster in the editor's top-right corner, opposite the
  style panel: **−**, the zoom as a whole percent ("100%"), **+**, **Fit**. − and + step to the
  next stop down or up on 10, 25, 50, 75, 100, 125, 150, 200, 300, 400%, about the view's centre,
  and each is disabled at its end stop. Clicking the percent resets to 100% about the view's
  centre. Fit applies R83. The four are buttons named "Zoom out", "Reset zoom to 100%", "Zoom in"
  and "Fit to drawing", each with a tooltip, focusable and styled like the toolbar's buttons. The
  cluster belongs to the editor, so the board and a plan drawing page both have it. *(charter
  default C1: one small control; the corner, stops and names are gap defaults: the style panel
  holds the top-left, the clip note (R64) and the status chips hold the bottom corners, and round
  stops read cleanly)*
- **R83.** **Opening fitted, and Fit.** The view isn't saved. When the editor mounts, once the
  canvas has a size, it fits: the painted extent of every shape (strokes, arrowheads and Labels,
  measured as the thumbnail measures them, `thumbnail.ts paintedBoxes`) is centred with a 32 px
  screen margin, at the largest zoom that shows all of it, but never above 100% and never below
  10%. At 10% a larger drawing is centred and runs past the edges. An empty drawing opens at 100%
  with drawing point (0, 0) at the canvas's top-left, as today. Fit applies the same rule to the
  current shapes. A remount of the editor (a new `key`, as Load theirs does, R22) fits again.
  *(charter default C1: opens fitted to content at most 100%, empty board at 100%, no document or
  API change; the margin and the empty origin are gap defaults: today's look for a new board)*
- **R84.** **Resizing the canvas** (window, sidebar) keeps the zoom and the drawing point at the
  canvas's top-left, as the canvas behaves today. *(gap default: smallest, and nothing jumps when
  a panel opens)*
- **R85.** **Screen sizes stay screen sizes.** Handles (`HANDLE_SIZE` 8 px) and their hit area
  (`HANDLE_HIT`), the line hit tolerance (`LINE_HIT_TOLERANCE` 6 px), the Marquee threshold, the
  selection highlight's width and dash, the Marquee's outline and the grid's dots are the same
  size on screen at every zoom: in drawing space they are divided by the zoom. Strokes, fills,
  text, Labels, arrowheads and halos are drawing sizes and scale with the zoom. *(gap default:
  grabbable at 10% and not giant at 400%, the Excalidraw habit)*
- **R86.** **The overlays follow the view.** The text editor and the Label editor sit where their
  text or Label paints, at its font size times the zoom, and follow a pan or zoom while open.
  Panning or zooming never finishes an open edit. A primary press on the canvas still finishes
  it, as today. *(gap default: a pan isn't an edit, and the overlay must sit on its paint at any
  zoom)*
- **R87.** **Paper, glow and grid.** The paper and the glow are fixed to the view: they fill the
  canvas and never move with a pan or zoom. The dot grid is anchored to drawing space and moves
  and scales with the view. Its dots stay 1 px in radius on screen, and its spacing doubles (24,
  48, 96… drawing px) until neighbouring dots are at least 12 px apart on screen, so the grid
  stays legible and its paint stays bounded at 10%. `paintPaper` splits into what is painted in
  screen space and the grid, painted through the view. A thumbnail (R49) still paints the grid,
  through its own fit. *(charter default C5: paper and glow fixed to the view, the grid follows
  C1; the doubling is a gap default: bounded paint cost)*
- **R88.** **The read-only viewer** (`DrawingEditor readOnly`, used for the loading state and a
  deleted plan drawing, R52) opens with R83's fit. It has no zoom control and no wheel, Space or
  middle-button handling, so a wheel over it scrolls the page as before. *(gap default: a deleted
  drawing whose shapes sit off the old canvas must still show, and the viewer is not an editor)*
- **R89.** **The same on a plan drawing page** (R51), because it is one editor (R1). The
  browser's own page zoom (⌘/Ctrl with `+`, `−` or `0`) is left alone: the editor doesn't
  prevent it, and a page zoom only changes the device pixel ratio, which the canvas already
  tracks. *(charter default C1)*
- **R90.** **The view is never a change.** A pan or zoom adds no undo step, isn't reported through
  `onChange` and never autosaves. Thumbnails (R49) fit the shapes into their frame whatever the
  view, negative coordinates included. *(charter default C1: the view isn't saved)*

### Acceptance Criteria

- [ ] A shape dragged past the canvas's right or top edge keeps going: released there, it is
      stored at the dropped coordinates, negative ones included, and reloads there.
- [ ] Resizing a box, dragging a line end and dragging a Marquee past the canvas edge follow the
      pointer unclamped; a Marquee dragged past the edge selects shapes outside the view.
- [ ] Paste and duplicate place copies at their source plus the offset, unclamped, even when that
      is outside the view; the view doesn't move.
- [ ] `clampToCanvas` and the `canvas: CanvasExtent` members of the move, Marquee, paste and
      duplicate actions are gone; no model function takes the canvas size.
- [ ] Ctrl+wheel and ⌘+wheel zoom about the pointer: the drawing point under the pointer before
      the wheel is under it after (to within 1 px). A wheel with Ctrl held, as a pinch reports
      itself, does the same.
- [ ] The zoom never goes below 10% or above 400%, by wheel, pinch or buttons.
- [ ] A wheel or pinch over the canvas never scrolls or zooms the page (its default is
      prevented); over the toolbar, style panel or zoom control it is left alone.
- [ ] A plain wheel pans by its delta; Shift+wheel pans sideways; a line-mode delta pans 16 px
      a line.
- [ ] Space+drag and middle-button drag pan the view with the pointer, with `grab` and
      `grabbing` cursors; neither creates, moves or selects a shape, nor adds an undo step.
- [ ] Space in the text editor, the Label editor or any page field types a space and never pans;
      Space with the editor's keys is `preventDefault`ed.
- [ ] Space pressed mid-draw does nothing until the draw ends; the drawn shape is as it would be
      without it.
- [ ] The zoom control sits top-right in the editor on `/board` and on a plan drawing page, with
      "Zoom out", "Reset zoom to 100%", "Zoom in" and "Fit to drawing" buttons and tooltips; the
      percent shows the zoom rounded to a whole number.
- [ ] − and + step along 10, 25, 50, 75, 100, 125, 150, 200, 300, 400% about the view's centre;
      − is disabled at 10% and + at 400%; from 110% (after a wheel), − goes to 100% and + to 125%.
- [ ] Clicking the percent sets 100% about the view's centre.
- [ ] Opening a drawing whose shapes span 3000 × 2000 px on a 1200 × 800 canvas shows all of them
      centred with a 32 px margin, below 100%; a small drawing opens centred at 100%; an empty
      board opens at 100% with (0, 0) at the top-left.
- [ ] Fit applies the same rule to the current shapes, Labels and arrowheads included.
- [ ] Load theirs after a conflict (R22) opens the loaded drawing fitted.
- [ ] Resizing the window keeps the zoom and the top-left drawing point.
- [ ] At 10% and at 400%, handles are 8 px on screen, a line is hit within 6 screen px, and the
      selection highlight's dash is the same on screen as at 100%.
- [ ] At 200%, a text's overlay opens over the text at twice its font size; panning with the
      overlay open moves it with the text and keeps it open and focused.
- [ ] Panning moves the dot grid with the shapes and leaves the paper and glow still; at 10% the
      grid's dots are at least 12 px apart on screen.
- [ ] A deleted plan drawing (R52's read-only view) with shapes at negative coordinates shows
      them all, fitted, with no zoom control.
- [ ] Panning and zooming never call `onChange`, never autosave, and leave Undo as it was.
- [ ] The thumbnail of a drawing with shapes at negative coordinates frames them all (R49).
- [ ] ⌘/Ctrl + `+`, `−`, `0` still zoom the browser page.
- [ ] Tests in `canvas/CanvasSurface.test.tsx`, `canvas/paint.test.ts`, `DrawingEditor.test.tsx`
      and the model tests cover the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Empty board | Opens at 100%, (0, 0) top-left; Fit does the same (R83). |
| One tiny shape | Fitted at 100%, centred; never zoomed in past 100% (R83). |
| A drawing bigger than 10% can show | Centred at 10%, running past the edges (R83). |
| Canvas has no size yet (hidden, 0 × 0) | No fit until it has a size; then it fits once (R83). |
| Shape dragged far off-screen and released | Stored there; Fit or a pan brings it back (R77). |
| Paste of shapes copied far away | Lands at source plus offset, maybe off-screen; the view stays (R77). |
| Wheel while drawing or moving | Zoom or pan applies; the gesture continues at the same drawing point under the pointer (R78). |
| Space pressed mid-gesture | Ignored until the gesture ends (R81). |
| Space while the text or Label editor is open | Types a space (R81). |
| Middle-button press while an edit is open | Pans; the edit stays open (R86). |
| Pinch past 400% or under 10% | Stops at the limit (R79). |
| Window resized | Zoom and top-left drawing point kept (R84). |
| Browser page zoom changed | Canvas re-sizes its backing store as today; the view is unchanged (R89). |
| Load theirs / Keep mine remounts the editor | Opens fitted again (R83). |
| Read-only viewer | Fitted, no controls, wheel left to the page (R88). |
| Touchscreen two-finger gesture | Not handled (Out of Scope). |

### Out of Scope

- Saving the view, per drawing or per account. *(charter default C1)*
- A hand tool, zoom keyboard shortcuts (⌘0, Shift+1 and the like), scroll bars, a minimap,
  rotating the view.
- Auto-panning when a drag nears the canvas edge.
- Touchscreen pinch and two-finger pan (pointer events on touch). *(gap default: the charter
  names the wheel and a trackpad pinch; touch needs multi-pointer tracking)*
- Changing the thumbnail's frame or fit (R49).

## Change: Arrowheads
Status: shipped
Date: 2026-12-11

Today a line's arrowheads are fixed when it is drawn. The Line tool makes none and the Arrow tool
one at the release end (`editor/editorState.ts LINE_TOOL_ARROWS`), and nothing changes them after
(`model/shape.ts ArrowFlags`: "set only by the tool that draws it"; `ui/StylePanel.tsx`: "No
arrowhead toggles"). The model, the painter and the stored format already carry both flags
(`startArrow`, `endArrow`; R4), so this change is a style-panel group and the editor plumbing
behind it. Client only: `model/style.ts`, `model/restyle.ts`, `editor/editorState.ts`,
`ui/StylePanel.tsx`, `DrawingEditor.tsx`. No document change, no new field. Decisions marked
*charter default C2* are the board-room charter's, approved by the owner. *Gap default* marks a
detail picked here, with its reason. Interaction: on a bent line (§Change: Bent arrows, R102) the
heads follow the curve's tangent; neither change needs the other to ship.

### Requirements

- **R91.** **The Arrowheads group.** The style panel gains an **Arrowheads** group, a segmented
  control like Width and Text size, after Width: **None**, **One end**, **Both**. The buttons are
  named "Arrowheads none", "Arrowheads one end" and "Arrowheads both", marked with
  `aria-pressed` like every other choice, with tooltips "None", "One end", "Both". Each shows a
  small icon: `Minus`, `MoveRight`, `MoveHorizontal` from `lucide-react`, already a dependency.
  *(charter default C2: none, one end, both; the icons and place are gap defaults: the toolbar
  already draws Line and Arrow with the first two)*
- **R92.** **What it shows.** With a selection, the group shows when the selection holds at least
  one line, and reads only the lines: no heads is None, exactly one head at either end is One end
  (a start-only line reads One end), two heads is Both, and lines that differ leave no choice
  active (`MIXED`, as the other groups do). A selection without a line hides the group. With
  nothing selected it shows the Current arrowheads, as every group shows the Current style.
  *(charter default C2: a start-only line reads as one end; the display with nothing selected is
  the same as the other style groups)*
- **R93.** **Picking with a selection** changes every selected line in one change: one undo step
  and one autosave, like any style pick (`pickStyle`). None clears both flags and Both sets both.
  One end gives a headless line a head at its end, takes the start head off a two-headed line,
  and leaves a line that already has exactly one head as it is, so a start-only line keeps its
  start head. Boxes and text in the selection are untouched. A pick that changes no line is no
  change: no step, no save. *(charter default C2: applies to selected lines; the One-end mapping
  is a gap default: flipping direction is out, so a pick never moves a head)*
- **R94.** **The next arrow.** Every pick also becomes the Current arrowheads, as every pick
  becomes the Current style. It starts as One end on every mount. The Arrow tool draws with it:
  None draws a headless line, One end a head at the release end (today's arrow), Both a head at
  each end; its preview shows the same. The Line tool always draws headless, whatever the
  choice. *(charter default C2: the Line tool stays headless, the Arrow tool uses the choice,
  default one end)*
- **R95.** **Nothing else changes.** Painting, the hit test, bounds, thumbnails, copy and paste
  already read the flags, and the stored line is unchanged (R4). A pick made mid-gesture changes
  only the Current arrowheads (as `pickStyle` does mid-gesture), so an arrow being drawn keeps
  the heads it started with. *(charter default C2: the model already has the flags)*

### Acceptance Criteria

- [ ] With one line selected, the style panel shows Arrowheads with None, One end and Both, named
      and with tooltips; with only boxes or text selected it doesn't show.
- [ ] A headless line reads None; an end-only line and a start-only line both read One end; a
      two-headed line reads Both; a headless line and a two-headed line selected together leave
      none pressed.
- [ ] With nothing selected the group shows, and One end is pressed on a fresh mount.
- [ ] Both on a selected headless line gives it two heads in one undo step; Undo restores it
      headless.
- [ ] None on a selection of three lines and a rectangle clears every line's heads and leaves the
      rectangle as it was, in one undo step and one save.
- [ ] One end on a two-headed line leaves only the end head; on a start-only line, nothing
      changes (no undo step, no save); on a headless line, an end head appears.
- [ ] After picking Both with nothing selected, the Arrow tool draws a two-headed arrow and its
      preview shows both heads; after None, it draws a headless line.
- [ ] The Line tool draws a headless line whatever the Current arrowheads.
- [ ] A saved and reloaded drawing keeps every line's heads; the stored line has the same fields
      as before.
- [ ] `ui/StylePanel.test.tsx`, `model/restyle.test.ts` and `editor/editorState.test.ts` cover the
      above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Selection of lines with different heads | No choice pressed; a pick sets them all (R92, R93). |
| Start-only line, pick One end | Unchanged; no step, no save (R93). |
| Start-only line, pick Both | Gains the end head (R93). |
| Zero-length line | Its flags change as picked; it still paints nothing (as today). |
| Pick while an arrow is being drawn | Only the Current arrowheads change; the arrow keeps its start heads (R95). |
| Pick while a text or Label edit is open | The edit commits first, as for every pick (existing `pickStyle`). |
| Bent line (§Change: Bent arrows) | Heads follow the curve (R102). |
| Selection of only stale ids | The panel shows the Current style, as today. |

### Out of Scope

- Flipping a line's direction or moving a head from one end to the other. *(charter default C2)*
- Other head shapes (open, dot, bar), head size choices.
- A keyboard shortcut for arrowheads (§Change: Number keys for tools, Out of Scope).

## Change: Bent arrows
Status: shipped
Date: 2026-12-11

A line today is a straight segment between two points (`model/shape.ts LineShape`). Selected
alone, it shows two handles, one on each end (`model/resize.ts shapeHandles`). Everything about a
line assumes it is straight: the painter strokes one segment (`canvas/paint.ts paintLine`), the
heads point along it (`model/arrowhead.ts arrowheadPoints`, `lineShaft`), the hit test measures
distance to it (`model/hitTest.ts distanceToSegment`), its bounds are its endpoints' box
(`model/bounds.ts lineBounds`, read by selection, the Marquee, paste and the thumbnail), and its
Label sits at its midpoint (`model/label.ts layoutLineLabel`). This change lets one line bend into
a single smooth curve with Excalidraw's gesture, stored as one optional number. Client only. The
document stays version 3 with one optional field on a line (`document/drawingDocument.ts`), which
the servers store without reading (ADR-0022). Decisions marked *charter default C3* are the
board-room charter's, approved by the owner. *Gap default* marks a detail picked here, with its
reason. Interactions: the bend handle and the snap distance are screen sizes under the view
(§Change: Room to breathe, R85); heads on a curve follow it whichever ends §Change: Arrowheads
set. Neither change is needed for this one to ship.

### Requirements

- **R96.** **The bend.** A line may carry an optional **`bend`**: a finite number, the signed
  distance in drawing px from the straight midpoint to the middle of the curve, along the line's
  normal `n = (−(y2 − y1), x2 − x1) / length`. The line is then the quadratic Bézier from its
  start to its end whose point at t = ½ is `midpoint + bend × n`, so its control point is
  `midpoint + 2 × bend × n`. An absent `bend`, or 0, is a straight line. *(charter default C3: one
  bend per line, one optional number, the signed offset of the curve's middle)*
- **R97.** **Stored.** `bend` is written after `endArrow` and only when it is non-zero, so a
  drawing with no bent line serializes exactly as before, old drawings open straight, and R13's
  same-text save holds. On read, a `bend` that is present must be a finite number, or the whole
  document is unreadable, as with every other field (R4); 0 reads as straight and is dropped on
  the next write. The version stays 3. *(charter default C3: old lines open straight; Bounds: v3
  with optional fields. Omitting 0 and the strict read are gap defaults: byte-identical old
  drawings, and R4's rule of no partial reads)*
- **R98.** **New lines are straight.** The Line and Arrow tools never set a bend.
- **R99.** **The bend handle.** When exactly one line is selected and it has non-zero length, a
  third handle shows at the curve's middle (the straight midpoint while straight), the same size
  and look as the end handles and painted with them, above the line's Label. Over it the cursor
  is `move`. Several selected shapes, or a zero-length line, show no bend handle. *(charter
  default C3: one selected line shows a handle at its middle; the cursor and zero-length rule are
  gap defaults: a zero-length line has no normal)*
- **R100.** **Dragging the handle** bends the line live so that the curve passes through the
  pointer's projection onto the perpendicular through the straight midpoint. The pointer's
  movement along the line is ignored, because one number holds only the perpendicular part. The
  release commits the drag as one undo step and one change. If the release leaves the curve's
  middle within 6 px on screen of the straight midpoint, the line snaps straight and its `bend` is
  removed. A press on the handle with no drag changes nothing and adds no step, so a double-click
  there still opens the Label editor. A lost pointer or a cancel mid-drag reverts it, as a move
  does. Shift does nothing special. *(charter default C3: drag back within ~6px snaps straight,
  one undo step per drag. Projection, cancel and Shift are gap defaults: one number, and the same
  as every other handle drag)*
- **R101.** **The bend is kept.** Moving the line, dragging either end (with or without Shift's
  45° snap), paste, duplicate, undo, redo and any style pick keep the stored `bend`, so the curve
  keeps its depth in drawing px as its ends move. A line dragged to zero length paints nothing,
  as today, and shows no bend handle; its `bend` is kept and returns when the line has length
  again. *(charter default C3: moving an endpoint keeps the bend; the zero-length rule is a gap
  default: no normal exists there)*
- **R102.** **Everything follows the curve.** The stroke is the curve. Each arrowhead's tip is on
  its end of the curve and points along the curve's tangent there (from the control point toward
  the end), and the shaft stops at the head's base as it does today. The hit test measures the
  distance to the curve, with the same tolerance. The line's bounds are the curve's tight box,
  its extreme included, for the selection highlight, Marquee containment, paste placement, the
  thumbnail's fit and the fit of §Change: Room to breathe (R83). A Label is centred on the
  curve's middle, unrotated, with its gap clipped out of the curve as today; the Label editor
  opens there. The thumbnail paints the curve (R49). *(charter default C3: arrowheads,
  hit-testing, selection bounds, labels and thumbnails follow the curve)*

### Acceptance Criteria

- [ ] Selecting one line shows three handles: both ends and the middle; selecting two shapes, or
      a zero-length line, shows no middle handle.
- [ ] Dragging the middle handle bends the line live into a smooth curve that passes through the
      handle; the handle follows the pointer only across the line, never along it.
- [ ] Releasing the drag adds one undo step; Undo restores the straight line in one step, Redo
      bends it again.
- [ ] Releasing within 6 screen px of the straight midpoint leaves the line straight, with no
      `bend` field stored, and adds no step if it started straight.
- [ ] A press on the middle handle without movement changes nothing; a double-click there opens
      the Label editor.
- [ ] A bent line saved and reloaded is the same curve; a straight line stores no `bend`, and a
      drawing with no bent lines serializes to the same string as before this change.
- [ ] A document with `"bend": "x"` or `"bend": null` on a line is unreadable (R4); `"bend": 0`
      reads as straight.
- [ ] Moving a bent line, dragging either end, copying, pasting and duplicating keep its `bend`
      value unchanged.
- [ ] A bent arrow's head points along the curve at its end and its shaft never pokes past the
      tip, for one head and two.
- [ ] A press within 6 px of the curve selects the line; a press on the straight chord far from
      the curve doesn't.
- [ ] The selection highlight wraps the curve, including its farthest point; a Marquee around
      the chord but not the bulge doesn't select it.
- [ ] A Label on a bent line sits at the curve's middle with the curve gapped under it; the
      Label editor opens there.
- [ ] The thumbnail of a drawing with a bent arrow shows the curve, fitted with its bulge.
- [ ] Tests in `model/` (geometry of the curve, bounds, hit test, arrowheads, label layout,
      resize), `document/drawingDocument.test.ts`, `editor/editorState.test.ts`,
      `canvas/paint.test.ts` and `thumbnail.test.ts` cover the above; `npm test`, `npm run lint`
      and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing (no `bend` anywhere) | Opens straight; re-saves byte-identical (R97). |
| Bend dragged back near straight | Snaps straight, `bend` removed (R100). |
| Bent line dragged to zero length | Paints nothing, no bend handle; bend returns with length (R101). |
| Bent line with a Label, handle under the Label | The handle paints above the Label and takes the press; a double-click there edits the Label (R99, R100). |
| Very deep bend | Allowed; bounds, hit test and thumbnail follow the bulge (R102). |
| Shift-snapping an end of a bent line | The end snaps as today; the bend is kept (R101). |
| Drag lost (pointer capture lost) | Reverts, no step (R100). |
| Stale tab on the build before this change saves a bent line's drawing | That build writes only the fields it knows, so the bend is dropped on its save; reloading the tab fixes it. Accepted: v3 stays, no version gate (Bounds). |
| Zoomed to 10% or 400% | The handle is 8 px and the snap 6 px on screen (R85). |

### Out of Scope

- Several bend points, elbow arrows, arrows bound to shapes. *(charter default C3)*
- A "straighten" button or menu item (dragging back snaps straight).
- Bending boxes, text along a curve, Labels rotated to follow a line.

## Change: Three fonts
Status: shipped
Date: 2026-12-11

Text and Labels have one face today, a system sans stack (`model/text.ts TEXT_FONT_FAMILY`, "not
user-choosable"). The painter and the measurer build their font string from it with
`textFont(fontSize)` (`canvas/paint.ts`, `canvas/canvasTextMeasurer.ts`), the two overlays set it
as their `fontFamily` (`ui/TextEditor.tsx`, `ui/LabelEditor.tsx`), and every measure goes through
`TextMeasurer.lineWidth(line, fontSize)` (`model/text.ts`, `model/label.ts`). The app already
loads Lora through `next/font/google` as `--font-lora` (`src/app/layout.tsx`). This change adds a
**Font** group with three faces. Client only: `client/src/drawing/`, `src/app/layout.tsx` for
Caveat. No new npm dependency (`next/font/google` is part of Next). The document stays version 3
with one optional field per shape. Decisions marked *charter default C4* are the board-room
charter's, approved by the owner. *Gap default* marks a detail picked here, with its reason.
Interaction: under a zoom, the overlays set the shape's face at its size times the zoom
(§Change: Room to breathe, R86).

### Requirements

- **R103.** **The Font group.** The style panel gains a **Font** group, a segmented control after
  the font-size group: **Fireplace** (Lora), **Plain** (today's sans stack, unchanged), **Hand**
  (Caveat), in that order. The buttons are named "Font Fireplace", "Font Plain" and "Font Hand",
  marked with `aria-pressed` like every other choice, and each word is set in its own face.
  *(charter default C4; the words in their own face are a gap default: the choice shows itself,
  for one style attribute)*
- **R104.** **What has a font.** Text, rectangles, ellipses and lines each have a font, exactly
  where they have a font size today (`model/restyle.ts STYLE_KEYS`). For text it is the text's
  face; for a box or a line it is its Label's, held whether or not it has a Label. The group shows
  for any non-empty selection, with no choice pressed when the shapes differ (`MIXED`), and with
  nothing selected it shows the Current font. *(charter default C4 names text and box labels;
  lines are included as a gap default: a line carries a Label and a font size exactly as a box
  does, and leaving it out would split one rule in two)*
- **R105.** **Stored.** Each shape may carry an optional **`font`**: `"fireplace"` or `"hand"`.
  Plain is stored as no `font` key, so a drawing with only Plain shapes serializes exactly as
  before, old drawings open in Plain unchanged, and R13's same-text save holds. On read, a `font`
  that is present must be `"fireplace"`, `"plain"` or `"hand"`, or the whole document is
  unreadable (R4); `"plain"` reads as Plain and is written as absent. The version stays 3.
  *(charter default C4: stored per shape as an optional field, missing = Plain. Omitting Plain
  and the strict read are gap defaults: byte-identical old drawings, and R4's rule)*
- **R106.** **New shapes and the Current font.** A new text, box or line takes the Current font,
  as it takes the Current font size. The Current font starts Plain on every mount, so new text
  starts Plain. A pick with a selection restyles every selected shape in one change (one undo
  step, one autosave) and becomes the Current font, as every pick does (`pickStyle`). *(charter
  default C4: new text starts Plain)*
- **R107.** **The faces.** Fireplace is the Lora that `layout.tsx` already loads (`--font-lora`),
  upright, at weight 400. Hand is Caveat, declared in `layout.tsx` beside Lora through
  `next/font/google` as one variable file: latin subset, `display: 'swap'`, `preload: false`, CSS
  variable `--font-caveat`, so a page that never draws doesn't fetch it. Plain is
  `TEXT_FONT_FAMILY`, unchanged. S, M and L are the same px in every face. *(charter default C4:
  Lora already loaded, Caveat one variable file via next/font. `preload: false` and equal sizes
  are gap defaults: no cost off the drawing pages, and the smallest rule)*
- **R108.** **One font string.** A canvas can't read a CSS variable, so the editor reads each
  face's resolved family from the root's computed style (`--font-lora`, `--font-caveat`), as the
  fire look reads its tokens (`canvas/fireLook.ts`), and falls back to the Plain stack where a
  variable is missing. The painter, the measurer, the Label layout and both overlays use one font
  string per size and face, so `textFont` and `TextMeasurer.lineWidth` take the face. A text's
  stored box is measured in its face, and a font pick on a text re-measures it in the same
  change, as a size pick does (`resizeText`). A box's Label wraps and shrinks in its face
  (`layoutBoxLabel`). *(gap default: one source of truth for paint and measure, the pattern
  `fireLook.ts` already uses)*
- **R109.** **Fonts arriving.** A canvas can't draw a web font before it has loaded. When the
  editor mounts it asks for Fireplace and Hand (`document.fonts.load`) and paints with the
  fallback meanwhile. When a face loads, the editor re-measures every text in that face and
  repaints, once per face. The re-measure isn't a user change: it adds no undo step and doesn't
  autosave by itself, and corrected boxes go out with the next real save. Picking a face that
  hasn't loaded yet starts its load and repaints when it arrives. A face that fails to load
  leaves its shapes in the fallback, with nothing shown. *(charter default C4: the canvas
  re-measures and repaints once fonts load. No save of its own is a gap default: opening a
  drawing must not write it)*
- **R110.** **Thumbnails** (R49) paint and fit with the faces that have loaded by then. A
  thumbnail made before a face arrives uses the fallback, and the next save makes it again.
  *(gap default: a save is never held waiting for a font)*

### Acceptance Criteria

- [ ] With nothing selected, the style panel shows Font with Fireplace, Plain and Hand, each word
      in its own face, and Plain pressed on a fresh mount.
- [ ] Selecting a text, a rectangle, an ellipse or a line shows Font with its face pressed; a
      selection of a Plain text and a Hand rectangle presses none.
- [ ] Picking Hand on a selected text repaints it in Caveat and re-measures its box, in one undo
      step; Undo restores Plain and its old box.
- [ ] Picking Fireplace on a labelled rectangle repaints its Label in Lora, wrapped and shrunk in
      Lora; the Label editor opens in Lora.
- [ ] After picking Hand with nothing selected, a new text is typed and painted in Caveat, and
      the overlay shows Caveat at the same size and place as the paint.
- [ ] A Plain shape stores no `font` key; a drawing with only Plain shapes serializes to the same
      string as before this change; old drawings open unchanged.
- [ ] A document with `"font": "comic"` on a shape is unreadable (R4); `"font": "plain"` reads as
      Plain and is written without the key.
- [ ] `layout.tsx` declares Caveat with `preload: false` and `--font-caveat`; no new package is in
      `package.json`; a page without the editor fetches no Caveat file.
- [ ] Opening a drawing with Hand text before Caveat has loaded paints the fallback, then repaints
      in Caveat with a re-measured box, with no undo step and no save.
- [ ] A missing `--font-caveat` variable (a test without the layout) falls back to the Plain stack
      without throwing.
- [ ] Tests in `model/text.test.ts`, `model/label.test.ts`, `model/restyle.test.ts`,
      `document/drawingDocument.test.ts`, `canvas/canvasTextMeasurer.test.ts`,
      `canvas/paint.test.ts`, `ui/StylePanel.test.tsx`, `ui/TextEditor.test.tsx` and
      `ui/LabelEditor.test.tsx` cover the above; `npm test`, `npm run lint` and `npm run build`
      pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing, no `font` anywhere | Opens Plain, re-saves byte-identical (R105). |
| Face not loaded yet | Fallback paint, then one re-measure and repaint per face; no step, no save (R109). |
| Face fails to load (offline, blocked) | Stays in the fallback; nothing shown (R109). |
| Text created in Hand before Caveat loads | Measured in the fallback, re-measured when it loads (R109). |
| Font pick on an unlabelled box or line | Only its stored `font` changes; nothing repaints differently (R104). |
| Font pick while a text or Label edit is open | The edit commits first, as for every pick. |
| Thumbnail made before a face loads | Fallback in the thumbnail until the next save (R110). |
| Stale tab on the build before this change saves | Drops the `font` keys it doesn't know; reloading fixes it. Accepted: v3 stays (Bounds). |
| Another member opens a Hand drawing | Same faces load for them; the drawing reads the same (R8's rule for colour, here for face). |

### Out of Scope

- More faces, weights, italics, or bold and underline per text.
- A per-account default font, or remembering the Current font between mounts.
- Different S/M/L px per face.
- Using Caveat anywhere outside the drawing editor.

## Change: Warm paper, softer glow
Status: shipped
Date: 2026-12-11

The paper today is `#FBF7F0` (light) and `#221D19` (dark), and the ember glow is a radial
gradient centred on the middle of the bottom edge with a radius of ¾ of the canvas's longer side
(`canvas/paint.ts paintPaper`). It fades from `--drawing-glow` (`#EC9B5F29` light, `#E07A5F33`
dark) to clear, so it is strongest in a hot spot at the bottom edge. The charter's first idea was
flat paper. **The owner overrode it: the glow stays, a little softer (less intrusive) and more
even from top to bottom.** This section follows the override. The tokens live in
`src/app/globals.css` (`--drawing-*`), mirrored by `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` in
`canvas/fireLook.ts` (a test holds them equal) and documented in `client/docs/design-guideline.md`
("Drawing paper and ink"). Client only, no document change. Decisions marked *charter default C5*
are the board-room charter's, those marked *owner override C5* are the owner's, and *gap default*
marks a detail picked here, with its reason. Interaction: the paper and glow are fixed to the
view while the grid follows it (§Change: Room to breathe, R87). This section doesn't need that
one to ship: until it lands, the view is the canvas.

### Requirements

- **R111.** **Warmer paper.** `--drawing-paper` becomes **`#F5EEE1`** (light, a warmer
  off-white) and **`#26201B`** (dark, a warmer charcoal). The grid, the accent, the halo and the
  ink palette are unchanged. *(charter default C5: hex is a starting point)*
- **R112.** **Contrast holds** (WCAG 2, checked 2026-12-11). On `#F5EEE1` the accent `#D4573B` is
  3.48:1, so the selection, Marquee and handles stay at or above 3:1; the ink is 13.6:1 and rust
  4.0:1. On `#26201B` the accent `#F76F53` is 5.64:1, and the halo `#EADFCF` under the ink is
  11.9:1. Every ink keeps its halo class under R8's 3:1 rule (`canvas/ink.ts`): on dark paper the
  ink (1.02:1) gets the halo and rust (3.47:1) and the rest don't, as before; the light paper has
  no halo. A tuned hex that breaks any of these is a tuning bug. *(charter default C5: contrast
  checked against ink and halo)*
- **R113.** **Softer glow.** `--drawing-glow` keeps its colour at about half its alpha:
  **`#EC9B5F14`** light (was `29`) and **`#E07A5F1A`** dark (was `33`). *(owner override C5:
  roughly half its current alpha in each theme)*
- **R114.** **Even top to bottom.** The glow is a vertical linear gradient over the whole canvas:
  the token's alpha at the bottom edge and 70% of it at the top edge, in the token's colour
  throughout (so it never passes through grey), the same in every column. There is no radial
  centre and no hot spot at the bottom edge; the top is only a little less warm than the bottom.
  *(owner override C5: spread evenly, no hot spot at the bottom edge; the 70% is a gap default, a
  tunable reading of "only a little less warm")*
- **R115.** **Fixed to the view.** The paper and the glow are painted in screen space over the
  whole canvas, under everything else, and don't move with a pan or zoom. The dot grid does
  (§Change: Room to breathe, R87). *(owner override C5: paper and glow are fixed to the view, not
  the world)*
- **R116.** **Thumbnails, fallbacks and the guideline.** Thumbnails paint on the new light paper
  and glow (`thumbnail.ts` paints with `FALLBACK_LOOK`) whatever theme is shown. A stored
  thumbnail keeps its old paper until its drawing is next saved. `FALLBACK_LOOK` and
  `DARK_FALLBACK_LOOK` match the new tokens. In `client/docs/design-guideline.md`, the "Drawing
  paper and ink" table shows the new paper and glow values, the glow row reads "Ember glow (even,
  a little warmer toward the bottom)", and the accent figures read 3.5:1 (light) and 5.6:1
  (dark). *(charter default C5: thumbnails use the new light paper; tokens and guideline
  updated)*

### Acceptance Criteria

- [ ] `globals.css` has `--drawing-paper: #F5EEE1` and `--drawing-glow: #EC9B5F14` in light, and
      `#26201B` and `#E07A5F1A` in dark; the grid, accent, halo and ink tokens are unchanged.
- [ ] `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` equal the new tokens, and the existing test that
      holds them equal passes.
- [ ] `paintPaper` paints the glow as one vertical linear gradient from the bottom edge (token
      alpha) to the top edge (70% of it), in the glow's colour throughout; no radial gradient is
      created.
- [ ] On a tall canvas, the glow's alpha at mid-height is between the top and bottom alphas, and
      every column is the same.
- [ ] In the dark theme, ink-coloured strokes still paint on the halo; rust and the lighter inks
      still don't.
- [ ] A new thumbnail's background is `#F5EEE1` under the glow, in either theme.
- [ ] `client/docs/design-guideline.md` shows the new paper and glow values, the glow's new
      description and the accent's new contrast figures.
- [ ] Switching the theme repaints with the new paper and glow, as today.
- [ ] Tests in `canvas/paint.test.ts`, `canvas/fireLook.test.ts`, `canvas/ink.test.ts` and
      `thumbnail.test.ts` cover the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Token missing or unreadable | The theme's fallback look, now the new values (R116). |
| Very short or very wide canvas | The gradient still spans bottom to top; no hot spot (R114). |
| Thumbnails stored before this change | Keep the old paper until the drawing is next saved (R116). |
| Before §Change: Room to breathe lands | Paper and glow fill the canvas as today; no view to fix them to (R115). |
| Zoomed or panned (after Room to breathe) | Paper and glow don't move; the grid does (R115). |

### Out of Scope

- Flat paper with no glow (the charter's first idea, overridden by the owner).
- New ink colours, a new grid colour, a new accent or halo.
- Regenerating stored thumbnails.
- A user setting for the paper or the glow.

## Change: Number keys for tools
Status: shipped
Date: 2026-12-11

The toolbar is click only (`ui/Toolbar.tsx`: "Click only"). Its tools are, in order, Select,
Rectangle, Ellipse, Line, Arrow, Text (`TOOLS`). Each editor key listens on the document only
while focus is inside the editor (`input/useDocumentKeyDown.ts`, R3), and each leaves a key typed
into a text field alone (`input/deleteKey.ts targetKind`). This change adds keys 1–6 for the
tools. Client only: `input/` (a new tool-key module and hook beside the others), `ui/Toolbar.tsx`,
`DrawingEditor.tsx`. No document change. Decisions marked *charter default C6* are the
board-room charter's, approved by the owner. *Gap default* marks a detail picked here, with its
reason. Interaction: §Change: Room to breathe has no hand tool, so 1–6 stay six.

### Requirements

- **R117.** **Keys 1–6** choose Select, Rectangle, Ellipse, Line, Arrow and Text, in the
  toolbar's order, exactly as clicking that tool's button does (the same `chooseTool`). The digit
  is the character typed (`event.key` "1" to "6"), from the top row or the numpad, so a layout
  that types digits with Shift works too. A handled digit is `preventDefault`ed. *(charter
  default C6; reading `event.key` is a gap default: the key is the number the user sees)*
- **R118.** **The same focus rule as every editor key (R3).** The digits act only while the
  editor has the keys, and never while a text field, the text editor or the Label editor has
  focus, where the digit is typed. A digit with Ctrl, ⌘ or Alt held is ignored and left to the
  browser and the OS (⌘1 switches tabs). A digit during a pointer gesture (a draw, move, resize,
  bend, Marquee or pan) is ignored, so a gesture is never cut short. Holding a key down repeats
  the same choice, which changes nothing. *(charter default C6: never while typing, ignored with
  Ctrl/⌘/Alt held; the gesture rule is a gap default: Delete already holds off mid-gesture)*
- **R119.** **Each button shows its number**, small, in its bottom-right corner, in the muted
  foreground and hidden from assistive tech (`aria-hidden`). The tooltip reads "Rectangle (2)".
  The accessible name stays "Rectangle", and `aria-keyshortcuts="2"` carries the key. Undo and
  Redo get no number. The toolbar stays one row and fits a 375 px screen. *(charter default C6:
  a small corner number and the tooltip; the name and `aria-keyshortcuts` are gap defaults: the
  name a screen reader reads doesn't change)*

### Acceptance Criteria

- [ ] With the canvas focused, pressing 1, 2, 3, 4, 5 and 6 makes Select, Rectangle, Ellipse,
      Line, Arrow and Text the pressed tool, in turn; numpad digits do the same.
- [ ] A handled digit is `preventDefault`ed; 7, 8, 9 and 0 do nothing and aren't prevented.
- [ ] With a toolbar or style-panel button focused, the digits work too (focus inside the
      editor, R3).
- [ ] In the text editor, the Label editor, the board's or a plan's title field and any dialog,
      a digit is typed and the tool doesn't change.
- [ ] Ctrl+2, ⌘+2 and Alt+2 don't change the tool and aren't prevented.
- [ ] A digit pressed mid-draw doesn't change the tool; the shape is drawn as it would be
      without it.
- [ ] Each tool button shows its number in its corner; hovering Rectangle shows "Rectangle (2)";
      its accessible name is "Rectangle" and it has `aria-keyshortcuts="2"`.
- [ ] Undo and Redo show no number.
- [ ] The toolbar is one row at 375 px wide.
- [ ] Tests in `input/` (the new key module and hook) and `ui/Toolbar.test.tsx` cover the above;
      `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Focus on the page, outside the editor | No listener; the digit is the page's (R118, R3). |
| Text or Label editor open and focused | The digit is typed (R118). |
| A digit mid-gesture | Ignored (R118). |
| A layout that types digits with Shift | Works: the typed character is the digit (R117). |
| Key held down | Repeats the same choice; nothing changes (R118). |
| Read-only viewer | No toolbar, no keys (as today). |

### Out of Scope

- Letter shortcuts (V, R, O and the like), rebinding keys, keys for style options or the zoom
  control. *(charter default C6)*
- A shortcuts help sheet.

## Change: Double-click to type
Status: shipped
Date: 2026-12-11

Today a double-click under Select edits what it lands on and nothing else: the canvas sends
`doubleClickAt` (`canvas/CanvasSurface.tsx onDoubleClick`, only under Select, not while an edit is
open or Space pans), and the reducer opens the editor on the topmost hit or a lone selected
shape's handle (`editor/editorState.ts`, `openEditorOn`), returning the state unchanged on empty
space. New text is made only by the Text tool, whose press opens an edit at the press point in
the Current style (`textPress`, `newTextStyle`). This change makes a double-click on empty space
open new text there. Client only: `editor/editorState.ts`, `canvas/CanvasSurface.tsx` (its
comment), `DrawingEditor.tsx` only if a test needs it. No document change. Decisions marked
*charter default D1* are the board-polish charter's, approved by the owner. *Gap default* marks a
detail picked here, with its reason. Interactions: the new text takes the Current font size,
Medium (16px) on a fresh mount once §Change: Four text sizes lands (R124), and it is typed in the
text editor whose keys §Change: Enter is a new line sets (R127–R130). Neither is needed for this
section to ship.

### Requirements

- **R120.** **Double-click empty space to type.** Under Select, a double-click on empty space
  opens an edit for new text at the double-click point, exactly as a Text-tool press there does:
  its top-left is the point (in drawing space, through the view, R86), and it takes the Current
  style's stroke, font size and font (`newTextStyle`). It opens even when something else is
  selected: the Selection clears and the edit opens. *(charter default D1; the top-left at the
  point is a gap default: the same place a Text-tool press puts it)*
- **R121.** **What counts as empty.** Empty space is where today's double-click finds nothing to
  edit: no lone selected shape's handle under the point and no topmost hit (a text, a box or line
  near its stroke, or a label box). A double-click on a shape, a line's Label or a text still
  edits it as today, and inside a box's label area still edits that box's Label. Only Select does
  this; under Rectangle, Ellipse, Line, Arrow and Text a click keeps its behaviour and a
  double-click opens nothing new. *(charter default D1)*
- **R122.** **The edit is an ordinary new-text edit.** The tool stays Select throughout (the
  toolbar shows Select pressed), and finishing it leaves Select with the new text selected, as a
  finished Text-tool edit does (`commitText`). Finishing blank makes nothing: no step, no save. A
  finished non-blank text is one undo step and one autosave, appended on top. A double-click
  while an edit is open behaves as its presses do: the first press finishes the open edit (the
  existing rule), and the double-click then opens new text at its point if that point is empty.
  A double-click with Space held (a pan) or during a gesture opens nothing, as today. *(gap
  default: reuse the Text tool's edit and today's press rules unchanged, so there is one way new
  text is made)*

### Acceptance Criteria

- [ ] Under Select with nothing selected, a double-click on empty canvas opens the text editor
      with its top-left at the double-click point, in the Current stroke, size and font.
- [ ] With a rectangle selected, a double-click on empty canvas clears the Selection and opens the
      text editor at the point.
- [ ] Typing "hi" and clicking empty canvas adds one text at the point, selects it, leaves Select
      as the tool, and adds one undo step; Undo removes it.
- [ ] Double-clicking empty canvas and finishing without typing adds nothing: no undo step, no
      save.
- [ ] A double-click on a text edits that text; on a rectangle's stroke or inside its label area,
      the rectangle's Label editor opens; on a line or its Label, the line's Label editor opens;
      on a selected box's handle, that box's Label editor opens. None opens new text.
- [ ] Under the Text, Rectangle, Ellipse, Line and Arrow tools, a double-click on empty canvas
      opens no edit beyond what those tools' presses already do.
- [ ] At 200% zoom after a pan, the new text's top-left is the drawing point under the
      double-click, and the overlay sits there.
- [ ] With Space held, a double-click pans and opens nothing.
- [ ] Tests in `editor/editorState.test.ts` (and `DrawingEditor.test.tsx` for the overlay, using
      the centred fixture coordinates the fitted open needs, R83) cover the above; `npm test`,
      `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Something selected, double-click empty space | Selection clears, new text opens (R120). |
| Double-click inside an unfilled box's label area | Edits that box's Label, as today (R121). |
| Double-click on a shape under another tool | No change from today (R121). |
| Edit open, double-click empty space elsewhere | The first press finishes it; the double-click opens new text there (R122). |
| Finish blank | Nothing made, no step, no save (R122). |
| Space held, or mid-gesture | Nothing opens (R122). |
| Read-only viewer | No editor, no double-click (as today). |

### Out of Scope

- Double-click to type under any tool but Select. *(charter default D1)*
- Double-click on empty space for anything else (zoom, a new box).
- Centring the new text on the point, or any snapping.

## Change: Four text sizes
Status: shipped
Date: 2026-12-11

Text sizes today are three, `TEXT_SIZES = { S: 16, M: 24, L: 36 }` (`model/text.ts`), offered in
the style panel as one segmented control (`model/style.ts STYLE_PALETTE.fontSizes`, built from
`TEXT_SIZES`; `ui/StylePanel.tsx`, buttons "Font size S" with tooltips from `SIZE_WORDS`). The
Current style starts at M (`DEFAULT_STYLE.fontSize: TEXT_SIZES.M`), so new text, box Labels and
line Labels start at 24px. A shape stores its size as px (`fontSize`, any finite number > 0, R4),
never the name, and a box Label shrinks to fit down to `MIN_LABEL_SIZE = 12` (`model/label.ts`).
This change makes four sizes with a smaller default. Client only: `model/text.ts`,
`ui/StylePanel.tsx`, comments in `model/style.ts`. No document change. Decisions marked *charter
default D2* are the board-polish charter's, approved by the owner. *Gap default* marks a detail
picked here, with its reason. Interaction: text opened by a double-click (§Change: Double-click
to type, R120) takes the Current size, so it starts Medium too.

### Requirements

- **R123.** **Four sizes.** `TEXT_SIZES` becomes **Small 12 · Medium 16 · Large 24 · Extra large
  36** px. The size group shows four buttons in that order, **S**, **M**, **L**, **XL**, named
  "Font size S", "Font size M", "Font size L" and "Font size XL", with tooltips "Small",
  "Medium", "Large" and "Extra large", marked with `aria-pressed` as today. The group's caption
  stays "Text size" or "Label size" (as today), and the panel stays one group per row, fitting a
  375 px screen. *(charter default D2; the names and tooltips follow the existing pattern, a gap
  default)*
- **R124.** **Medium is the default.** The Current style starts at Medium (16px) on every mount,
  so new text, new box Labels and new line Labels are 16px until a size is picked
  (`DEFAULT_STYLE.fontSize` stays `TEXT_SIZES.M`). *(charter default D2)*
- **R125.** **Stored drawings keep their px.** No migration and no document change: a stored
  `fontSize` is painted and measured as stored. The panel presses the size whose px equals the
  shape's, so a stored 24px text now reads **L**, 16px reads M, 36px reads XL and 12px reads S; a
  px that matches none presses none, as today. Picking a size re-measures a text (`resizeText`)
  as today. *(charter default D2)*
- **R126.** **The Label floor stays 12px.** A box Label shrinks to fit down to
  `MIN_LABEL_SIZE = 12` as today. A Small Label is already at the floor, so it never shrinks: it
  wraps, and a Label still too long is cut with the ellipsis at 12px, as a Label at the floor is
  today. *(charter default D2; the Small-at-the-floor reading is what the existing
  `Math.min(MIN_LABEL_SIZE, fontSize)` already does)*

### Acceptance Criteria

- [ ] `TEXT_SIZES` is `{ S: 12, M: 16, L: 24, XL: 36 }`; `STYLE_PALETTE.fontSizes` lists the four
      in that order.
- [ ] With nothing selected, the size group shows S, M, L and XL, named "Font size S" to "Font size
      XL", with tooltips Small, Medium, Large and Extra large, and M pressed on a fresh mount.
- [ ] A new text, a new rectangle's Label and a new line's Label are 16px on a fresh mount.
- [ ] Picking XL on a selected text makes it 36px and re-measures its box in one undo step.
- [ ] A stored drawing with a 24px text opens with the text painted at 24px and L pressed when it
      is selected; a 16px text reads M; a 20px text presses none. Re-saving changes no
      `fontSize`.
- [ ] A Small (12px) Label too long for its box wraps at 12px and ends with the ellipsis; it never
      paints below 12px.
- [ ] The style panel with the size group fits a 375 px wide screen.
- [ ] Tests in `model/text.test.ts`, `model/style.test.ts`, `model/label.test.ts` and
      `ui/StylePanel.test.tsx` cover the above, and tests that assumed a 24px default are moved to
      16px; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing with 16/24/36px shapes | Painted as stored; read as M / L / XL (R125). |
| Shape with an off-palette px | Painted as stored; no size pressed (R125). |
| Small Label too long for its box | Wraps and is cut with the ellipsis at 12px; no shrink below 12 (R126). |
| Selection mixing 16px and 24px | No size pressed (`MIXED`), as today. |
| Stale tab on the build before this change | Offers S/M/L at the old px; drawings stay readable both ways (px are stored). |

### Out of Scope

- Migrating stored sizes to keep their old name (a 24px text staying "M"). *(charter default D2)*
- A custom size input, or sizes per face.
- Changing the Label floor. *(charter default D2)*

## Change: Enter is a new line
Status: shipped
Date: 2026-12-11

The two editors key Enter differently today. The text editor (`ui/TextEditor.tsx`) leaves Enter
to the textarea, so it types a new line, and finishes on Escape or when focus leaves. The Label
editor (`ui/LabelEditor.tsx`) finishes on Enter, types a new line on Shift+Enter, cancels on
Escape and finishes when focus leaves. Both leave keys that belong to an IME composition alone
(`isComposing`, or Safari's `keyCode` 229). This change makes Enter a new line in both and gives
both one finishing key. Client only: `ui/TextEditor.tsx`, `ui/LabelEditor.tsx`, one shared pure
helper beside them. No document change. Decisions marked *charter default D3* are the
board-polish charter's, approved by the owner. *Gap default* marks a detail picked here, with its
reason. Interaction: the text a double-click opens (§Change: Double-click to type, R120) is typed
in the same text editor, so these keys apply to it.

### Requirements

- **R127.** **Enter is a new line** in the text editor and in the Label editor, box and line
  Labels alike. In a box Label it is a hard break inside the wrapped Label, and a line Label,
  which never wraps, breaks only there. *(charter default D3)*
- **R128.** **Modified Enter finishes.** Enter with **⌘, Ctrl, Alt or Shift** held finishes the
  edit, keeping what was typed, in both editors and on every platform: no platform is sniffed
  for the keys. The key is `preventDefault`ed and stopped, so no new line is typed and no page
  key handler sees it. Finishing is the same finish a click outside gives: the text editor
  commits (`commitText`), the Label editor commits (`commitLabel`). An Enter that belongs to an
  IME composition stays the IME's, as today. *(charter default D3)*
- **R129.** **Escape and clicking outside are unchanged.** Escape finishes a text and cancels a
  Label; focus leaving for another element of the page finishes either; the window losing focus
  doesn't. *(charter default D3)*
- **R130.** **A finish hint.** While either editor is open, a small hint reads **"⌘↵ to finish"**
  on a Mac and **"Alt↵ to finish"** elsewhere. It sits just below the editor's box, left-aligned
  with a text and centred under a Label, at a fixed size (`text-xs`, not scaled by the zoom), in
  the muted foreground, and takes no pointer events. Its text is the textarea's accessible
  description (`aria-describedby`). A Mac is read from the browser's platform string (Mac, iPhone
  or iPad), and only for the hint's words. *(charter default D3: the hint and its words; its
  place, look, description and the platform test are gap defaults: the smallest hint that a
  screen reader also gets, out of the way of the text)*

### Acceptance Criteria

- [ ] In the text editor, Enter types a new line and the edit stays open; ⌘+Enter, Ctrl+Enter,
      Alt+Enter and Shift+Enter each finish it with the typed text kept and no extra new line.
- [ ] In a box's Label editor, Enter types a new line and the edit stays open; ⌘, Ctrl, Alt and
      Shift+Enter each finish it, keeping the Label as typed.
- [ ] In a line's Label editor, Enter types a new line; the finished Label paints on two lines.
- [ ] A finishing Enter is `preventDefault`ed and doesn't reach the page: the page's "Enter edits
      the selected shape" doesn't reopen the editor after it.
- [ ] Escape still finishes a text and cancels a Label; clicking outside still finishes either.
- [ ] An Enter that belongs to an IME composition (`isComposing`, or `keyCode` 229) neither
      finishes nor is prevented.
- [ ] With a Mac platform string the hint reads "⌘↵ to finish", otherwise "Alt↵ to finish"; it
      shows below the open editor, is the textarea's description, and is gone when the edit
      finishes.
- [ ] At 200% zoom the hint keeps its size and sits below the scaled editor.
- [ ] Tests in `ui/TextEditor.test.tsx`, `ui/LabelEditor.test.tsx` and the new helper's test cover
      the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| IME composing, Enter pressed | The IME's; no finish, no prevent (R128). |
| ⌘+Enter on Windows, Ctrl+Enter on a Mac | Finishes: any of the four modifiers works everywhere (R128). |
| Label at the 200-character cap, Enter | No new line is added (the cap drops it, as any character); the edit stays open. |
| Blank text finished with ⌘+Enter | Nothing made or the text removed, as any blank finish (existing rule). |
| Editor near the canvas's bottom edge | The hint may be cut off by the canvas's edge; the keys still work (R130). |
| Opened by the page's Enter on a selected shape | That Enter only opens it; the editor starts empty of new lines (as today). |

### Out of Scope

- Rebinding the finishing key, or per-platform finishing keys. *(charter default D3)*
- Changing Escape's meaning in either editor. *(charter default D3)*
- A shortcuts help sheet.

## Change: Rounded boxes
Status: shipped
Date: 2026-12-11

Rectangles have square corners today: `canvas/paint.ts paintShape` fills with `fillRect` and
strokes with `strokeRect`, and a Label is clipped to the rectangle inside the stroke
(`clipInsideStroke`). A rectangle stores its geometry and style (`model/shape.ts BoxShape`,
`document/drawingDocument.ts boxFields`); optional fields have a precedent: a line's `bend` is
written only when non-zero (R97), and any shape's `font` only when not Plain, a bad value making
the document unreadable (R105). Arrowheads set the pattern for a style that only one type has: a
panel group shown when the Selection holds that type, a Current value that starts each mount, and
its own pick (`pickArrowheads`, `selectionArrowheads`, `rearrow`; R91–R95). This change adds a
**Corners** group for rectangles, with rounded corners as the default. Client only:
`model/shape.ts`, `model/style.ts`, `model/restyle.ts`, `editor/editorState.ts`,
`canvas/paint.ts`, `document/drawingDocument.ts`, `ui/StylePanel.tsx`, `DrawingEditor.tsx`. The
document stays version 3 with one optional field. Decisions marked *charter default D4* are the
board-polish charter's, approved by the owner. *Gap default* marks a detail picked here, with its
reason.

### Requirements

- **R131.** **The Corners group.** The style panel gains a **Corners** group, a segmented control,
  after Arrowheads and before the size group: **Sharp**, **Round**, **Rounder**, named "Corners
  sharp", "Corners round" and "Corners rounder", tooltips "Sharp", "Round" and "Rounder",
  marked with `aria-pressed`. Each shows a small square outline with that corner, drawn in CSS
  (radius 0, 3 and 6 px), hidden from assistive tech. *(charter default D4: the group and its
  three choices; the place and the CSS marks are gap defaults: shape groups before text groups,
  and no icon dependency)*
- **R132.** **What it shows.** With a selection, the group shows when the Selection holds at least
  one rectangle, and reads only the rectangles: one choice when they agree, none pressed when they
  differ (`MIXED`). A Selection with no rectangle (only ellipses, lines and text) hides it. With
  nothing selected it shows the Current corners. *(charter default D4: rectangles only; the
  display rules are Arrowheads' (R92), a gap default)*
- **R133.** **Picking, and the next rectangle.** A pick with a selection changes every selected
  rectangle in one change: one undo step, one autosave. Other shapes are untouched, and a pick
  that changes no rectangle is no change (no step, no save). Every pick also becomes the Current
  corners, which start **Round** on every mount. The Rectangle tool draws with the Current
  corners, fixed at the press as a draft's arrowheads are, and its preview shows them. A pick
  mid-gesture changes only the Current corners. An open text or Label edit commits first, as for
  every pick. *(charter default D4: applies to selected rectangles and the next one; the rest
  follows Arrowheads, R93–R95, a gap default)*
- **R134.** **Stored.** A rectangle may carry an optional **`corners`**: `"sharp"` or
  `"rounder"`. Round is stored as no key, so every rectangle without the field, existing ones
  included, reads Round, and a drawing with only Round rectangles serializes as before. On read,
  a `corners` on a rectangle must be `"sharp"`, `"round"` or `"rounder"`, or the whole document is
  unreadable (R4); `"round"` reads as Round and is written as absent. A `corners` on any other
  type is ignored and not written, as a `bend` on a box is today. The field is written after
  `fontSize`, before `label`. The version stays 3. *(charter default D4: absent = Round, only
  Sharp and Rounder stored; the strict read, `"round"` accepted, other types ignored and the
  field's place are gap defaults following `font` (R105) and `bend` (R97))*
- **R135.** **Painted.** A rectangle's fill and stroke follow one rounded path on its box, the
  stroke centred on the edge as today. The corner radius, in drawing px, is **Sharp 0, Round 8,
  Rounder 20**, capped at half the box's shorter side; it scales with the zoom like the rest of
  the drawing and doesn't change with the stroke width. Every place that paints a rectangle
  shows it: the canvas, the draw preview, the halo pass under too-dark ink, and thumbnails
  (R49). *(charter default D4: radii and the cap)*
- **R136.** **Hit-testing, bounds and Labels stay rectangular.** A press in the cut-off corner of
  a rounded rectangle still hits it; its bounds, selection outline, handles, Marquee test and
  resize are the box's; its Label is laid out and clipped to the rectangle inside the stroke as
  today. The Label's padding keeps it inside the curve at every radius (at Rounder the curve is
  about 3 px in at the padding line). Ellipses, lines and text are unchanged. *(charter default
  D4)*

### Acceptance Criteria

- [ ] With nothing selected, the style panel shows Corners with Sharp, Round and Rounder, named
      and with tooltips, and Round pressed on a fresh mount.
- [ ] Selecting a rectangle shows Corners with its value pressed; a Sharp and a Round rectangle
      together press none; a selection of only ellipses, lines and text hides the group.
- [ ] Picking Rounder on two selected rectangles and an ellipse rounds both rectangles, leaves the
      ellipse, in one undo step and one save; Undo restores them.
- [ ] Picking Round on a selection of Round rectangles changes nothing: no step, no save.
- [ ] After picking Sharp with nothing selected, the Rectangle tool's preview and the drawn
      rectangle are Sharp.
- [ ] An existing drawing's rectangles (no `corners`) paint Round and re-save to the same string.
- [ ] A Sharp rectangle stores `"corners": "sharp"`, a Rounder one `"rounder"`, a Round one no
      key; each reads back the same.
- [ ] A document with `"corners": "oval"` on a rectangle is unreadable (R4); `"corners": "round"`
      reads Round and is written without the key; `"corners": "sharp"` on an ellipse is dropped.
- [ ] The rounded path's radius is 8 (Round) and 20 (Rounder) on a large box, and half the shorter
      side on a 24×100 box at Rounder; fill and stroke follow the same path.
- [ ] A press in the cut-off corner of a Rounder rectangle selects it; its selection outline and
      handles are the box's.
- [ ] A new thumbnail paints rectangles with their corners.
- [ ] Tests in `model/restyle.test.ts`, `editor/editorState.test.ts`, `canvas/paint.test.ts`,
      `document/drawingDocument.test.ts`, `ui/StylePanel.test.tsx` and `thumbnail.test.ts` cover
      the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing, no `corners` anywhere | Rectangles paint Round; re-saves byte-identical (R134). |
| Box smaller than twice the radius | Radius capped at half the shorter side (R135). |
| Press in a rounded-off corner | Hits the rectangle (R136). |
| Labelled Rounder rectangle | Label laid out and clipped as today; stays inside the curve (R136). |
| Pick while a rectangle is being drawn | Only the Current corners change; the draft keeps its own (R133). |
| Selection of only stale ids | The panel shows the Current style and corners, as today. |
| Thumbnails stored before this change | Keep square corners until the drawing is next saved. |
| Stale tab on the build before this change saves | Drops the `corners` keys it doesn't know; those rectangles read Round. Accepted: v3 stays (Bounds). |
| Copy, paste, duplicate | The copy keeps its corners. |

### Out of Scope

- Corners on ellipses, lines or text, or a free radius input. *(charter default D4)*
- Rounded hit-testing, bounds or Label clipping. *(charter default D4)*
- Per-corner radii.

## Change: Light ink on dark paper
Status: shipped
Date: 2026-12-11

The ink, the first palette swatch (`#2B211C`, `model/style.ts PALETTE_COLOURS[0]`, the
`--drawing-ink` token in both themes), paints its stored colour on both papers today. On the dark
paper `#26201B` it is 1.02:1, so the ink rule puts it on the `--drawing-halo` `#EADFCF`
(`canvas/ink.ts inkHalo`, painted by `canvas/paint.ts withHalo`; in the text and Label editors'
overlays by `haloTextShadow`). A Label's colour comes from `labelInk` on the stored stroke and
fill. The style panel paints each swatch its stored colour (`ui/StylePanel.tsx swatch`). This
change paints that one ink warm off-white on the dark paper, with no halo. Client only:
`src/app/globals.css`, `canvas/fireLook.ts`, `canvas/ink.ts`, `canvas/paint.ts`,
`ui/StylePanel.tsx`, `ui/TextEditor.tsx`, `ui/LabelEditor.tsx`, `DrawingEditor.tsx` (handing the
look to the panel), `client/docs/design-guideline.md`. No document change. Decisions marked *owner
decision* are the owner's, asked for directly and approved. *Gap default* marks a detail picked
here, with its reason.

**This amends R8 for the ink alone.** R8 says "a shape's stored colour is the palette value, so a
drawing reads the same in either theme". The stored colour is still the palette value, and every
other ink still paints that value in both themes, but the ink no longer paints the same in both:
it paints dark on the light paper and light on the dark paper. A drawing still reads right in
either theme, because the stored value never changes. *(owner decision)*

### Requirements

- **R137.** **The ink paints by theme.** A stroke, fill or text colour equal to the ink
  `#2B211C` (in either case, as `sameColour` compares) paints in the paper's **painted ink**: on
  the light paper the ink itself, `#2B211C`, as today; on the dark paper **`#EADFCF`**, a warm
  off-white (the dark halo's colour). Every other colour, palette or not, paints its stored value
  as today. *(owner decision)*
- **R138.** **The stored value never changes.** What a shape stores, what a pick stores, the
  Current style, the clipboard and the document hold the ink as `#2B211C`, as today. Painting
  reads it; nothing rewrites it, so there is no migration and a re-save is byte-identical.
  Existing drawings follow in either theme, and switching the theme repaints them as it does
  today. *(owner decision)*
- **R139.** **Wherever the ink is painted.** The painted ink is used for the ink's strokes
  (rectangles, ellipses, lines and arrowheads), fills, text and Labels, on the canvas, in the
  draw preview, in the read-only view, and in the text and Label editors' overlays, which show the
  colour the canvas paints after the edit. A Label's readable-ink rule (`labelInk`: the stroke
  colour where it reads at 4.5:1 on the fill, else black or white) is decided on the painted
  colours, so on the dark paper a Label on an ink fill is judged against `#EADFCF`. *(owner
  decision: strokes, fills and text and Label colour; deciding the Label rule on painted colours
  is a gap default: it must read on what is shown)*
- **R140.** **No halo for the ink.** The ink rule (R8, R112: a colour under 3:1 on its paper gets
  the halo) is applied to the painted colour, so on the dark paper the ink (`#EADFCF`, 11.9:1 on
  `#26201B`) paints with no halo, on the canvas and in the overlays. The rule itself is unchanged:
  coral, peach, rust and amber keep their class as R112 states (none of them needs the halo on the
  dark paper), any other stored colour too dark for the paper still gets it, and the light paper
  still has none. *(owner decision: no halo; other inks unchanged)*
- **R141.** **A token, mirrored.** The painted ink is a new token, **`--drawing-ink-painted`**:
  `#2B211C` in light and `#EADFCF` in dark. `readFireLook` reads it with the rest of the look,
  and `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` mirror it (the test that holds them equal to the
  tokens covers it), so a missing or unreadable token falls back per theme. `--drawing-ink` stays
  `#2B211C` in both themes (the stored value, which its test holds equal to `PALETTE_COLOURS`),
  and `--drawing-halo` is unchanged. *(owner decision: the halo's colour, as a token; the name and
  a separate token are gap defaults: the stored ink's token can't change, and the halo token is
  `none` on the light paper)*
- **R142.** **The panel's ink swatch** in the Stroke group and in the Fill group paints the
  painted ink of the shown theme (`#2B211C` light, `#EADFCF` dark) and follows a theme switch. Its
  name stays "Stroke ink" or "Fill ink", and a pick stores `#2B211C`. The other swatches paint
  their stored colour as today. *(owner decision: it shows the colour it paints; both groups is a
  gap default: a fill paints the ink too, R139)*
- **R143.** **Thumbnails and the guideline.** Thumbnails paint with the light look
  (`FALLBACK_LOOK`, R116), so the ink is dark in them whatever theme is shown, as today. In
  `client/docs/design-guideline.md` the "Drawing paper and ink" table gains a row "Ink as painted
  (the ink swatch's colour on each paper)" for `--drawing-ink-painted` (`#2B211C` / `#EADFCF`), and
  the bullet on the ink palette says that the stored palette is the same in both themes, that the
  ink alone paints light on the dark paper (with no halo), and that the halo remains for any
  stored colour too dark for the paper. *(owner decision: thumbnails unchanged; the guideline's
  words are a gap default)*

### Acceptance Criteria

- [ ] `globals.css` has `--drawing-ink-painted: #2B211C` in light and `#EADFCF` in dark;
      `--drawing-ink` and `--drawing-halo` are unchanged.
- [ ] `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` carry the painted ink and equal the tokens; the
      existing test that holds them equal passes.
- [ ] In the dark theme, an ink rectangle, ellipse, line with arrowheads and text paint
      `#EADFCF` with no halo pass; `#2b211c` in lower case does the same.
- [ ] In the light theme, the same shapes paint `#2B211C` with no halo, as today.
- [ ] In the dark theme, an ink-filled rectangle fills `#EADFCF`; its unfilled ink Label paints
      `#EADFCF` with no halo; a Label on an ink fill takes black or white by contrast with
      `#EADFCF`.
- [ ] In the dark theme, a coral, peach, rust or amber shape paints its stored colour with the
      same halo decision as before; a stored `#000000` stroke still gets the halo.
- [ ] Opening the text editor on an ink text, and the Label editor on an ink Label, in the dark
      theme shows `#EADFCF` text with no `text-shadow`.
- [ ] Switching the theme repaints ink shapes, the open overlay and the ink swatch in the new
      theme's painted ink.
- [ ] The Stroke and Fill groups' ink swatch paints `#EADFCF` in the dark theme and `#2B211C` in
      light; it is still named "Stroke ink" or "Fill ink", and picking it stores `#2B211C`.
- [ ] A drawing with ink shapes re-saves byte-identical in either theme.
- [ ] A new thumbnail made in the dark theme paints the ink `#2B211C`.
- [ ] `client/docs/design-guideline.md` has the painted-ink row and the reworded ink bullet.
- [ ] Tests in `canvas/ink.test.ts`, `canvas/fireLook.test.ts`, `canvas/paint.test.ts`,
      `ui/StylePanel.test.tsx`, `ui/TextEditor.test.tsx`, `ui/LabelEditor.test.tsx` and
      `thumbnail.test.ts` cover the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Existing drawing opened in the dark theme | Its ink paints `#EADFCF` with no halo; nothing stored changes (R138). |
| `#2b211c` stored in lower case | Paints as the ink (R137). |
| Ink stroke on an ink fill, dark paper | Both paint `#EADFCF`; the Label takes black, decided on the painted colours (R139). |
| Ink stroke on an ink fill, light paper | Both paint `#2B211C`; the Label takes white, as today (R139). |
| Off-palette dark stroke on the dark paper | Paints its stored colour on the halo, as today (R140). |
| Theme switched with an editor open | The overlay repaints in the new painted ink; the edit stays open (R139). |
| `--drawing-ink-painted` missing or unreadable | The theme's fallback look's painted ink (R141). |
| Thumbnail made in the dark theme | Light paper, dark ink, as today (R143). |
| Stale tab on the build before this change | Paints the ink dark on its halo; stored values are the same, so saves agree (R138). |

### Out of Scope

- Changing the stored ink, or storing a per-theme ink.
- Theme-aware painting for coral, peach, rust or amber, or new inks.
- Dark-paper thumbnails, or regenerating stored thumbnails.
- Retuning the halo or the ink rule's 3:1.
- A user setting for ink colours.

## Change: Thin by default
Status: shipped
Date: 2026-12-11

The Current style starts each mount at the medium stroke width, 2px (`model/style.ts
DEFAULT_STYLE.strokeWidth: 2`, copied into `DEFAULT_CURRENT_STYLE`, which `editor/editorState.ts`
starts from). The panel offers thin 1, medium 2 and thick 4 (`STYLE_PALETTE.widths`). A shape
stores its width as px (R4). This change makes new shapes thin. Client only: `model/style.ts`,
and tests that assumed a 2px default. No document change. Decisions marked *owner decision* are
the owner's, asked for directly and approved. *Gap default* marks a detail picked here, with its
reason.

### Requirements

- **R144.** **Thin is the default.** The Current style starts at **thin, 1px**
  (`STYLE_PALETTE.widths` thin) on every mount instead of medium (2px), so new rectangles,
  ellipses, lines and arrows are 1px until a width is picked, and the panel's Width group presses
  thin on a fresh mount. The width choices themselves (thin 1, medium 2, thick 4) are unchanged.
  *(owner decision)*
- **R145.** **Stored drawings keep their widths.** No migration and no document change: a stored
  `strokeWidth` paints, hit-tests and lays out its Label as stored, and a re-save is
  byte-identical. A selected 2px shape still presses medium. *(owner decision)*
- **R146.** **What follows from the width is unchanged.** A thin line keeps the same hit margin
  (`LINE_HIT_TOLERANCE`, 6 screen px, R85), its arrowheads keep their 10px floor
  (`ARROWHEAD_LENGTH.min`, which already wins at 2px), and corner radii don't change with the width
  (R135). A box Label's inset is half the stroke width, as today, so a thin box's Label has half a
  pixel more room. *(gap default: no rule is retuned for the new default; these are what the
  existing rules already give)*

### Acceptance Criteria

- [ ] `DEFAULT_STYLE.strokeWidth` is 1, and so is the Current style on a fresh mount.
- [ ] With nothing selected, the Width group presses thin on a fresh mount.
- [ ] A new rectangle, ellipse, line and arrow are stored with `strokeWidth: 1`.
- [ ] Picking medium, then drawing, stores 2px; a remount starts at thin again.
- [ ] A stored drawing with 2px and 4px shapes paints them at 2 and 4px, presses medium and thick
      when each is selected, and re-saves byte-identical.
- [ ] A new 1px line is hit within 6 screen px, and a new 1px arrow's heads are 10px long.
- [ ] Tests in `model/style.test.ts`, `editor/editorState.test.ts` and `ui/StylePanel.test.tsx`
      cover the above, and tests that assumed a 2px default are moved to 1px; `npm test`,
      `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing with 2px shapes | Painted and read as stored; medium pressed when selected (R145). |
| Selection mixing 1px and 2px | No width pressed (`MIXED`), as today. |
| Text | Has no stroke width; unchanged. |
| Stale tab on the build before this change | Draws new shapes at 2px; stored widths read the same both ways. |

### Out of Scope

- Migrating stored widths, or new width choices.
- Remembering the last picked width across mounts.
- Retuning the line hit margin, arrowhead size or Label padding.

## Change: A quieter finish hint
Status: shipped
Date: 2026-12-11

The finish hint (R130) shows for as long as either editor is open: "⌘↵ to finish" on a Mac,
"Alt↵ to finish" elsewhere, `text-xs` (12px), muted, below the editor's box, and always the
textarea's `aria-describedby` (`ui/FinishHint.tsx`, rendered by `ui/TextEditor.tsx` and
`ui/LabelEditor.tsx`; the words come from `ui/finishKey.ts finishHint`). This change makes it
smaller, has it fade, and shows it only on an account's first edit or when the user seems stuck.
Client only: `ui/FinishHint.tsx`, `ui/finishKey.ts` (or a pure helper beside it), the two editors,
`DrawingEditor.tsx`, and `BoardPage.tsx` and `PlanDrawingPage.tsx`, which read the signed-in user
from `AuthContext` (`useAuth().user`). No server, API or document change. Decisions marked *owner
decision* are the owner's, asked for directly and approved. *Gap default* marks a detail picked
here, with its reason. **This amends R130**: its words, place, colour, platform test and
`pointer-events` stay, its size becomes 11px, and "while either editor is open" becomes the rules
below. The keys and how an edit finishes (R127–R129) are unchanged.

### Requirements

- **R147.** **Smaller.** The hint is **11px** (`text-[0.6875rem]`, the drawing surface's existing
  small size, as the toolbar's corner numbers use), still fixed whatever the zoom, muted and
  taking no pointer events, with the same words and place as R130. *(owner decision)*
- **R148.** **It fades.** Each time the hint shows, it is fully visible for **2.5 s**, then fades
  out over 0.5 s and is gone. With `prefers-reduced-motion: reduce` it is gone at 2.5 s without
  the fade. It is the textarea's `aria-describedby` only while it is shown (through the fade);
  once gone, the textarea has no description. *(owner decision: smaller, fades after about
  2.5 s, described only while visible; the 0.5 s fade and the reduced-motion rule are gap
  defaults: a short fade that reads as one, and no motion for those who ask for none)*
- **R149.** **On an account's first edit only.** When a text or Label editor opens, the hint shows
  only if this browser has no record that this account has seen it; showing it writes that
  record at once. The record is in `localStorage` only, under **`drawingFinishHintSeen:<user
  id>`** for the signed-in user (`AuthContext`'s `user.id`), or the one shared key
  **`drawingFinishHintSeen`** when no user is known. The pages that host the editor read the
  user and hand the editor its id; the editor itself knows nothing of auth (R6). If storage can't
  be read or written, the hint doesn't show on open (R150 still applies). *(owner decision:
  first edit only, browser storage only, a key per user id, one shared key otherwise, no server
  change; the key's name, writing it at first show, the host pages passing the id and the
  storage-failure rule are gap defaults: the smallest record, never shown twice on open for one
  account, R6 kept, and quiet when nothing can be remembered)*
- **R150.** **Again when the user seems stuck.** Within one edit, the hint shows again (at full
  visibility, fading again per R148, and described again) when either happens:
  - **three plain Enters in a row**: three presses of Enter with no ⌘, Ctrl, Alt or Shift, not
    part of an IME composition, with nothing typed between. Any other key pressed (a lone ⌘,
    Ctrl, Alt or Shift aside), a paste, a cut or a composition between them starts the count
    again. Each of those Enters still types its new line (R127).
  - **two ⌘, Ctrl or Alt combinations that do nothing in the editor**: a key pressed with ⌘, Ctrl
    or Alt held, the key not itself a modifier, not part of a composition, not a finishing Enter
    (R128), not an ordinary editing shortcut, and leaving the text unchanged. The ordinary
    editing shortcuts are select all (A), copy (C), cut (X), paste (V), undo (Z), redo (Shift+Z
    and Y), arrow keys, Home, End, Page Up and Page Down (navigation by word or line included),
    and Backspace and Delete (deleting by word or line). The two need not be in a row.

  A key held down counts once: repeats (`event.repeat`) count toward neither. When the hint shows
  again, both counts start from zero; if it is already showing, its 2.5 s starts again. Counting
  never prevents or stops a key, so the browser and the OS keep every combination. Counts belong
  to one edit: a new edit starts at zero. This works whether or not the account has seen the hint
  before. *(owner decision: the two triggers and the excluded shortcuts; counting repeats once,
  resetting on paste, cut or composition, the editing-delete keys and "leaving the text
  unchanged" are gap defaults: a held key is one press, those all type something, and Option or
  AltGr type characters on many layouts)*
- **R151.** **Both editors, the same rules.** The text editor and the Label editor (box and line
  Labels) show, fade, remember and reappear by R147–R150 alike, and share one record: a first
  Label edit uses up the first-edit showing for text too. *(owner decision: text and Label
  edits; one shared record is a gap default: it is one hint)*
- **R152.** **Unchanged.** The keys and the finish (R127–R129), the hint's words and platform
  test, its place (left-aligned under a text, centred under a Label) and its not scaling with
  the zoom are as R130 states. *(owner decision)*

### Acceptance Criteria

- [ ] The hint renders at 11px (`text-[0.6875rem]`), muted, `pointer-events: none`, with R130's
      words and place; at 200% zoom it keeps its size.
- [ ] With no record for the user, opening the text editor shows the hint, writes
      `drawingFinishHintSeen:<id>`, and the textarea's `aria-describedby` names it.
- [ ] After 2.5 s the hint fades and, at 3 s, is gone and the textarea has no
      `aria-describedby`; with reduced motion it is gone at 2.5 s with no fade.
- [ ] With the record present, opening either editor shows no hint and no `aria-describedby`.
- [ ] A first Label edit writes the record; a later text edit shows no hint on open.
- [ ] With no user known, the record is `drawingFinishHintSeen`; signing in as another account
      shows the hint once more for that account's first edit.
- [ ] With `localStorage` throwing on read or write, opening an editor shows no hint, and the
      stuck triggers below still show it.
- [ ] Three plain Enters in a row show the hint again and type three new lines; Enter, a letter,
      Enter, Enter doesn't; holding Enter down counts as one press.
- [ ] Two presses of ⌘S (or Ctrl+S, or ⌘K then Ctrl+J) in one edit show the hint again; ⌘A, ⌘C,
      ⌘X, ⌘V, ⌘Z, ⌘⇧Z, Ctrl+Y, Alt+Left, ⌘Right, Alt+Backspace and an Alt combination that types a
      character don't count.
- [ ] A trigger firing while the hint shows restarts its 2.5 s; after it shows again, a single
      further combination or two further Enters don't show it.
- [ ] No counted key is prevented or stopped; ⌘/Ctrl/Alt/Shift+Enter still finish, Escape and
      clicking outside behave as R129 states.
- [ ] Counts don't carry from one edit to the next.
- [ ] `BoardPage` and `PlanDrawingPage` hand the editor the signed-in user's id.
- [ ] Tests in `ui/finishKey.test.ts` (or the new helper's test), `ui/TextEditor.test.tsx`,
      `ui/LabelEditor.test.tsx`, `DrawingEditor.test.tsx`, `BoardPage.test.tsx` and
      `PlanDrawingPage.test.tsx`, with fake timers and a stubbed `localStorage`, cover the
      above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| First edit for this account in this browser | Hint shows, fades at 2.5 s, record written (R148, R149). |
| Same account in another browser or after clearing storage | Shown once more there (R149). |
| Edit finished before 2.5 s | Hint goes with the editor; the record stays written (R149). |
| Signed out, or the user not yet loaded | The shared key (R149). |
| Storage blocked or full | No hint on open; stuck triggers still work (R149, R150). |
| Label at its 200-character cap, plain Enter | No new line is added, but the press counts (R150). |
| AltGr or Option typing a character | Changes the text, so it doesn't count (R150). |
| Combination the browser keeps for itself (⌘T, ⌘W) | The page may never receive it; only keys the editor receives count (R150). |
| Trigger while the hint is still showing | Its 2.5 s starts again (R150). |
| Read-only viewer | No editor, no hint (as today). |

### Out of Scope

- Storing that the hint was seen on the server, or syncing it across browsers.
- A setting to turn the hint off or always show it.
- Changing the finishing keys, the hint's words, or a shortcuts help sheet.
- Hints for anything other than finishing an edit.

## Change: Paper colours
Status: shipped
Date: 2026-12-12

The paper today is `--drawing-paper` `#F5EEE1` (light) and `#26201B` (dark) in
`src/app/globals.css`, mirrored by `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` in
`canvas/fireLook.ts` (a test holds them equal) and read per theme by `readFireLook` through
`useFireLook`, which rereads at each theme switch. `canvas/paint.ts paintGround` fills the canvas
with the look's paper, then paints the ember glow over it (R113–R115); `paintGrid` paints the dot
grid through the view, and the handles are filled with the paper. The look is also the
`Backdrop` (`canvas/ink.ts`) that decides the painted ink and the halo (R8, R137–R140):
`DrawingEditor.tsx` hands `look` to the canvas, the text and Label editors and the style panel.
The zoom control sits at the top-right (`ui/ZoomControl.tsx`, R82). Thumbnails paint with
`FALLBACK_LOOK` (`thumbnail.ts`, R116). `ui/useFinishHint.ts` keeps a per-account record in
`localStorage` under a key per user id, the hosts handing the editor `userId` (R149). The owner
asked for papers nearer white and black, still themed, and for a choice of papers in each theme.
Client only: `src/app/globals.css`, `canvas/fireLook.ts`, a new paper list beside it,
`canvas/paint.ts`, `DrawingEditor.tsx`, a new picker in `ui/`, `BoardPage.tsx` and
`PlanDrawingPage.tsx` (the user id for the read-only paper, R163), and
`client/docs/design-guideline.md`. No document, API or server change, and no new dependency.
Decisions marked *charter default Pn* are the board-paper charter's, pre-approved by the owner;
*gap default* marks a detail picked here, with its reason.

**This amends R111 and R112** (the paper's hex and its contrast figures) and **R116's** values; the
glow (R113–R115), the grid, the accent, the halo, the ink palette and the painted ink are
unchanged.

### Requirements

- **R153.** **Lighter default papers.** `--drawing-paper` becomes **`#FBF8F3`** (light, nearer
  white, still warm) and **`#1B1714`** (dark, nearer black, still warm). The glow, grid, accent,
  halo, ink and painted-ink tokens are unchanged. `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` follow
  (the test that holds them equal to the tokens covers it). *(charter default P1)*
- **R154.** **Contrast on the default papers** (WCAG 2, checked 2026-12-12). On `#FBF8F3` the
  accent `#D4573B` is 3.79:1, the ink 14.8:1 and rust 4.38:1; coral, peach and amber stay under
  3:1 (2.78, 1.83, 2.10) with no halo, as on today's light paper. On `#1B1714` the accent
  `#F76F53` is 6.24:1 and the painted ink `#EADFCF` 13.5:1, with no halo; rust (3.84:1) and the
  other inks reach 3:1 and get none; any stored colour too dark for the paper still gets the halo
  (R140). *(charter default P1; the figures are checked here)*
- **R155.** **Six papers per theme.** Each theme offers six papers, in this order, the first the
  default:

  | Name | Light | Name | Dark |
  |---|---|---|---|
  | Warm | `#FBF8F3` | Warm | `#1B1714` |
  | White | `#FFFFFF` | Black | `#000000` |
  | Snow | `#F7F8FA` | Midnight | `#121A2B` |
  | Ivory | `#F7F3EA` | Plum | `#1D1626` |
  | Mist | `#EEEFF0` | Slate | `#22262C` |
  | Stone | `#E3E3E1` | Umber | `#2B211A` |

  Warm is the theme's `--drawing-paper` token, read as today, so a token change tunes it and a
  missing token falls back per theme. The other ten are fixed opaque hex values in one list in the
  client (`canvas/papers.ts`, beside `fireLook.ts`), each with its name and a stable lowercase id
  (`warm`, `white`, `snow`, `ivory`, `mist`, `stone`; `warm`, `black`, `midnight`, `plum`,
  `slate`, `umber`). *(charter default P2; Warm as the token, a list in code rather than ten new
  tokens, and the ids are gap defaults: the default paper stays themed by its token, the choices
  are a fixed menu rather than theme values, and an id survives a retuned hex)*
- **R156.** **Contrast on every paper** (checked 2026-12-12). The accent is at least 3:1 on every
  paper of its theme: light 4.02 (White), 3.78 (Snow), 3.63 (Ivory), 3.49 (Mist), 3.13 (Stone, the
  lowest); dark 7.35 (Black), 6.09 (Midnight), 6.15 (Plum), 5.32 (Slate, the lowest), 5.51
  (Umber). The halo rule (R8, R140: a painted colour under 3:1 on its paper gets the halo) is
  decided against the chosen paper. On every dark paper the painted ink (11.5:1 or more) and every
  palette ink (rust the lowest, 3.28:1 on Slate) reach 3:1, so none gets the halo, and a stored
  colour too dark for the chosen paper still does. The light papers have no halo, as today. A
  tuned hex that takes the accent under 3:1 is a tuning bug. *(charter default P2)*
- **R157.** **Only Warm glows.** On Warm the ember glow paints as R113–R115 state. Every other
  paper is flat: `paintGround` fills it with its colour and creates no glow gradient. The dot grid
  paints on every paper, in the theme's `--drawing-grid`, through the view as today (R87).
  *(charter default P3)*
- **R158.** **The chosen look.** The editor paints with the shown theme's look with its paper
  replaced by the chosen paper (and no glow where that paper is flat, R157); the grid, accent,
  halo and painted ink stay the theme's. That one look is what the canvas paints (paper, grid,
  shapes, the draw preview, the selection, the Marquee, the handles filled with the paper) and is
  the backdrop handed to the text and Label editors' overlays, the Labels (`labelInk`) and the
  style panel's swatches, so each decides its colour and halo against the chosen paper. A pick
  repaints at once, as a theme switch does. *(charter default P8; the handles' fill following the
  paper is a gap default: it is the paper, R7)*
- **R159.** **A per-account preference, one per theme.** The choice is kept in `localStorage`
  only, never in the drawing and never on the server: under **`drawingPaper:<theme>:<user id>`**
  for the signed-in user (`AuthContext`'s `user.id`, handed in by the hosts as `userId` is for the
  finish hint, R149), or the shared **`drawingPaper:<theme>`** when no user is known, where
  `<theme>` is `light` or `dark`. The value is the paper's id (R155). Picking a paper writes it at
  once; picking Warm writes `warm`. Choosing a paper is not a change to the drawing: no undo step,
  no autosave, and a re-save is byte-identical. *(charter default P4; the key names, storing the
  id, and writing `warm` rather than removing the key are gap defaults: the finish hint's
  pattern, an id that survives a retuned hex, and one code path for every pick)*
- **R160.** **Switching theme and bad records.** Switching the theme repaints in that theme's
  remembered paper. A record that is missing, not one of that theme's ids (a light id under the
  dark key included), or can't be read because storage throws, means Warm. If writing throws, the
  pick still applies in the open editor until it closes, and isn't remembered. A pick made in one
  tab reaches another tab the next time that tab opens an editor or reads the record; open tabs
  don't follow it live. *(charter default P5; the pick lasting in the open editor when unwritten
  and other tabs not following live are gap defaults: the pick still does what was asked, and no
  `storage` listener for a cosmetic setting)*
- **R161.** **The picker.** A **Paper** button (`aria-label` and `title` "Paper", the
  `TOOLBAR_BUTTON` look, a lucide palette icon, `aria-haspopup` and `aria-expanded`) sits in its
  own tile directly below the zoom control at the top-right, right-aligned with it, in the zoom
  control's tile style. Pressing it opens a small popover beside it listing the shown theme's six
  papers in R155's order, as a 3-column grid of round swatches, each a button painted its paper
  colour with a visible border (so White reads on the card), named by `aria-label` and `title`
  ("Warm", "White", …), the current one `aria-pressed="true"` and marked with an accent ring.
  Picking a swatch applies and remembers it (R158, R159) and closes the popover. Escape, a second
  press of the Paper button, or a press outside closes it without a change. As with the zoom
  control (R86), a press on the button or a swatch keeps focus where it was, so it never finishes
  an open text or Label edit; Tab still reaches every button. Switching the theme while the
  popover is open shows that theme's six papers. The read-only view has no picker.
  *(charter default P6; below the zoom control, the grid, the border, the ring, the icon and the
  closing rules are gap defaults: the zoom control is already a column on a narrow screen, so
  beside it means below it, and the rest is the smallest popover that reads on both themes and
  keeps R86)*
- **R162.** **Where it applies.** The chosen paper is the editor's, wherever it opens: the board
  (`/board`) and a plan drawing's page. Thumbnails keep painting with `FALLBACK_LOOK`, now Warm
  `#FBF8F3` and its glow, whatever theme or paper is shown (R116's rule); a stored thumbnail keeps
  its old paper until its drawing is next saved. The clip note and the plan mini-map paint no
  drawing paper and are unchanged. *(charter default P7)*
- **R163.** **The read-only paper follows it too.** The read-only view the host pages show under
  the loading or failed line, and for a deleted plan drawing, paints the same chosen paper, so the
  paper doesn't change as the editor opens over it; both hosts hand `DrawingEditor` the user id in
  that mode as well. *(gap default: P7 names the editor; the paper under its loading line is the
  same surface, and a paper that changes as the board loads reads as a flicker)*
- **R164.** **The guideline.** In `client/docs/design-guideline.md` ("Drawing paper and ink"), the
  paper row shows `#FBF8F3` / `#1B1714`, the accent figures read 3.8:1 (light) and 6.2:1 (dark),
  the light-paper bullet reads coral, peach and amber about 2.8:1, 1.8:1 and 2.1:1 and the ink and
  rust about 14.8:1 and 4.4:1, and a new "Paper choices" table lists R155's twelve papers with
  their names, values and accent contrast, with a bullet saying that only Warm glows, that the
  choice is a per-account browser preference per theme, never stored in a drawing, and that
  thumbnails always paint on the light Warm paper. *(charter default P1 for the values; the
  table and bullet's words are a gap default)*

### Acceptance Criteria

- [ ] `globals.css` has `--drawing-paper: #FBF8F3` in light and `#1B1714` in dark; the glow,
      grid, accent, halo, ink and painted-ink tokens are unchanged.
- [ ] `FALLBACK_LOOK` and `DARK_FALLBACK_LOOK` carry the new papers and equal the tokens; the
      existing test that holds them equal passes.
- [ ] The paper list holds R155's six papers per theme, in order, with their names and ids; Warm's
      value is the theme's look's paper, and every other value is an opaque `#rrggbb`.
- [ ] A test holds every light paper at 3:1 or more against the light accent and every dark paper
      against the dark accent, and every palette ink's painted colour at 3:1 or more on every dark
      paper.
- [ ] With no record, the light editor paints `#FBF8F3` under the glow and the dark editor
      `#1B1714` under the glow.
- [ ] Picking Snow in light paints `#F7F8FA` flat (no gradient created) with the dot grid, writes
      `snow` under `drawingPaper:light:<id>`, and marks Snow `aria-pressed`.
- [ ] Picking Midnight in dark, then switching to light, paints the light record's paper (Warm with
      none); switching back paints Midnight, with no reload.
- [ ] With no user known, the records are `drawingPaper:light` and `drawingPaper:dark`; another
      account starts on Warm.
- [ ] A record `slate` under the light key, or `nonsense`, paints Warm; `localStorage` throwing on
      read paints Warm; throwing on write still applies the pick in the open editor, and a remount
      opens on Warm.
- [ ] On Black, a stored `#000000` stroke paints on the halo; the ink paints `#EADFCF` with no halo;
      rust on Slate paints with no halo. The text and Label editors' overlays and a Label on no
      fill decide the same against the chosen paper.
- [ ] The handles fill with the chosen paper; the selection and Marquee keep the theme's accent.
- [ ] The Paper button sits below the zoom control at the top-right, named "Paper", and opens a
      popover of the shown theme's six named swatches; Escape, a second press and a press outside
      close it with no change; picking closes it.
- [ ] With a text or Label edit open, pressing Paper and picking a swatch leaves the edit open and
      focused.
- [ ] Picking a paper adds no undo step, sends no autosave, and a re-save is byte-identical.
- [ ] The read-only view under the board's and the plan drawing's loading line, and a deleted plan
      drawing, paint the chosen paper and show no picker.
- [ ] A new thumbnail made on Midnight in dark, or on Stone in light, paints `#FBF8F3` under the
      glow.
- [ ] `client/docs/design-guideline.md` shows the new paper values and contrast figures, the
      "Paper choices" table and its bullet.
- [ ] Tests in `canvas/fireLook.test.ts`, the paper list's test, `canvas/paint.test.ts`,
      `canvas/ink.test.ts`, the picker's test, `DrawingEditor.test.tsx`, `BoardPage.test.tsx`,
      `PlanDrawingPage.test.tsx` and `thumbnail.test.ts`, with a stubbed `localStorage`, cover the
      above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| No record for this account and theme | Warm (R160). |
| Record from another theme's list, or unknown | Warm (R160). |
| Storage blocked on read | Warm; the picker still works for the open editor (R160). |
| Storage blocked or full on write | The pick applies until the editor closes; not remembered (R160). |
| Signed out, or the user not yet loaded | The shared `drawingPaper:<theme>` key (R159). |
| Theme switched with the editor open | Repaints in that theme's remembered paper (R160). |
| Theme switched with the popover open | The popover shows that theme's six papers (R161). |
| Text or Label edit open while picking | The edit stays open and focused (R161). |
| Same account, another tab | Follows the pick on its next editor open, not live (R160). |
| `--drawing-paper` missing or unreadable | Warm is the theme's fallback look's paper (R155). |
| Off-palette dark stroke on a dark paper | Halo where under 3:1 on the chosen paper (R156). |
| Thumbnail made on any chosen paper | Light Warm paper and glow (R162). |
| Thumbnails stored before this change | Keep their old paper until the drawing is next saved (R162). |
| Read-only view (loading, failed, deleted) | Chosen paper, no picker (R163). |
| Stale tab on the build before this change | Paints the old default papers; nothing stored in a drawing differs. |

### Out of Scope

- Storing the paper in the drawing, on the server, or syncing it across browsers.
- A custom colour, more than six papers per theme, or a glow on papers other than Warm.
- New ink, grid, accent or halo colours, or a per-paper painted ink.
- Dark or chosen-paper thumbnails, or regenerating stored thumbnails.
- The clip note, the plan mini-map, and any page or card surface outside the drawing canvas.

## Change: Right-drag to pan
Status: shipped
Date: 2026-12-12

Today a pan by dragging is a middle-button drag or a primary drag with Space held
(`canvas/useViewPan.ts`: `MIDDLE = 1`, `MIDDLE_HELD = 4`, `byKey` for Space through
`input/useSpaceKey.ts`). `CanvasSurface.tsx` offers every press to the pan first, unless a draw or a
Select gesture already owns a pointer, and only then looks at the tool, so a pan works under every
tool. Any other non-primary press does nothing (`event.button !== 0` returns), and the canvas has
no `contextmenu` handler, so a right press opens the browser's menu over the drawing. A middle
press's `mousedown` default is prevented, so focus stays where it was and an open edit stays open
(R86). The owner asked for a right-button drag that pans "like other drawing boards". Client only:
`canvas/useViewPan.ts`, `canvas/CanvasSurface.tsx` and their tests. No document, API or server
change. Decisions marked *charter default B1* are the board-paper charter's, pre-approved by the
owner; *gap default* marks a detail picked here, with its reason.

**This amends R80** (which buttons drag a pan), **R86's** middle-press rule and its edge row
(now any pan button), and **R88** (the read-only viewer handles no right button either). Space+drag
(R80, R81) is unchanged. It adds to R2's list.

### Requirements

- **R165.** **Right-drag pans.** Dragging with the right (secondary) button on the canvas pans the
  view with the pointer, exactly as a middle-button drag does (R80): under every tool, with the
  `grabbing` cursor while dragging, and it ends when the right button is released, the pointer is
  cancelled or capture is lost. A right press with no drag pans by nothing and does nothing else.
  A right-drag never draws, selects, moves, places text, opens an editor or changes the tool, and
  it starts only when no draw or Select gesture owns a pointer (R81's one gesture at a time).
  Space+drag and middle-drag are unchanged. *(charter default B1; the ending rules and "no drag
  does nothing" are gap defaults: the middle-drag's, so the two buttons are one rule)*
- **R166.** **No context menu over the editor's canvas.** The editor's canvas prevents its
  `contextmenu` default, so a right press, the release of a right-drag (some platforms open the
  menu on release) and the keyboard's menu key with the canvas focused open no browser menu. A
  right press's `mousedown` default is prevented as a middle press's is (R86): focus stays where
  it was, so a right-drag with a text or Label edit open pans and leaves the edit open and focused.
  The toolbar, style panel, zoom control, Paper picker and the text and Label editors keep their
  menus. The read-only viewer (R88) has no pan, so it handles no right button and keeps the
  browser's menu. *(charter default B1; the menu key, the release, focus and the read-only viewer
  are gap defaults: the canvas is one surface, R86's middle-press rule, and a viewer with nothing
  to pan has no reason to take the menu)*
- **R167.** **One button at a time.** Once a gesture has a button (a pan by right, middle or
  Space+primary; a draw, move, resize, bend or Marquee by the primary), pressing another button
  of the same pointer is ignored: it starts no pan, draw or Select press, opens no menu, and the
  gesture goes on following the pointer. The gesture ends when its own button is released,
  whichever other button is still held, and that release is the gesture's release (a draw
  commits there, a move drops there). Releasing the other button changes nothing. *(charter
  default B1; ending on its own button is a gap default: browsers report a chorded release as a
  pointer move, and without it a draw would end only when the right button let go)*
- **R168.** **A pan is never a change**, by any button: no undo step, no `onChange`, no autosave
  (R90). *(charter default B1, R90)*

### Acceptance Criteria

- [ ] A right-button drag on the canvas pans the view with the pointer under Select, Rectangle,
      Line, Arrow and Text, with the `grabbing` cursor while dragging; no shape is created, moved
      or selected, and the tool is unchanged.
- [ ] A right press without movement leaves the shapes, Selection, view and tool unchanged.
- [ ] No browser context menu opens from a right press or a right-drag's release on the editor's
      canvas, nor from the menu key with the canvas focused (its `contextmenu` default is
      prevented); the read-only viewer's canvas leaves it alone.
- [ ] With a text or Label edit open, a right-drag pans and the edit stays open and focused.
- [ ] Pressing the left button mid right-drag doesn't draw or select; the pan follows the pointer
      until the right button is released.
- [ ] Pressing the right button mid-draw neither pans nor opens a menu; the draw follows the
      pointer, and releasing the left button (right still held) commits the shape there.
- [ ] Pressing the right button mid-move, mid-resize and mid-Marquee does the same; releasing the
      left button ends each there.
- [ ] Space+drag and middle-drag pan as before.
- [ ] A right-drag pan adds no undo step, never calls `onChange` and never autosaves.
- [ ] Tests in `canvas/useViewPan.test.ts` (or `canvas/CanvasSurface.test.tsx`) and
      `DrawingEditor.test.tsx` cover the above; `npm test`, `npm run lint` and `npm run build`
      pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Right-drag under a drawing tool | Pans; draws nothing; the tool stays (R165). |
| Right click, no drag | Nothing happens; no menu (R165, R166). |
| Right-drag released off the canvas | Pointer captured: the pan ends; no menu (R165, R166). |
| Left pressed during a right-drag | Ignored; the pan goes on (R167). |
| Right pressed during a draw, move, resize or Marquee | Ignored; no menu; the gesture ends on the left release (R167). |
| Right pressed while Space is held | Pans, as a right-drag (R165). |
| Text or Label edit open | Right-drag pans; the edit stays open and focused (R166). |
| Menu key with the canvas focused | No menu (R166). |
| Ctrl+click on a Mac | A primary press, as today; the menu it would raise is prevented (R166). |
| Pen barrel button (reported as the right button) | Pans, as a right-drag. |
| Read-only viewer | No pan; the browser's menu still opens (R166). |

### Out of Scope

- A custom context menu, or any right-click action on shapes (select, delete, arrange).
- Ctrl+click on a Mac as a pan, or any change to Space+drag and middle-drag.
- Touch pans, pan inertia, a hand tool.

## Change: Arrows stick to boxes
Status: shipped
Date: 2026-12-12

Today a line's ends are two free points (`model/shape.ts LineShape`: `x1`, `y1`, `x2`, `y2`, an
optional `bend`). Drawing one runs through the editor's `Draft` (`editor/editorState.ts`:
`drawStart`, `drawMove`, `drawEnd`, `finishDraft`, `draftPreview`), with Shift's 45° snap
(`model/geometry.ts snapLineEnd`). A lone selected line shows end handles at its stored ends and a
bend handle at its curve's middle (`model/resize.ts shapeHandles`, `handleAt`), and `reshape`
moves an end by the pointer's displacement (`dragEnd`). A move translates the selected shapes only
(`model/move.ts moveShapes`); a box resize changes only that box (`resizeBox`); a delete removes
only the named shapes (`model/deleteShape.ts`); copy, paste and duplicate copy the selected shapes
and give them new ids (`model/paste.ts copiedShapes`, `placeCopies`, `input/useClipboardKeys.ts`).
The painter strokes the stored curve with heads at the stored ends (`canvas/paint.ts paintLine`,
`model/arrowhead.ts lineArrowheads`, `curveShaft`, `lineShaft`), and the hit test, the selection
highlight and the Marquee read the stored curve (`model/hitTest.ts`, `model/selection.ts
selectionBox`, `model/marquee.ts`, through `model/bounds.ts shapeBounds`). Undo is whole-Drawing
snapshots (`editor/history.ts`). The document is v3 with optional fields on a line (`bend`, R97)
and a rectangle (`corners`, R134), and the servers store it without reading it (ADR-0022). The
owner asked that an arrow's end snap to a box's centre when close and stick there, and come loose
when moved away. Client only: `model/` (a new bind module beside `curve.ts`, `shape.ts`, `move.ts`,
`resize.ts`, `deleteShape.ts`, `paste.ts`, `hitTest.ts`, `selection.ts`, `marquee.ts`),
`editor/editorState.ts`, `canvas/paint.ts`, `document/drawingDocument.ts`, `DrawingEditor.tsx` and
their tests. The document stays version 3 with two optional fields. Decisions marked *charter
default Bn* are the board-paper charter's, pre-approved by the owner; *gap default* marks a detail
picked here, with its reason.

**This amends** R101's list (dragging a bound end starts from where it is painted, R172), **R102**
(for a line with a bound end, heads, hit test, selection highlight and Marquee read the painted
piece, R173–R174), the line-end drag of R77 and R101 (it can now bind, R172) and the Out of Scope
of §Change: Bent arrows, which named "arrows bound to shapes": that is now in. It adds to R2's list.
R4's whole-document rule holds for a bind's type; a bind naming no box is dropped rather than
refused (R179, charter default B5).

### Requirements

- **R169.** **Targets and reach.** A rectangle or an ellipse is a **target**; its centre is its
  box's centre. Text and lines are never targets. A line end **snaps** to a target when it is
  within **24 px on screen** of the target's centre (24 / zoom in drawing space, a tunable, a
  screen size as R85's). With several targets in reach the nearest centre wins, and on a tie the
  topmost (later in the list). The box the line's other end is bound to is never a target for
  this end, so both ends can't bind to one box; the next-nearest target in reach, if any, is used.
  *(charter default B2; the nearest and topmost rules and passing to the next target are gap
  defaults: one deterministic pick, and an end near two boxes still finds the other)*
- **R170.** **A bound end.** An end that snapped is **bound** to its target: its stored point is
  exactly the target's centre and the line records the target's id (R179). The binding is what
  later edits follow (R176–R178). An end that never snapped is free, as every end is today.
  *(charter default B2, B5)*
- **R171.** **Snapping while drawing.** The Line and Arrow tools snap both ends: a press within
  reach binds the start, and the end binds live while the pointer is within reach and on release.
  Shift's 45° snap (R2) is applied first and the target is found from the Shift-snapped end; a
  bound end then sits exactly on the centre, off the 45° ray if need be. The draw preview paints
  as the line will (R173). The minimum length is measured between the final stored ends, so a
  draw whose ends both land on one point makes no line, as today. *(charter default B2; Shift
  first and the minimum on the final ends are gap defaults: the target is found where the user
  aimed, and a line is kept or dropped by what is stored)*
- **R172.** **Snapping while dragging an end.** Dragging a lone selected line's end handle starts
  from where that end is painted (R174), so the grab never jumps, and the end follows the
  pointer's displacement as today (R101, Shift included). While the dragged end is within reach of
  a target it shows at that target's centre, bound; dropped there it binds, to the same box or a
  new one. Dropped beyond reach of every target it is free, where it was dropped. The release
  commits one undo step and one change; a press with no drag changes nothing; a cancel or lost
  capture reverts, binds included. The bend handle's drag never binds or unbinds.
  *(charter default B2, B4; starting from the painted end is a gap default: the handle sits there,
  R174)*
- **R173.** **Aimed at the centre, painted to the outline.** A bound end is aimed at its box's
  centre but painted stopping at the box's outline. The painted line is the stored curve (R96)
  trimmed, at each bound end, where the curve, followed from that end, first leaves the box's
  outline grown by half the box's stroke width, so an arrowhead's tip touches the outside of the
  box's stroke. The outline is the box's rectangle for a rectangle at any corners (as R136 keeps
  hit-testing rectangular) and its ellipse for an ellipse. Heads sit at the painted ends along the
  curve's tangent there, and the shaft stops at each head's base, as R102 states for the stored
  ends. A free end is not trimmed. A bound end whose stored point isn't inside its box (nothing to
  trim) paints from the stored point; if the two trims meet or cross (overlapping boxes), the line
  paints untrimmed between its stored ends. The canvas, the draw preview, the drag previews, the
  read-only viewer and thumbnails (R49) all paint it this way. *(charter default B2; the grown
  outline, the rectangle at rounded corners and the untrimmed fallback are gap defaults: the tip
  must not sink into the stroke, R136 already treats corners as square, and a line is never lost
  from sight)*
- **R174.** **Handles, hit test and selection follow the painted line.** For a line with a bound
  end, the hit test (R102's tolerance) measures distance to the painted piece, so a press inside
  the box hits the box, not the line under it. Its end handles sit on its painted ends. Its
  selection highlight and its Marquee containment use the painted piece's box. The bend handle
  and the Label stay at the stored curve's middle (R96, R99, R102). The fit (R83) and the
  thumbnail's frame (R49) are unchanged: the trimmed-off parts lie inside the bound boxes, which
  they frame anyway. *(charter default B2 for the hit test; handles, highlight and Marquee are gap
  defaults: what is selected is what is seen; the bend handle and Label at the stored middle are
  gap defaults: `bend` is measured on the stored ends, R96)*
- **R175.** **The snap outline.** While a drawn or dragged end is snapping, its target shows an
  accent outline (the look's accent, R158): solid, 2 px on screen, 4 px on screen outside the
  box's outline (a rectangle's rectangle, an ellipse's ellipse). It shows only for the end under
  the pointer, follows the pointer from target to target, and goes when the end leaves reach, on
  release and on cancel. It is never in thumbnails and never stored. *(charter default B2; one
  end only, the width and the gap are gap defaults: the end being placed is the one in question,
  and solid sets it apart from the dashed selection highlight)*
- **R176.** **A bound end follows its box.** Moving or resizing a box re-aims every end bound to
  it at the box's new centre, live during the drag and committed in the same change as the box:
  one undo step, one autosave. This applies to every line bound to the box, selected or not, and
  each line's `bend` is kept (R101). A line whose two boxes come to share a centre is zero-length
  and paints nothing until they part, keeping its binds and bend (R101). *(charter default B3; the
  zero-length rule is R101's)*
- **R177.** **Coming loose by a move.** Moving a line keeps an end bound only if its box moves in
  the same move; any other bound end comes loose. So moving the line alone frees both ends;
  moving it with both its boxes keeps both binds; moving it with one of its boxes keeps that end
  and frees the other. An end that comes loose keeps the place it was painted (R173), moved with
  the line, and the `bend` is kept as stored, so a bent line's curve may shift slightly. A move
  never binds. A press on a line with no movement changes nothing, binds included.
  *(charter default B4; the one-box case, keeping the painted place and the kept bend are gap
  defaults: one rule for every end, the line looks the same the moment it lets go, and R101 keeps
  the bend)*
- **R178.** **Deleting a box** (Delete, Cut) frees every end bound to it at the place it was
  painted (R173), in the same change as the delete: one undo step, one autosave; the `bend` is
  kept. Deleting a line does nothing to its boxes. Undo restores the box and the binds together.
  *(charter default B4; the kept bend is a gap default, as R177)*
- **R179.** **Stored.** A line may carry optional **`startBind`** and **`endBind`**: the bound
  box's id. Each is written only when set, after `bend` and before `stroke`, so a drawing with no
  bound end serializes exactly as before and R13's same-text save holds. On read, a bind that is
  present must be a non-empty string, or the whole document is unreadable (R4). A bind that names
  no shape, a text, a line (the line itself included) is dropped, as is `endBind` when it names
  the same box as `startBind`; the end stays at its stored point, free. A bind on a box or a text
  is ignored and not written, as a `bend` on a box is (R134). A bound end's stored point is read as
  stored, not re-aimed; the next move or resize of its box re-aims it (R176). The version stays 3.
  *(charter default B5; the string rule, the same-box drop, the place in the field order and no
  re-aim on read are gap defaults following `bend` (R97) and `corners` (R134), and a read never
  rewrites geometry)*
- **R180.** **Copy, paste and duplicate** keep a bind only to a box copied with the line,
  remapped to that box's copy, so a pasted or duplicated box and arrow stay stuck together. An end
  bound to a box left out of the copy is freed in the copy at the place the original's end is
  painted (R173), so the copy looks like the original; the original is untouched. Cut is a copy
  then a delete (R178). *(charter default B5; freeing at the painted place is a gap default: as a
  delete and a move do, R177–R178)*
- **R181.** **Undo, redo and the rest.** Binds are part of the Drawing, so undo and redo restore
  them with the shapes, in the same steps as the edits that changed them (R172, R176–R178).
  Style, arrowhead, corner and Label picks, the bend drag, select-all and the view keep every
  bind. *(charter default B5)*

### Acceptance Criteria

- [ ] With the Arrow tool, a press 20 screen px from a rectangle's centre and a release 10 screen
      px from an ellipse's centre make an arrow whose stored ends are exactly the two centres,
      with `startBind` and `endBind` naming them; at 200% the reach is 12 drawing px.
- [ ] A press or release 30 screen px from every centre leaves that end free where it was.
- [ ] A release within reach of two centres binds to the nearer; equidistant, to the topmost.
- [ ] An end released within reach of the box the start is bound to isn't bound to it (it binds
      to another box in reach, or stays free).
- [ ] Text and lines never take a bind.
- [ ] While drawing or dragging an end within reach, the target shows a solid accent outline
      2 px wide, 4 px outside its outline on screen; it goes on leaving reach, release and cancel.
- [ ] The bound arrow paints its tip on the box's outline (grown by half the box's stroke width)
      for a rectangle, a Rounder rectangle and an ellipse, straight and bent, with the head along
      the curve; nothing of it paints inside the box.
- [ ] A press inside a bound box, on the stored curve's hidden part, hits the box, not the line.
- [ ] A lone selected bound line shows its end handles on its painted ends; its selection
      highlight wraps the painted piece; a Marquee around the painted piece selects it.
- [ ] Dragging a bound end handle starts without a jump; dropped 30 screen px from every centre it
      is free there with no bind stored; dropped near another box's centre it binds there; one
      undo step restores the bind.
- [ ] Moving a bound box moves the bound ends with it live, and committing makes one undo step
      that restores box and line; resizing a box re-aims at its new centre; a bent line keeps its
      `bend` value.
- [ ] Moving the line alone frees both ends at their painted places; moving the line with both its
      boxes keeps both binds; with one, keeps that one and frees the other.
- [ ] A click on a bound line (no movement) changes nothing and adds no step.
- [ ] Deleting a bound box frees the line's end at its painted place in one undo step; Undo
      restores the box and the bind.
- [ ] Copying a box and its bound arrow and pasting (or duplicating) gives a copy arrow bound to
      the copy box; copying the arrow alone gives a free copy whose end sits where the original's
      painted end was.
- [ ] A drawing without binds serializes to the same string as before this change; a bound line
      stores `startBind`/`endBind` after `bend` and before `stroke`.
- [ ] A document with `"startBind": 5` or `"startBind": ""` is unreadable (R4); a `startBind`
      naming a missing id, a text, a line or itself is dropped, and the end opens free at its
      stored point; an `endBind` naming the `startBind`'s box is dropped; a bind on a box is
      ignored and not written.
- [ ] A thumbnail of a drawing with a bound arrow paints it trimmed at the box.
- [ ] Tests in `model/` (the bind module: reach, targets, trimming; `move`, `resize`, `paste`,
      `deleteShape`, `hitTest`, `selection`, `marquee`), `editor/editorState.test.ts`,
      `document/drawingDocument.test.ts`, `canvas/paint.test.ts` and `thumbnail.test.ts` cover
      the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing (no binds anywhere) | Every end free; re-saves byte-identical (R179). |
| End within reach of two boxes | Nearer centre; on a tie, the topmost (R169). |
| End within reach only of the box the other end holds | Stays free (R169). |
| Box under the pointer but its centre beyond reach | No snap; the end sits inside the box, free and untrimmed (R169). |
| Shift held while snapping | Shift's 45° first, then the snap; a bound end may leave the ray (R171). |
| Draw that starts and ends bound to points less than 4 px apart | No line (R171). |
| Two bound boxes overlapping so the trims cross | The line paints untrimmed between its stored ends (R173). |
| Two bound boxes sharing a centre | Zero-length: paints nothing, binds and bend kept (R176). |
| Bound end's stored point outside its box (e.g. written by hand) | Painted from the stored point; re-aimed on the box's next move or resize (R173, R179). |
| Bind names a missing shape, a text, a line, or the same box as the other end | Dropped on read; the end is free (R179). |
| Bind of the wrong type (number, empty string) | Document unreadable (R4, R179). |
| Bound box deleted | Ends freed at their painted places, one step; Undo restores both (R178). |
| Line moved alone | Both ends freed at their painted places (R177). |
| Line moved with one of its boxes | That end stays bound, the other comes loose (R177). |
| Box moved while a line bound to it isn't selected | The line's end follows (R176). |
| Copy of a line without its box | The copy's end is free at the painted place (R180). |
| Bound end drag lost or cancelled | Reverts, bind included (R172). |
| Zoomed to 10% or 400% | Reach 24 px and the snap outline's sizes on screen (R169, R175). |
| Stale tab on the build before this change saves | Drops `startBind`/`endBind`; those lines run to the box centres, free. Accepted: v3 stays (Bounds). |
| Thumbnails stored before this change | Unchanged until the drawing is next saved. |

### Out of Scope

- Binding to text or lines, to points other than a box's centre (edge anchors, ports), or binding
  by a move. *(charter default B2, B4)*
- A key that suspends snapping, a hover hint before a draw starts, elbow or routed arrows,
  arrows that avoid other shapes.
- Trimming to a rounded rectangle's curve or leaving a gap between the tip and the box.
- Re-aiming stored points on read, or any server-side reading of binds (ADR-0022).

## Change: Snap anywhere near the box
Status: shipped
Date: 2026-12-12

Shipped, §Change: Arrows stick to boxes snaps a line end only when it comes within 24 screen px of
a box's **centre** (R169). On any box bigger than about 50 px that is a small spot in the middle, so
an end dragged onto or next to a box doesn't snap, and the owner reported the feature as not
working: "the arrows still don't snap to the center of the shapes when dragged close". "Close"
means close to the box, not to its centre. This section amends R169's reach; everything else in
that section (the end is stored on and aimed at the centre, painted to the outline, follows the
box, comes loose) is unchanged. Client only. *Owner report* marks the owner's words; *gap default*
a detail picked here.

### Requirements

- **R182.** **Reach is the box, not its centre.** A target (a rectangle or an ellipse) is in reach
  of a point that is over it or within 24 screen px outside its outline: the rectangle grown by 24
  screen px on every side, or the ellipse with 24 screen px added to both radii, in drawing px at
  the view's zoom (24 / zoom). Of the targets in reach, the one whose centre is nearest wins, and on
  a tie the topmost; the other end's box is never a target (R169). The snapped end still goes to
  the target's centre. Replaces R169's "within 24 screen px of its centre". *(owner report: snap
  when dragged close; 24 px margin and nearest-centre among overlaps are gap defaults kept from
  R169)*
- **R183.** **A bound end's handle no longer frees on a slip.** Because a bound end is painted on
  its box's outline, it is always in its own box's reach, so a small slip while pressing its handle
  keeps it bound (R172's free-on-any-movement no longer bites). It comes loose when dropped more
  than 24 screen px outside the outline. *(follows from R182)*

### Acceptance Criteria

- [ ] An end drawn or dragged anywhere over a rectangle or ellipse snaps to its centre and binds,
      outlining the box while it snaps.
- [ ] An end 24 screen px outside a rectangle's edge snaps; 25 or more doesn't. At 200% that is 12
      and 12.5 drawing px.
- [ ] A point just outside an ellipse's grown outline but inside its grown bounding box doesn't
      snap.
- [ ] Of two overlapping boxes both in reach, the one with the nearer centre wins.
- [ ] A 1 px slip on a bound end's handle keeps it bound; dropping it 30 screen px outside the
      outline frees it.
- [ ] Tests in `model/bind.test.ts`, `model/resize.test.ts`, `editor/editorState.test.ts` and
      `DrawingEditor.test.tsx` pin the new reach; nothing else changes.

### Edge States

| Situation | Behaviour |
|---|---|
| Box under the pointer, centre far away | Snaps to the centre (R182; was no snap under R169). |
| Drawing starts inside a box | The start binds to that box (R171 with R182's reach). |
| Small box nested in a big one | Whichever centre is nearer wins (R182). |
| Pointer in the corner gap of an ellipse's bounding box | No snap: reach follows the ellipse (R182). |

### Out of Scope

- Edge anchors or binding to a point other than the centre; a key that suspends snapping.

## Change: Pen
Status: shipped
Date: 2026-12-12

Today the editor has six Tools (`editor/editorState.ts Tool`: Select, the box tools Rectangle and
Ellipse, the line tools Line and Arrow, and Text), laid out and numbered from one list
(`input/toolKeys.ts TOOL_ORDER`, R117) by `ui/Toolbar.tsx`. A draw tool's press, moves and release
run through a `Draft` (`drawStart`, `drawMove`, `drawEnd`, `finishDraft`, `draftPreview`), and a
finished draw switches the Tool to Select with the new shape selected; choosing a tool other than
Select empties the Selection. New shapes take the Current style (`model/style.ts
DEFAULT_CURRENT_STYLE`, thin 1px since R144; widths thin 1, medium 2, thick 4 in
`STYLE_PALETTE.widths`), and the Style panel shows every group with nothing selected, or the groups
the selected shapes have (`model/restyle.ts STYLE_KEYS`, `selectionStyle`; `ui/StylePanel.tsx`).
Shapes are rectangles, ellipses, lines and text (`model/shape.ts`); each module that knows shapes
(`hitTest`, `bounds`, `selection`, `marquee`, `move`, `resize`, `paste`, `deleteShape`, `restyle`,
`bind`, `label`, `paintedBounds`, `canvas/paint.ts`) narrows on `type`. The document is v3, each
shape with exactly its type's fields, and a shape of an unknown type makes the whole document
unreadable (`document/drawingDocument.ts`, R4); the servers store it without reading it (R9,
ADR-0022) and cap a save body at 2 MiB and a copy body at 1 MiB (R10). The owner asked for "a
drawing pen", with a key, the lines' colours (reusing the Style panel's stroke options) and three
thicknesses, thin by default. Client only: `editor/editorState.ts`, `input/toolKeys.ts`,
`ui/Toolbar.tsx`, `ui/StylePanel.tsx` (through `DrawingEditor.tsx`), `canvas/CanvasSurface.tsx`,
`canvas/paint.ts`, `model/` (`shape.ts`, a new pen module for sampling, simplifying and scaling,
`hitTest.ts`, `bounds.ts`, `move.ts`, `resize.ts`, `restyle.ts`, `paintedBounds.ts`, and any
other module that narrows on `type`), `document/drawingDocument.ts`, and their tests. No backend change; the document
stays version 3 with one new shape type. Decisions marked *charter default Pn* are the pen
charter's, pre-approved by the owner; *gap default* marks a detail picked here, with its reason.

A **Pen stroke** is the new shape: one freehand path. In this section "stroke colour" and "stroke
width" are the Style properties every shape already has (R4); "Pen stroke" is the shape.

**This amends** R2's "Nothing is added" (a Pen tool is added), R117–R119 (keys 1–7, seven tool
buttons), the finished-draw rule that switches to Select (Pen stays Pen, R185), and R4's list of
shape types (adds `pen`, R190). R137, R8, R49 and R83 apply to Pen strokes unchanged.

### Requirements

- **R184.** **The Pen tool.** A seventh Tool, **Pen**, last in `TOOL_ORDER` and so last in the
  toolbar, its button the lucide pencil icon, named "Pen". Its key is **7** (R117: the key is its
  place in the order), tooltip "Pen (7)", `aria-keyshortcuts="7"`; R118's focus, modifier and
  mid-gesture rules hold for 7 as for 1–6. Its cursor is the crosshair the draw tools show. The
  toolbar stays one row at 375 px (R119): seven tools make it about 361 px against 359 px
  available, so the spacing between buttons tightens rather than the buttons shrinking or the row
  wrapping. *(charter default P1; the crosshair and tightening the spacing are gap defaults: Pen
  is a draw tool, and a 36 px button is the touch target)*
- **R185.** **Pen stays Pen.** A finished Pen stroke doesn't switch the Tool to Select: the Tool
  stays Pen and the Selection stays empty (a Selection exists only under Select), so the next press
  starts the next stroke. Key 1 or the Select button returns to Select, as from any tool. Escape
  behaves as under every draw tool: with nothing selected it does nothing, and it never cuts a
  stroke short. Undo and redo behave as for every shape: undoing a stroke under Pen leaves the Tool
  Pen; a redo that brings a stroke back selects it and switches to Select, as a redo does today.
  *(charter default P1: handwriting takes many strokes; the undo/redo rule is a gap default: it
  is the existing rule, unchanged)*
- **R186.** **Style: Stroke and Width only.** A Pen stroke has two Style properties: **stroke
  colour** (the Stroke group's palette, as lines) and **stroke width** (the existing Width group,
  thin 1 · medium 2 · thick 4). It has no fill, font size, font, Label, arrowheads or corners.
  While the Tool is Pen, the Style panel shows the Current style's Stroke and Width groups only.
  With only Pen strokes selected, it shows Stroke and Width only; with Pen strokes and other shapes
  selected, it shows the union of their groups as today (a group a Pen stroke lacks reads and
  writes only the shapes that have it). There is one Current style: a Width or Stroke pick under
  Pen is the one Line, Arrow and the box tools draw with, and on a fresh mount it is thin, 1 px
  (R144). *(charter default P2; the union for a mixed Selection and one shared Current style are
  gap defaults: the existing panel rule, and the owner asked to reuse the stroke options)*
- **R187.** **Drawing a stroke.** A primary press with Pen starts a stroke at the press point; each
  pointer move adds the pointer's points, every coalesced position of that move in order where the
  browser gives them (`getCoalescedEvents`), else the move's own. A point less than **1 screen px**
  (1 / zoom drawing px) from the last point kept is dropped. The stroke holds at most
  **`MAX_PEN_POINTS` = 5,000** points (a tunable): past it, further movement adds nothing and the
  stroke ends where it reached the cap when released. While drawing, the stroke paints live in the
  Current style, as it will paint (R189). Shift does nothing to a stroke. A pan or zoom mid-stroke
  carries it on to the drawing point under the pointer, as a draw does today (R78). A cancel or lost
  pointer capture discards the stroke, as any draft. *(charter default P3; the 5,000 cap, its
  behaviour at the cap and Shift doing nothing are gap defaults: at about 15 bytes a point a capped
  stroke is under 80 KB, so no single stroke comes near the 1 MiB copy or 2 MiB save cap; a stroke
  that stops growing loses nothing drawn; a freehand stroke has no straight-line constraint)*
- **R188.** **Releasing a stroke.** On release the points are simplified (Ramer–Douglas–Peucker
  at **0.5 screen px**, 0.5 / zoom drawing px at the release's zoom), rounded to **0.1 drawing
  px**, and consecutive points equal after rounding are merged. The result is one new Pen stroke,
  added on top, in the Current style's stroke colour and width: **one shape, one undo step, one
  autosave**. A stroke has no minimum length: a press and release with no movement (or none past 1
  screen px) makes a **dot**, a Pen stroke of one point. *(charter default P3; merging equal
  points is a gap default: a repeated point paints nothing and costs bytes)*
- **R189.** **Painting a stroke.** A Pen stroke paints as one smooth path through its points:
  from the first point, a quadratic curve through each inner point with the midpoints between
  consecutive points as the curve's joins, ending on the last point; two points paint a straight
  segment; one point paints a filled round dot of diameter equal to the stroke width. Round caps
  and round joins, a fixed width (no pressure). It paints in its list place among the other
  shapes. The painted ink rule (R137) and the halo rule (R8) apply as to a line's stroke. The
  canvas, the draw preview, the read-only viewer and thumbnails (R49) all paint it this way, and
  the fit (R83) and the thumbnail's frame take its painted extent: its points' box grown by half
  its width (`model/paintedBounds.ts`). *(charter default P3, P5; the dot as a filled circle is a
  gap default: a zero-length round-capped path doesn't paint in every canvas)*
- **R190.** **Stored.** A Pen stroke is stored as `{ "id", "type": "pen", "points", "stroke",
  "strokeWidth" }`, in that order. `points` is a flat array of numbers, x then y for each point,
  in drawing order. On read, a Pen stroke is valid when its id is a non-empty string, `points` is
  an array of finite numbers of even length and at least 2, `stroke` is a colour and `strokeWidth`
  is any finite number > 0; anything else makes the whole document unreadable (R4). Any other key
  on a Pen stroke (`fill`, `fontSize`, `font`, `label`, a bind) is ignored, not validated, and not
  written. Points are read as stored: no rounding, simplifying or cap on read. Every edit that
  writes a stroke's points (a draw, a move, a resize, a paste or duplicate) rounds them to 0.1
  drawing px. The version stays 3: a tab on the build before this change finds a document with a
  Pen stroke unreadable ("This drawing can't be opened") and never saves over it. A drawing
  without Pen strokes serializes exactly as before. *(charter default P5; ignoring other keys,
  reading points as stored and rounding on every write are gap defaults: as `corners` on an
  ellipse (R134), a read never rewrites geometry (R179), and rounding keeps every write as small
  as a draw)*
- **R191.** **Hit test and bounds.** A press hits a Pen stroke when it is within **half its
  stroke width plus `LINE_HIT_TOLERANCE`** (6 screen px, R85) of the polyline through its stored
  points; a dot is hit within that distance of its point. Topmost wins, as for every shape. Its
  bounding box (`model/bounds.ts shapeBounds`) is its points' box, as a line's is its curve's
  (R102); its selection highlight is that box grown by the selection gap, and the Marquee selects
  it when that box is fully inside (the existing rule). *(charter default P4; the polyline rather
  than the painted curve, and the points' box without the width, are gap defaults: the smoothed
  curve stays within the tolerance of its polyline at this sampling, and lines' bounds already
  leave out the width)*
- **R192.** **Under Select.** A Pen stroke selects by click, Shift-click, Marquee and select-all;
  moves with the Selection (every point by the pointer's displacement, one undo step on release);
  copies, cuts, pastes and duplicates as every shape does (a copy keeps its points, colour and
  width, moved by the paste step, with a new id); and deletes with Delete or Cut. A double-click
  on a Pen stroke, or Enter with one selected alone, does nothing: it has no Label and opens no
  editor, and the double-click makes no new text. *(charter default P4; Enter doing nothing is a
  gap default: it is the Label key)*
- **R193.** **Scaling.** A lone selected Pen stroke shows four **corner handles** on its
  selection highlight, and no side or bend handles. Dragging one resizes the stroke's points' box
  as a box's corner resizes (`model/resize.ts resizeBox`: from the opposite, fixed corner, never
  under the smaller of `MIN_SHAPE_SIZE` and the stroke's own extent on an axis it scales, so a
  nearly flat stroke doesn't jump taller at the first drag, flipping past the fixed corner, which mirrors the
  stroke, however far, R77) and maps every
  point linearly from the old box to the new one; the stroke width is unchanged. Shift keeps the
  stroke's proportions (the larger of the two scales on both axes, taken only from axes whose
  extent is at least `MIN_SHAPE_SIZE`; if only one axis qualifies its scale is used for both, and if
  neither does the wider axis's is, so a nearly flat stroke can't blow up from its thin axis). An axis on which the points
  have no extent (a straight horizontal or vertical stroke, a dot) isn't scaled. The release
  commits one undo step; a cancel or lost capture reverts. *(charter default P4; corners only as
  P4 names them; Shift keeping proportions and the zero-extent rule are gap defaults: Shift's
  square suits a box, not a drawing, and a zero span has no scale)*
- **R194.** **Restyling.** A Stroke or Width pick with Pen strokes selected sets that property
  on each, as on any shape, one undo step for the whole Selection. A Fill, Font size, Font,
  Arrowheads or Corners pick leaves Pen strokes alone. *(charter default P4)*
- **R195.** **Not a bind target.** A Pen stroke is never a target for a line end (R169, R182):
  a line end over or near a stroke doesn't snap to it, and moving, resizing or deleting a stroke
  touches no line. *(charter default P4)*

### Acceptance Criteria

- [ ] The toolbar shows Pen last, with the pencil icon, "7" in its corner, tooltip "Pen (7)",
      accessible name "Pen" and `aria-keyshortcuts="7"`; it stays one row at 375 px wide.
- [ ] With the canvas focused, 7 chooses Pen and 1 returns to Select; 7 in a text field is typed,
      Ctrl/⌘/Alt+7 and 7 mid-gesture are ignored; 8, 9 and 0 still do nothing.
- [ ] Drawing a stroke under Pen adds one `pen` shape in the Current style and leaves the Tool Pen
      with nothing selected; three strokes in a row make three shapes and three undo steps.
- [ ] Under Pen the Style panel shows only the Stroke and Width groups, thin pressed on a fresh
      mount; picking thick then drawing stores `strokeWidth: 4`; switching to Line keeps thick.
- [ ] Points under 1 screen px from the last kept point are dropped (at 200%, under 0.5 drawing
      px); coalesced positions are all taken where the browser gives them.
- [ ] A stroke of 6,000 moves stops growing at 5,000 points and is kept on release.
- [ ] On release, a straight 100-point drag simplifies to its two ends; stored coordinates have
      at most one decimal.
- [ ] A click with no movement stores a one-point stroke that paints a dot the stroke width across.
- [ ] A stroke paints smoothed through midpoints with round caps and joins; in ink on the dark
      paper it paints `#EADFCF` with no halo (R140); it shows in the read-only viewer and the thumbnail,
      and the fit and the thumbnail frame include it.
- [ ] A stroke serializes as `{"id","type":"pen","points":[...],"stroke","strokeWidth"}` in that
      order; a drawing without strokes serializes to the same string as before.
- [ ] A document whose Pen stroke has odd-length, empty, or non-numeric `points`, a bad colour, or
      a non-positive width is unreadable; a `fill` or `label` on a Pen stroke is dropped on read.
- [ ] Under Select, a press within half the width + 6 screen px of the stroke's path selects it;
      a press 10 screen px off a thin stroke doesn't.
- [ ] A selected stroke moves, copies, pastes, duplicates, cuts and deletes as a shape, one undo
      step each; the Marquee selects it only when its points' box is fully inside.
- [ ] A lone selected stroke shows four corner handles; dragging the south-east one doubles the
      box and doubles every point's distance from the north-west corner, width unchanged; Shift
      keeps proportions; a dot's handles change nothing.
- [ ] A Stroke or Width pick restyles selected strokes; a Fill or Font pick doesn't touch them.
- [ ] Double-click and Enter on a lone selected stroke open nothing; a line end dropped on a
      stroke stays free.
- [ ] Tests in `model/` (the pen module: sampling, simplifying, rounding, scaling; `hitTest`,
      `bounds`, `move`, `resize`, `paste`, `restyle`, `paintedBounds`, `marquee`),
      `editor/editorState.test.ts`, `input/toolKeys.test.ts`, `ui/Toolbar.test.tsx`,
      `ui/StylePanel.test.tsx`, `document/drawingDocument.test.ts`, `canvas/paint.test.ts`,
      `thumbnail.test.ts` and `DrawingEditor.test.tsx` cover the above; `npm test`,
      `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Old drawing (no Pen strokes) | Reads and re-saves byte-identical (R190). |
| Tab on the build before this change opens a drawing with strokes | "This drawing can't be opened"; never overwritten (R190, R4). |
| Click with no movement | A one-point dot (R188, R189). |
| Movement under 1 screen px | Dropped; a stroke of only such movement is a dot (R187). |
| Very long scribble | Stops growing at 5,000 points; what was drawn is kept (R187). |
| Many strokes push the save past 2 MiB | "Too large to save" and autosave holds, as today (G23). |
| Shift held while drawing | No effect (R187). |
| Pan or zoom mid-stroke | The stroke carries on under the pointer (R187, R78). |
| Pointer lost or cancelled mid-stroke | The stroke is discarded (R187). |
| Escape or a digit mid-stroke | Ignored; the stroke goes on (R185, R118). |
| Undo right after a stroke | The stroke goes; Tool stays Pen. Redo brings it back selected under Select (R185). |
| Selection of strokes and boxes | Panel shows the union of groups; a Fill pick changes only the boxes (R186, R194). |
| Resize of a horizontal stroke | Scales along x only (R193). |
| Resize past the fixed corner | Mirrors the stroke (R193). |
| Line end over a stroke | No snap; stroke is not a target (R195). |
| Pen stroke carrying `label`, `fill` or `font` in a hand-written document | Ignored and dropped on the next save (R190). |
| Pen stroke with odd-length `points` | Document unreadable (R190, R4). |
| Read-only viewer | Paints strokes; no toolbar, no keys. |
| Zoomed to 10% or 400% | Sampling, simplifying and hit distances in screen px (R187, R188, R191). |

### Out of Scope

- Pressure or velocity-varying width, opacity or a highlighter, an eraser, and smoothing
  settings.
- A Pen colour or width kept apart from the Current style, or new width choices.
- Straight segments with Shift, shape recognition, closing or filling a stroke.
- Labels on strokes, binding line ends to strokes, editing a stroke's points, splitting or joining
  strokes, side-handle stretching or rotation.
- Continuing a stroke past the point cap as a second stroke.
- Any server-side reading of strokes (ADR-0022).

## Change: Margin drags that land, and a margin toggle
Status: shipped
Date: 2026-12-20

The owner: "fix the fact that dragging a drawing in the margin to another card doesnt work so
smoothly, it doesnt snap or show on the UX clearly which one its going to clip too, and there no
success that shows ok this drawing clipped to this milestone now etc. There should also be a
toggle to hide the margin and clips." Written `--from-thread` from those words and the card-drawings
charter's defaults A1–A6 (approved as written, 2026-12-14). *charter default An* marks those, with
the reason; *gap default* marks a detail picked here, with its reason.

Today (base 74dde70) the margin reading is `components/PlanMargin.tsx`, laid out from
`ChecklistGrid.tsx`, inside `Todo.tsx`'s one `DndContext` with `closestInSameSet`
(`lib/sortableCollision.ts`). Every tile on the page is one sortable in the `MARGIN_SET`
`SortableContext` with `rectSortingStrategy`, as if all the margins were one grid, so a tile
dragged towards another row displaces tiles in rows it isn't over. The dragged element is the tile
itself, moved by a transform at 0.4 opacity, with no overlay. A tile's drag targets are only the
other tiles and an empty margin (`margin:<itemId>`, `MARGIN_DROP_PREFIX`): never a card, so the
big thing the user aims at doesn't take the drop, and `closestCenter` can choose a tile in a
neighbouring row over the row under the pointer. Only an empty margin shows a hint (its rule turns
`border-primary/60` while hovered). `dropItem` turns the drop into an order (`placeAfterRow`,
`moveDrawingOnto` in `lib/marginOrder.ts`) and `commitOrder` writes it: on success nothing is said,
on failure the order is put back with "Could not move that item". There is no way to hide the
margin. Client only: no endpoint, proto or storage changes.

**This amends** G26 (the margin reading also needs the margin shown, R218), G28 (a row's card is a
drop target, a drop on it lands last in the row, and the slot rule of R211 says where "at the drop
point" is), R67, R68 and R72 (none of it draws while the margin is hidden), R69 (moves follow G28
as amended here) and R71 (the list's drawing rows hide with the margin). R70 is unchanged: the
Drawings filter ignores the toggle. G27, G30 and R57 hold as written.

### Requirements

- **R210.** **Drop targets.** While a drawing tile is dragged in the margin reading, each row on
  the page with an item is one drop target spanning its card **and** its margin; the lead row's
  margin is a target too. The target is the row under the pointer; in the gap between two rows it
  is the row nearer the pointer vertically, so crossing a gap never blanks the target; outside the
  margin reading's box there is none. Targets are this page's rows (FS-0009 R8.1). A card's own
  drag is unchanged: cards still move among cards, by `closestInSameSet`. The new targeting is the
  margin set's alone (a collision rule applied only when the dragged item is in `MARGIN_SET`).
  *(charter default A1: the owner aims at the card, which is the large target; the narrow margin
  alone was the only place a drop could land. Nearest row in a gap and margin-set only are gap
  defaults: a target that flickers off between rows is the "not smooth" the owner named, and card
  drags aren't part of the complaint)*
- **R211.** **Where it lands.** With the pointer over the target row's card (the plan column), the
  drawing lands **last** in that row's margin, after its last drawing. With the pointer over the
  row's margin, it lands at the **slot** among that row's tiles: before the first tile whose
  vertical centre is below the pointer, else last. An empty margin has one slot. Nothing else
  moves: every other drawing keeps its neighbour and its place. The order is written as today,
  one whole top-level permutation through `commitOrder` (FS-0009); a drop that leaves the order as
  it was (its own place, or last in its own row when it already is last) sends nothing.
  *(charter default A2, G28 kept: a drop on a card is "put it with this one"; dropping among tiles
  still places it precisely. The slot rule is a gap default: one rule for both the open slot and
  the drop, so what is shown is where it lands)*
- **R212.** **What the drag shows.** *(charter default A2: the owner asked for a snap and to see
  which card it will clip to)*
  - A copy of the tile (a drag overlay, `DragOverlay` from the `@dnd-kit/core` already installed)
    rides under the pointer from pickup with no lag. The original stays in its place at 0.4
    opacity until the drop.
  - The target row lights: its margin's dashed rule turns primary over a faint primary wash, and
    its card takes a faint primary outline.
  - An **open slot**, a dashed outline a tile's height, shows in the target margin where the
    drawing will land (R211); the tiles below it in that row slide down to make room. When the
    landing place is the drawing's own place, no slot is drawn: the faded original marks it.
  - No tile in any other row moves during the drag. *(gap default: the shared grid strategy that
    shifts tiles in rows the pointer isn't over is the stutter the owner saw)*
  - The overlay carries a one-line caption naming the target, "beside ‹card›", or "at the top of
    the margin" for the lead row (`besidePhrase`, G25). *(gap default: the owner's "show which
    one", in the same words a caption already uses)*
  - On a drop the overlay settles into the slot. A cancel (Escape, or a release with no target)
    returns it to the original's place and sends nothing.
- **R213.** **Every input.** Mouse (after 6 px), touch (after a 250 ms press) and keyboard (Space
  on the grip picks up, the arrow keys move the overlay, Space drops, Escape cancels) all use
  R210–R212. With no pointer (the keyboard), the target is the row whose box is nearest the
  overlay's centre and the slot is found from the overlay's centre. After a drop that changes the
  drawing's neighbour, the screen-reader announcement reads R215's toast words in place of
  "moved to position n of m". *(gap default: the sensors are today's; the keyboard needs a point
  to stand for the pointer)*
- **R214.** **Reduced motion.** Under `prefers-reduced-motion: reduce`, tiles don't slide to open
  the slot and the overlay doesn't settle: they jump. The lit row, the slot and R215's highlight
  still show, the highlight as a steady ring. *(gap default: the cues carry the meaning, the motion
  doesn't)*
- **R215.** **Success.** When the reorder write succeeds and the drawing's neighbour (G25) is not
  the one it had before, a toast reads **"Clipped ‹drawing› to ‹card›"** (the drawing's title, the
  card by `itemName`, a note by its first line), or **"Moved ‹drawing› to the top of the margin"**
  when it now sits in the lead row, with no Undo. The drawing's tile (or its list row) in its new
  place takes the brief highlight G32's arrival gives (`ring-2 ring-primary/60`, 2 s,
  `ARRIVAL_HIGHLIGHT_MS`). This holds for every move of a drawing that changes its neighbour: a
  drop in any reading, or Move up / Move down carrying it into the next row. A move that keeps its
  neighbour (within its row) shows neither, and a row's move never does: its drawings keep their
  neighbour. *(charter default A3: the owner asked to be told "this drawing clipped to this
  milestone now"; no Undo because a move is one drag or Move up/down away. Every reading and the
  menu moves are a gap default: the same re-clip, told the same way)*
- **R216.** **Failure.** A refused or failed reorder is handled as every reorder is today: the
  order is put back and the toast reads "Could not move that item" (FS-0009 R9.2). No clip toast,
  no highlight. *(charter default A4: one failure path for every reorder)*
- **R217.** **The Margin toggle.** A glyph button in the item toolbar straight after collapse-all
  (before Archived), styled as collapse-all, with the accessible name **"Margin"**, `aria-pressed`
  true while the margin shows, and the tooltip "Hide the margin" or "Show the margin". It is
  offered in the long-term list under the All filter, in both readings and at any width, while the
  plan has at least one live drawing; not in the archived view, and not under Notes, Checklist or
  Drawings, where it would do nothing. *(charter default A5: the owner asked for a toggle, and it
  sits with the other view control of the same list. Glyph-only and when it is offered are gap
  defaults: collapse-all's look, and a toggle over nothing reads as broken)*
- **R218.** **Margin hidden.** While hidden, the All filter draws no drawing in any reading: no
  margin column or header (so the grid is today's card grid: G26 isn't met), no tethers, tiles or
  clips, no woven tiles in the narrow fold, no indented drawing rows in the list. No thumbnail is
  fetched. Search under All doesn't match drawings. The Drawings filter and its pill count, and
  the Notes and Checklist filters, are unchanged. A row's move still carries its drawings (they
  are hidden siblings kept in place, R57), so showing the margin again finds every drawing beside
  the item it was beside. "Board ↗" goes with the header; the top bar's board item (FS-3YT0H) is
  the way to the board (R73). *(charter default A5: off means the plan reads as it did before
  drawings; the Drawings filter is an explicit ask to see them)*
- **R219.** **Remembered on this device.** The choice is kept in `localStorage` under one key for
  every plan, `planMargin`, holding `"hidden"` while hidden; absent or anything else is shown. It
  is read after mount, so the first paint shows the margin, as the grid/list view's `VIEW_KEY` is.
  Every storage touch is guarded as `lib/collapsedGroups.ts` guards it: blocked or full storage
  means shown, and the toggle still works for the session. Open tabs don't sync; each mount reads
  the key. *(charter default A6: view state, like FS-0007 R6's collapse and the grid/list view,
  which already live in `localStorage`; an account preference would need gateway storage
  (ADR-0021), which the charter's Bounds exclude. No tab sync is a gap default: the view toggle
  doesn't sync either)*
- **R220.** **Arriving at a drawing with the margin hidden.** Opening
  `/plan/<planId>#drawing-<itemId>` for one of the plan's live drawings while the margin is hidden
  shows the margin (and remembers it) before G32's arrival runs. *(gap default: the board's clip
  note and toast send the user there to see that drawing in its spot)*

### Acceptance Criteria

- [ ] Dragging a tile over a row's card lights that row's margin and card and opens a slot last
      in its margin; releasing lands the drawing there and sends one whole top-level order.
- [ ] Dragging over another row's margin opens the slot before the first tile whose centre is
      below the pointer; releasing lands it there. Over an empty margin the slot is its first.
- [ ] Between two rows the nearer row stays lit; outside the margin reading nothing is lit and a
      release sends nothing.
- [ ] During a drag no tile in a row other than the target moves; an overlay copy follows the
      pointer, the original stays at 0.4 opacity, and the overlay's caption names the target.
- [ ] A release on its own place, or on its own row's card when it is already last there, sends
      nothing.
- [ ] Card drags behave as before: cards move among cards, carrying their drawings.
- [ ] Keyboard: Space, arrows, Space moves a drawing to another row with the same lit row and slot;
      Escape cancels and sends nothing.
- [ ] After a move that changes its neighbour (drag in the margin, the fold or the list, or Move
      up/down), "Clipped ‹drawing› to ‹card›" shows (lead row: "Moved ‹drawing› to the top of the
      margin") and the drawing is highlighted 2 s in its new place; a move within its row shows
      neither.
- [ ] A failed reorder puts the order back with "Could not move that item" and no clip toast.
- [ ] With reduced motion the slot and highlight show without sliding or settling.
- [ ] The Margin toggle shows after collapse-all under All when the plan has a live drawing, with
      `aria-pressed` and the tooltip; it is absent under the other filters, in the archived view
      and on a plan with no drawings.
- [ ] Hidden: no margin, header, tiles, clips, woven tiles or drawing rows under All in either
      reading or width, no thumbnail requests, search under All skips drawings; the Drawings
      filter still lists them with their count.
- [ ] Hidden, then a row moved, then shown: the row's drawings are still beside it.
- [ ] The choice survives a reload and applies to every plan on the device; with storage
      throwing, the margin shows and the toggle still works.
- [ ] `/plan/<planId>#drawing-<id>` with the margin hidden shows the margin and runs the arrival.
- [ ] Tests in `lib/marginOrder.test.ts` (end-of-row and slot placement), a new test for the
      margin collision rule, `components/ChecklistGrid.test.tsx`, `components/Todo.drag.test.tsx`
      and `components/Todo.drawings.test.tsx` (targets, toast, highlight, failure, toggle,
      arrival) and the new storage helper's test cover the above; `npm test`, `npm run lint` and
      `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Drop on its own row's card while already last | Nothing sent, no toast (R211). |
| Drop within its own row to a new place | Order written, no toast, no highlight (R215). |
| Pointer in the gap between rows | The nearer row stays the target (R210). |
| Pointer outside the margin reading | No target; a release sends nothing (R210, R212). |
| Drop into the lead row | Lands at the slot; toast "Moved ‹drawing› to the top of the margin" (R215). |
| Drag near the page's edge | dnd-kit's auto-scroll, as today. |
| Target row on another page | Not a target: drags stay on their page (FS-0009 R8.1). |
| Searching | No grips, as today (FS-MKX8V R19); the toggle still works. |
| Reorder refused (stale set after another member's change) or network down | Order put back, "Could not move that item" (R216). |
| Drawing archived or deleted by another member mid-drag | As today: the reorder is refused and put back. |
| Reduced motion | No slide or settle; steady ring (R214). |
| Margin hidden, plan has no drawings left | Toggle not offered; the stored choice stays for the next drawing (R217, R219). |
| Margin hidden, user switches to Drawings | Drawings listed as R70 has them (R218). |
| Margin hidden, a new board copy or card drawing lands | Not drawn under All until shown (R218). |
| Hash arrival while hidden | Margin shown and remembered, then the arrival (R220). |
| Storage blocked, private mode or full | Shown; toggle works for the session (R219). |
| Two tabs, toggled in one | The other keeps its state until it remounts (R219). |
| Narrow fold | Toast and highlight as R215; drag targets as today (Out of Scope). |

### Out of Scope

- Cards as drop targets, the overlay and the open slot in the narrow fold or the list reading:
  their drags keep G28 as before this section. Only R215, R216 and R218 reach them.
- Undo on the clip toast; a toast for a row's move.
- Replacing dnd-kit, or changing card or step drags and their collision rule.
- Storing the toggle on the account or per plan, syncing it across tabs, or a toggle per row.
- Hiding drawings outside the plan page (the board's clip note, the save dialog's mini-map).
- Any server, contract or storage change.

## Change: Create a drawing from a card
Status: shipped
Date: 2026-12-20

The owner: "we wanna be able to click the '...' on the milestone cards and choose 'Create Drawing
For...' or something along those lines, and its clipped automatically vs having to create one on
the empty board and clipping there (but that should still work)". Written `--from-thread` from
those words and the card-drawings charter's defaults B1–B5 (approved as written, 2026-12-14).
*charter default Bn* marks those, with the reason; *gap default* marks a detail picked here, with
its reason.

Today a plan drawing enters only as a copy of the board (R28, and Out of Scope's "Creating a
drawing directly in a plan"). plan-service's `CreateDrawing` RPC (R38) already makes a drawing in a
plan from a title, a document and a thumbnail, placed last at version 1, and is used only by
`createBoardCopy` (`internal/drawingboard/copy.go`). The gateway's plan drawing operations
(`internal/gateway/plan/typed_drawings.go`) read, save and thumbnail a drawing behind the
owner-or-member check (R47), and the role catalog (`internal/entitlements/catalog.go`, FS-Y3QMN
R9) gates `createBoardCopy` and `updateBoardCopy` on `drawing_save_to_plan`. The item menu
(`components/ItemActions.tsx`) has no create action. One additive gateway operation over the
existing RPC, and the client: no proto, plan-service or migration change.

**This amends** Out of Scope's "Creating a drawing directly in a plan (not from the board). A plan
drawing enters only as a copy": a drawing can now also be made from a card (R221–R230). The board,
its copies and its link are unchanged (R230). R47's list of plan drawing operations gains
`createPlanDrawing`.

### Requirements

- **R221.** **The menu item.** **"Create drawing"** (lucide `PenLine`) in the item menu of a
  live, top-level, long-term milestone or note on the plan page: its grid card, its card in the
  narrow fold, and its list row. These are the items that head a margin row (G25). It comes
  straight after Duplicate, before Make a task / Make a note. It is offered wherever that menu
  offers Rename, and never on a drawing (R58 holds), a step, a daily item, an archived item, or
  the milestone or note page's menu. *(charter default B1: every row with a margin can get a
  drawing; "Create drawing" is shorter than the owner's "Create Drawing For…", and the card it is
  for is the one whose menu is open. Its place in the menu is a gap default: beside the other
  "make something from this" action)*
- **R222.** **Who may.** The item is gated on `drawing_save_to_plan`, as Save to plan is (FS-Y3QMN
  R9). A role without it sees the item disabled (`aria-disabled`) with "Members only · sign up
  free" (FS-Y3QMN R33), and it never calls. While entitlements are pending or failed it shows its
  member state; a `403 · FEATURE_NOT_IN_ROLE` refreshes them (FS-Y3QMN R31) and toasts that code's
  message. Plan access is R47's: the owner and members. *(charter default B1: the same role policy
  as Save to plan, since both put a drawing into a plan)*
- **R223.** **What it makes.** A blank drawing titled **"Drawing for ‹card›"** (the card by
  `itemName`, a note by its first line), cut to its first 200 characters as plan-service counts
  them (Unicode code points, G8) with trailing whitespace trimmed. Its document is the blank
  version-3 document (`drawingDocument([])`, R4), and its thumbnail is made on the client from no
  shapes (`makeThumbnail([])`: the blank light paper, R49, G21). If no thumbnail can be made
  (`ThumbnailError`), nothing is sent and the toast reads "Couldn't create the drawing. Please try
  again.". *(charter default B2: the title says what it is for; the client owns the document and
  makes every thumbnail, ADR-0022, R49)*
- **R224.** **`createPlanDrawing`.** `POST /api/plans/{id}/drawings`, a typed operation beside the
  plan drawing operations. In order: the role check (FS-Y3QMN R12: `403 · FEATURE_NOT_IN_ROLE`
  before the body is validated), the owner-or-member check (R47: no relation or no plan is `404 ·
  NOT_FOUND`), then plan-service's existing `CreateDrawing`, unchanged, with the title, the
  document, the thumbnail and its type from its leading bytes (`ThumbnailType`). It answers 201
  with the item (`type: "drawing"`, placed last in the plan, R38) and version 1. plan-service's
  `InvalidArgument` (title empty or over 200 after trimming, a bad thumbnail) is `400 ·
  VALIDATION_FAILED` and its `NotFound` is `404 · NOT_FOUND`, as putPlanDrawing maps them; the
  shape is checked at the boundary (`422 · VALIDATION_FAILED`, ADR-0005); the body is capped at
  2 MiB, as putPlanDrawing's, with `413 · DRAWING_TOO_LARGE` (R10). No new code (ADR-0004). It
  never reads or writes the Drawing board or its link. It isn't idempotent: a repeated request
  makes a second drawing, and the client never repeats one on its own. *(charter Bounds: one
  operation over the existing RPC. The 2 MiB cap and no idempotency are gap defaults: the cap
  every plan drawing body has, and a create the user started once is sent once)*
- **R225.** **Classified.** The role catalog's `drawing_save_to_plan` gains `createPlanDrawing`,
  so FS-Y3QMN R11's every-operation-classified test covers it and its documented errors gain 403
  from the catalog (FS-Y3QMN R15). FS-Y3QMN's shipped table isn't edited; this section records the
  addition. *(charter default B1)*
- **R226.** **Clipped beside the card.** On 201 the client adds the item to the plan's list where
  plan-service put it (last), then moves it to the **end of that card's margin**, after the card's
  last drawing, with one reorder: the whole top-level permutation through the same placement R211
  uses for a drop on a card (FS-0009). When the card's row is already the plan's last row, it is
  already there and nothing is sent. If the reorder fails, the drawing stays last in the plan (the
  order is put back as R216 puts it back) and the toast reads **"Created ‹drawing›, but couldn't
  put it beside ‹card›. It's at the end of the plan."** *(charter default B3: plan-service places
  every new drawing last (R38) and stays unchanged, so the client places it as any move does, G28)*
- **R227.** **Then it opens.** Once the reorder settles (or none was needed), the client navigates
  to `/plan/<planId>/d/<itemId>` (a push, so Back returns to the plan), which opens the blank
  drawing in the editor at version 1 (R51–R54). When it was placed beside the card, R215's toast
  "Clipped ‹drawing› to ‹card›" shows over the drawing page (the app-wide toaster survives the
  navigation). *(charter default B4: the user asked for a drawing, so they get the canvas. The
  toast is a gap default: B4 counted on R74's bar naming the margin place, which the owner's
  2026-12-14 amendment dropped, so the toast says where it went instead)*
- **R228.** **One at a time.** The plan page runs one create at a time: a "Create drawing" chosen
  while another is in flight is ignored. The menu closes on the click, as every menu action does.
  *(gap default: a double click makes one drawing)*
- **R229.** **Refused.** On any refusal nothing navigates and the plan's list is unchanged. `403 ·
  FEATURE_NOT_IN_ROLE` toasts that code's message (R222). Every other failure (`400`, `404`,
  `413`, `422`, `503`, network) toasts "Couldn't create the drawing. Please try again.". The client
  switches on `code`, never `detail` (ADR-0004). *(gap default: none of these is the user's to
  fix, apart from the role)*
- **R230.** **The board is unchanged.** Save to plan, the save dialog, Update the clip, the clip
  note and the board's link work as R26–R35 and R64–R66 have them. A drawing made from a card is
  not the board's linked copy, so it wears no clip and no "from your board" (G31). After it is
  made it is a plan drawing like any other: edited on its page, renamed, moved, archived and
  deleted as R44 and R58 have it. *(charter default B5: the owner's "but that should still work")*

### Acceptance Criteria

- [ ] A milestone card, a note card, a narrow-fold card and a top-level list row each show
      "Create drawing" after Duplicate; a drawing, a step, an archived item and the milestone and
      note pages' menus don't.
- [ ] For a guest the item is disabled with "Members only · sign up free" and no request is sent.
- [ ] Choosing it sends one `POST /api/plans/{id}/drawings` with `title` "Drawing for ‹card›",
      the blank version-3 document and a blank WebP (or PNG) thumbnail; a 250-character card
      title sends a 200-character title.
- [ ] On 201 the plan sends one reorder placing the drawing after the card's last drawing (none
      when the card's row is the last), then opens `/plan/<planId>/d/<itemId>` with "Clipped
      ‹drawing› to ‹card›"; Back shows the new tile at the end of the card's margin.
- [ ] A failed reorder leaves the drawing last in the plan, toasts "Created ‹drawing›, but
      couldn't put it beside ‹card›. It's at the end of the plan." and still opens the page.
- [ ] A refused create opens nothing, leaves the list unchanged and toasts per R229; a 403 also
      refreshes entitlements.
- [ ] A second "Create drawing" while one is in flight sends nothing.
- [ ] Gateway: an owner and a member get 201 with a `drawing` item at version 1, placed last; a
      stranger and an unknown plan get 404 and nothing is created; a guest gets 403 before the
      body is read; an empty or 201-character title and a bad thumbnail get 400; a non-object
      document, a missing field, an unknown member or a bad uuid get 422; a body over 2 MiB gets
      413 `DRAWING_TOO_LARGE`; plan-service down gets 503.
- [ ] The catalog test passes with `createPlanDrawing` under `drawing_save_to_plan`.
- [ ] `make openapi client` regenerates `services/api-gateway/openapi.yaml` and
      `client/src/api/generated/`, committed with the handler; `make gates` passes and reports no
      breaking change.
- [ ] Save to plan, Update the clip and the clip note behave as before.
- [ ] Gateway tests in `internal/gateway/plan/typed_drawings_test.go` and
      `internal/entitlements/catalog_test.go`; client tests in `components/ItemActions.test.tsx`,
      `components/Todo.drawings.test.tsx` and `api/drawings.test.ts` cover the above; `go test
      ./...` in services/api-gateway, `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Card title over 188 characters | The title is cut to 200 characters (R223). |
| Note with an empty first line | `itemName`'s fallback names it, as every caption does (R223). |
| Card's row is the plan's last row | Already at the end of its margin; no reorder (R226). |
| Reorder refused (another member changed the plan) | Stays last; R226's toast; the page still opens. |
| Plan deleted or access removed meanwhile | `404 · NOT_FOUND`; "Couldn't create the drawing" (R229). |
| Guest, or role without `drawing_save_to_plan` | Item disabled; the server answers 403 if called (R222, R224). |
| Entitlements pending or failed | Member state shown; a 403 refreshes them (R222). |
| Thumbnail can't be encoded | Nothing sent; "Couldn't create the drawing" (R223). |
| Double click, or a second card's item while one is in flight | One drawing (R228). |
| Response lost, user tries again | A second drawing; delete the extra as any item (R224). |
| Margin hidden (Change: Margin drags that land) | Made and opened; hidden under All on return (R218). |
| Searching | Offered; placement is over the whole plan, not the search (R226). |
| The board is linked to another copy | Unchanged; the new drawing wears no clip (R230). |

### API surface

**`CreatePlanDrawingReq`** (writable fields only; the plan is the path's, the caller the token's)

| Field | Type | Notes |
|---|---|---|
| `title` | string, required | 1–200 characters after trimming: plan-service's rule (G8), so no `maxLength` in the schema |
| `document` | object, required | Opaque (R9, ADR-0022): the client's blank document |
| `thumbnail` | string (`format: byte`, base64), required | WebP or PNG, ≤ 100 KiB decoded (R42, a domain rule) |

**`PlanDrawingCreatedResp`**

| Field | Type | Notes |
|---|---|---|
| `item` | `ChecklistItemResponse` | The new drawing, `type: "drawing"`, placed last (R38) |
| `version` | integer (int64, ≥ 1) | 1: the version the first save starts from |

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|---|---|---|---|---|---|
| createPlanDrawing | POST `/api/plans/{id}/drawings` | `id` uuid | `CreatePlanDrawingReq` (body ≤ 2 MiB) | 201 `PlanDrawingCreatedResp` | `400 · VALIDATION_FAILED` (title empty or over 200 after trimming, bad thumbnail); `401 · UNAUTHENTICATED`; `403 · FEATURE_NOT_IN_ROLE` (role lacks `drawing_save_to_plan`, before the body is read); `404 · NOT_FOUND` (no relation, no plan); `413 · DRAWING_TOO_LARGE`; `422 · VALIDATION_FAILED` (document not an object, missing field, unknown member, bad uuid); `503 · SERVICE_UNAVAILABLE` (plan-service unreachable: nothing written) |

Additive: one new operation, no change to an existing one, no new code. `make gates` reports no
breaking change. gRPC: `CreateDrawing` is used as R38 has it, unchanged; no proto change.

### Out of Scope

- Creating a drawing from the milestone page, a note page, the Drawings filter's add bar, a step
  or the day plan.
- Naming the drawing before it is made, templates, or starting from the board's contents.
- Linking a card-made drawing to the board, or copying it onto the board.
- Placing it at a chosen spot in the margin; it goes last beside its card (R226).
- A plan-service placement field, or any proto, plan-service or migration change.
- Undoing a create other than by deleting the drawing.

## Change: Bigger Hand, a Code face

Hand looked too small: Caveat's glyphs sit small in their em, so at the same px as the other faces
it read a size down. And there was no face for code.

- **R200.** **Hand paints a step up.** Each face has a scale (`FONT_SCALE`), and the canvas and both
  overlays paint at `faceSize(fontSize, font)`. Hand is ×1.2 (Small 14.4 · Medium 19.2 · Large 28.8
  · Extra large 43.2); every other face is ×1. The stored `fontSize` and the line height are
  unchanged, so no document changes; a Hand text's box re-measures when Caveat arrives (R109).
  Supersedes R107's "same px in every face" for Hand.
- **R201.** **Code.** A fourth face, **Code** (JetBrains Mono), after Hand in the Font group, button
  "Font Code". Declared in `layout.tsx` like Caveat: latin, `display: 'swap'`, `preload: false`,
  variable `--font-jetbrains-mono`. Stored as `font: "code"`; R105's strict read accepts it.

## Change: Arrowheads by font

A line's heads take the vibe of its font; the shaft stays a plain straight or bent stroke.

- **R202.** **One head per font** (`HEAD_LOOKS`, from the line's existing `font`, R104): Plain the
  solid triangle (unchanged); Fireplace a notched head, the triangle with a notch cut into its
  base, the shaft stopping inside the fill; Hand a drawn V, two arms bowed outward with round ends,
  the right one shorter, fixed so it never jitters; Code a thin chevron, two straight arms with a
  sharp join reaching 3/4 of the way to the corners. The open looks run the shaft to the tip. Every
  look fits inside today's triangle, so placement, painted bounds and hit-testing are unchanged.
  Nothing new is stored: a font pick on a line repaints its heads.

## Change: The drawing keeps its font

Reopening a drawing started in Plain every time, so a Hand diagram meant picking Hand again.

- **R203.** **The Current font starts as the drawing's.** On mount the Current font is the face of
  the drawing's newest text, box or line (the end of the list; Pen strokes have no font and are
  passed over), and Plain when it has none. Supersedes R106's "starts Plain on every mount". In a
  session a pick still becomes the Current font (R106), and selecting a shape still shows its own
  font. Nothing new is stored.

## Change: The font follows you

The font is a default for every drawing, not per diagram.

- **R204.** **The last font picked is every drawing's default.** A font pick, with or without a
  selection, is remembered for the account in this browser (`drawingFont:<userId>`, as the paper is,
  R159), never in a drawing. Every drawing opens with it as the Current font, a new one included.
  With nothing remembered, R203's drawing font applies, then Plain. A record that names no face or
  can't be read counts as none; one that can't be written lasts until the editor closes. Selecting a
  shape still shows its own font. Supersedes R203 where a pick is remembered.

## Change: Fire

- **R205.** The Fireplace face's button reads **Fire**, named "Font Fire". Only the word changes:
  it is still Lora, stored as `font: "fireplace"`.

## Change: Tab indents
Status: shipped
Date: 2026-12-19

Tab in a text or a Label moved focus off the editor, which finished the edit.

- **R206.** **Tab types four spaces.** In the text editor and the Label editor, a plain Tab
  outside an IME composition types four spaces over the selection, caret after them, and the edit
  stays open; the page's shortcuts never see it. Spaces, not a tab character, because the canvas
  paints a tab as one space. The textarea's own undo takes it back. Tab with ⌘, Ctrl, Alt or
  Shift stays the browser's (Shift+Tab moves focus back, which finishes the edit, as before).
  Adds to R127–R129: Enter, modified Enter and Escape are unchanged.

## Change: Pen keeps a stroke with no release
Status: work-order
Date: 2026-12-20

Shipped, R187 ends with "A cancel or lost pointer capture discards the stroke, as any draft", and
§Change: Pen's edge table has "Pointer lost or cancelled mid-stroke | The stroke is discarded". On
fast freehand writing the browser sometimes never delivers a clean release: it cancels the pointer,
drops the capture, reports the next move with no buttons down, or the next press arrives while the
stroke is still open. Each of those threw the stroke away, and the owner reported it: "not every
stroke is saved … make it tighter". Ink the user put down should not vanish. This section amends
R187's last sentence and that edge row, for the Pen only; the rest of §Change: Pen (sampling, the
point cap, simplifying, painting, storing, Pen stays Pen) is unchanged, and boxes, lines and Select
moves keep today's discard-or-revert on a lost release. Client only: `editor/editorState.ts`
(`drawCancel`), `canvas/CanvasSurface.tsx` (the gesture's end paths), `DrawingEditor.tsx` (passing
the zoom), and their tests. No document or backend change. *Owner report* marks the owner's words;
*gap default* a detail picked here, with its reason.

### Requirements

- **R207.** **A Pen stroke with no release is kept as drawn.** A Pen stroke whose gesture ends
  without a clean release is finished as a release finishes it (R188), not discarded. The ends
  with no release are: the browser cancels the pointer (`pointercancel`); the canvas loses pointer
  capture before the release; a move from a hovering pointer (mouse or pen, not touch) reports no
  buttons down; or a new **primary** press arrives while the stroke is still open. A press of a
  second, non-primary pointer doesn't end the stroke. Replaces R187's "A cancel or lost pointer
  capture discards the stroke, as any draft" for the Pen. *(owner report: "not every stroke is
  saved … make it tighter")*
- **R208.** **Where it ends.** The kept stroke ends at its **last kept point**: the position of a
  buttonless move isn't added, since the button was already up when it was reported, and a new
  press's position belongs to the next stroke. Its points are simplified at the zoom in force when
  it ended (0.5 screen px, R188), rounded and merged as on release. A press with no movement that is
  cancelled becomes a **dot**, as a click does (R188). *(gap defaults: a buttonless move may be far
  from where the pen lifted, and the zoom at the end is the one the user drew at last)*
- **R209.** **Same result as a release.** A stroke kept by R207 is one Pen stroke added on top in
  the Current style: **one shape, one undo step, one change** for autosave. The Tool stays Pen with
  nothing selected (R185), and on a new press the next stroke starts at that press as usual. *(gap
  default: a stroke that ended without a release should be indistinguishable from one that had
  one)*
- **R210.** **Other gestures unchanged.** A box or line draft whose gesture ends without a release
  is still discarded, and a Select move or scale still reverts (R193), exactly as before this
  section. *(gap default: a box or line half-drawn is a preview of a guess, and a move that lost its
  release has no committed position; freehand ink is the only draft whose shape is already what
  the user meant)*

**Trade-off recorded.** A stray palm or touch that the browser cancels mid-contact now leaves a
mark on the canvas instead of nothing. The user removes it with one undo. Keeping every real stroke
is worth an occasional stray mark; losing ink silently was the reported fault.

### Acceptance Criteria

- [ ] A Pen stroke whose `pointercancel` fires mid-stroke is kept: one `pen` shape with the points
      drawn up to the cancel, Tool still Pen, nothing selected.
- [ ] A Pen stroke whose pointer capture is lost before the release is kept as drawn.
- [ ] A Pen stroke followed by a mouse move reporting `buttons === 0` is kept, ending at the last
      point before that move; the buttonless move's position isn't in its points.
- [ ] A primary press while a Pen stroke is still open keeps the open stroke and starts a new one
      at the press; a press of a second, non-primary pointer leaves the open stroke drawing.
- [ ] A Pen press with no movement that is cancelled stores a one-point dot.
- [ ] A kept stroke is simplified at the zoom it ended at (a straight drag at 200% simplifies to
      its two ends, coordinates at most one decimal).
- [ ] Each kept stroke is one shape, one undo step and one autosave change; many quick strokes in a
      row each leave one shape and one undo step.
- [ ] A press, one move and a release in the same frame, a press and a far release with no move
      between, and every coalesced position of one fast move are all kept; a stroke released
      outside the canvas is kept by the captured release.
- [ ] A Rectangle, Ellipse, Line or Arrow draft whose pointer is cancelled or loses capture adds
      no shape; a Select move or corner scale cancelled mid-drag reverts.
- [ ] Tests in `editor/editorState.test.ts`, `canvas/CanvasSurface.test.tsx`,
      `DrawingEditor.test.tsx` and `useDrawingAutosave.test.ts` (a change made while a save is in
      flight is still sent) cover the above; `npm test`, `npm run lint` and `npm run build` pass.

### Edge States

| Situation | Behaviour |
|---|---|
| Pointer lost or cancelled mid-stroke (Pen) | The stroke is kept as drawn, ending at its last kept point (R207, R208; was discarded under R187). |
| Mouse or pen move with no buttons mid-stroke | Stroke kept; that move's position not added (R207, R208). |
| Touch move | Touch only moves while in contact; the buttonless rule doesn't apply to it (R207). |
| New primary press before the release arrived | Open stroke kept; the press starts the next stroke (R207). |
| Second, non-primary pointer pressed mid-stroke | Ignored; the stroke goes on (R207). |
| Press with no movement, then cancelled | A one-point dot (R208, R188). |
| Zoom changed mid-stroke, then lost | Simplified at the zoom it ended at (R208). |
| Stroke at the 5,000-point cap, then lost | Kept with its capped points (R187, R207). |
| Palm or stray touch the browser cancels | Leaves a mark; one undo removes it (trade-off). |
| Undo right after a kept stroke | The stroke goes; Tool stays Pen (R209, R185). |
| Box or line draft lost or cancelled | Discarded, as before (R210). |
| Select move or scale lost or cancelled | Reverts, as before (R210, R193). |

### Out of Scope

- Keeping a box or line draft that lost its release, or committing a Select move that did.
- Palm rejection, or telling a stray touch from a real stroke.
- Any change to sampling, the point cap, simplifying, painting or storing a stroke.
