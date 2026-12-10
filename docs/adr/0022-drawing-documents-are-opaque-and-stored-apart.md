# ADR-0022 — Drawing documents are opaque to the servers and stored apart from the rows that list them

Status: accepted
Date: 2026-12-11
Scope: plan-service, api-gateway, client. Applies ADR-0021 to client-only content (the Drawing
board) and ADR-0010 to the plan drawing's storage. Changes neither.
Realized by: FS-KP5R3 (Drawing board and drawings in plans)
Related: ADR-0021 (client-only data lives in the gateway, one table keyed by user id), ADR-0010
(three databases, no cross-database keys), ADR-0009 (plan-service owns items, the gateway is the
only HTTP surface), ADR-0015 (plan access is a relation), ADR-0005 (shape at the edge, domain in
the owner), ADR-0004 (stable error codes)

## Context

Decided by the owner on 2026-12-11 under the drawings charter (Bounds and defaults D9, D10). It
was not run through challenge-me. Recorded without adversarial review.

FS-KP5R3 brings a drawing editor into Fireplace in two places: one **Drawing board** per account,
and **drawings** saved into a plan as a new item type. A drawing's document is a JSON list of
shapes written by the client's editor. It is estimated at 1–2 MB at the top end, with a small
WebP preview beside it. That is three orders of magnitude bigger than any other item field.

Three forces meet here:

- **Item list reads are hot.** The grid, the list, milestones, home, the day plan and insights all
  read a plan's items through plan-service's `ListItems`. If a drawing's document rode on the item
  row, every one of those reads would carry megabytes it never renders.
- **The format belongs to the editor.** The shape model (rectangles, arrows, labels, styles) lives
  in the client and will change with it. A server that parses or validates shapes has to move in
  lockstep with the client's editor for no benefit: no server makes a decision from a shape.
- **The board has no backend reader.** Nothing but the client reads the account's board. It is
  the ADR-0021 case, except it is content rather than a preference.

The transport sets a hard ceiling too. Huma's default body limit is 1 MiB, and a gRPC message is
capped at 4 MiB by default on both ends. Anything bigger than that has to be refused at the
edge, never discovered as an opaque transport failure deep in a call.

## Decision

1. **The drawing document is opaque.** The client owns its format. Servers check only that it is
   a well-formed JSON object, then store it and return the same JSON value (insignificant
   whitespace aside: the gateway's encoder compacts it). No server reads, validates,
   migrates or indexes shapes. A format change is a client change only.
2. **A plan drawing is an item, and its document lives beside it, not on it.** The drawing is a
   `checklist_items` row of type `drawing` in plan-service. Its document, preview and document
   version live in their own plan-service table, keyed by the item id and deleted with it. Item
   list and item get reads never carry the document or the preview. The document is read by a
   drawing-only read. The preview is read by a preview-only read, so a grid of drawings never
   loads a document.
3. **The Drawing board is gateway-local.** One row per account in its own api-gateway table, keyed
   by `user_id`, as ADR-0021 places client-only data. It is not a plan item and plan-service never
   sees it.
4. **One size cap, enforced at the edge.** A save body is capped at 2 MiB. The gateway raises
   those operations' body limit to the cap, and anything over it is refused with a stable code
   before any gRPC call. This keeps every drawing message under the 4 MiB gRPC default, so no
   service changes its message size options.
5. **Copying between the stores goes through the gateway, and is not atomic.** Saving the board
   into a plan creates (or updates) the plan drawing in plan-service first, then records the
   link on the board row. If the second write fails, the copy stands and the board is unlinked.
   That outcome is visible, and the user can repair it. No distributed transaction is built.

## Consequences

**Good**

- **Item reads stay the size they are.** Adding drawings to a plan adds one short row each to
  every list read, never a document.
- **The editor can evolve alone.** New shape types or fields ship as client changes, with no
  proto, migration or gateway change.
- **The grid's cost is bounded by previews.** A grid page fetches at most one small image per
  visible drawing.
- **No cross-service hop for the board.** The board's reads and autosaves are answered from the
  gateway's own database.

**Bad / accepted**

- **Servers can't tell a broken document from a good one.** Well-formed JSON that the editor
  can't read is stored anyway. The client has to handle an unreadable document, and does.
- **Two writes for one save-to-plan.** A failure between them leaves a copy that the board doesn't
  link to (Decision 5). Accepted over a saga for a single-user action that can be retried.
- **One more user-keyed table to purge on account deletion** in the gateway, the fan-out ADR-0021
  already accepts.
- **The 2 MiB cap is a product limit.** A very large drawing is refused rather than stored.

**Rejected**

- **The document on the item row** (a column or `description`). It would ride every list read.
- **JSONB storage.** Postgres normalizes JSONB (key order, whitespace, duplicate keys), so it would
  not return the document unchanged, and nothing queries inside it.
- **Server-side previews.** Rendering shapes on a server would make the format a server concern,
  against Decision 1. The client renders the preview at save time.
- **The board as a hidden plan or a plan item.** It belongs to no plan, and plan access
  (ADR-0015) has nothing to say about it.
- **Raising gRPC message limits.** That is unnecessary under the 2 MiB cap and would hide a
  missing edge check.

**Revisit when:** a server needs to understand shapes (search inside drawings, AI on drawings,
server-rendered exports), when drawings need more than 2 MiB (embedded images are out of scope
today), or when a second board per account appears.
