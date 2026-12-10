# FS-KP5R3: Drawing board and drawings in plans

> Status: shipped · SPECIFICATION.md: client `## Drawings` "Personal drawing board", "Save a drawing from the board into a plan", "Drawings among a plan's items"; plan-service `### Nested Items + Notes` "Drawing items and their documents"; api-gateway `## Drawings` "Drawing board stored per account", "Plan drawings and saving the board into a plan" → this FS · Also changes, with no line of its own: insights-service "Plan-context read path over gRPC" (FS-none) gains a type rule (R62) · Related FS: FS-PGG2N (a non-task item type with its own page, the closest precedent), FS-7VZMC (a gateway-local document with a version check: the scratchpad), FS-12ZMF (owner-or-member plan access), FS-FSFEC / FS-043WP (milestones, which drawings never join), FS-S6WVY (the sidebar), FS-0009 (item order), FS-3YT0H (navigation: the board's entry and `/board`'s chrome, D15) · Amended 2026-12-11 by write-a-spec for charter D15: R19, R25, D13's row, one acceptance line, one edge row and Out of Scope · Amended 2026-12-11 by write-a-spec for charter D16 (the owner's pick for D14, variant C "Margin sketches"): Summary, D5/D14 rows and a D16 row, G19, G25–G33, R26, R29, R32, R33, R35, R57, R59, R64–R74, User Stories 35–40, the held acceptance rows, edge rows and Out of Scope. Behaviour D4–D6 is unchanged · Amended 2026-12-11 for charter D17 (references only): D13/D15 rows, R19, R25, R73 and Out of Scope now name FS-3YT0H's board item and its R4/R27; no requirement changes · Amended 2026-12-11 by write-a-spec for charter D18 and D19 (the owner's defaults for the open questions): D18/D19 rows, the in-flight Background bullet, G26, G28, G31, R38, R46 (removed), R69, a new R75 (the link-only read), the matching acceptance and edge rows and the API surface · Amended 2026-12-11 by write-a-spec for charter D21 (R33's own signal): a D21 row, G33, R33, R63, a new R76 (the problem's `copy` member), R64, the save-to-plan acceptance rows, the save-to-plan and clip-note edge rows, and the API surface (createBoardCopy and updateBoardCopy errors, the problem's `copy` member, the new code). Additive · Related ADRs: docs/adr/0022-drawing-documents-are-opaque-and-stored-apart.md (governing), docs/adr/0019-generation-is-explicit-and-bounded.md, docs/adr/0021-client-only-preferences-live-in-the-gateway.md, docs/adr/0015-plan-access-is-a-relation.md, docs/adr/0010-three-databases-one-postgres-instance.md, docs/adr/0009-consolidate-to-gateway-plan-insights.md, docs/adr/0007-user-edits-win.md, docs/adr/0005-request-validation-and-contract-design.md, docs/adr/0004-error-representation-rfc9457.md, docs/adr/0001-grpc-identity-via-metadata-rs256.md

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
  FS-3YT0H (R4, R27), not a sidebar entry. This FS builds none of it. *(owner pick D15,
  amended 2026-12-11: was "the sidebar entry waits for the owner's pick", D13)*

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
- **R74.** **The drawing page's place and clip.** R53's bar gains, after the title, "in the margin
  beside ‹neighbour›" (G25), with the neighbour linking to the plan at this drawing (G32). When the
  drawing is the viewer's own linked copy (G31), it also shows "Clipped from your board · Open
  board ↗", linking `/board`. The neighbour comes from the plan's items (the existing items
  list). While that read is pending or has failed, the line is left out. *(owner pick D16)*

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
- [ ] *(owner pick D16)* The drawing page's bar shows "in the margin beside ‹neighbour›" and, for
      the viewer's linked copy, "Clipped from your board · Open board ↗" (R74). The margin header
      links `/board` (R73).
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
