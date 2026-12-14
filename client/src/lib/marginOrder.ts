import type { ChecklistItem } from '@/services/api';
import { marginRows } from './margin';
import { siblingsOf, type MoveDirection } from './reorder';

/**
 * The plan's order as rows (FS-KP5R3 G25, G28): each non-drawing item with the drawings that
 * follow it, and the lead row of drawings with nothing before them. A row is how the margin
 * reading draws the plan, how pages count it (G27) and how a milestone or note moves: with its
 * drawings, so they stay beside it. A drawing moves alone: only its own place changes.
 *
 * Pure, and over the WHOLE top-level set the client holds, as `lib/reorder` is: every order that
 * comes back is a permutation of the plan's top-level ids (FS-0009), hidden siblings included.
 */

/**
 * Groups (anything carrying an `item`) cut into rows, each row its head's group then its
 * drawings', the lead row first when it holds any. Pass top-level groups in plan order.
 */
export function planRows<G extends { item: ChecklistItem }>(groups: readonly G[]): G[][] {
  const byId = new Map(groups.map((g) => [g.item.id, g]));
  const rows = marginRows(groups.map((g) => g.item)).map((row) =>
    [...(row.item ? [row.item] : []), ...row.drawings].map((item) => byId.get(item.id)!)
  );
  // Only live top-level items make rows. Anything else passed in is never dropped from the
  // screen: each group is then its own row, as before drawings had a margin.
  return rows.reduce((n, r) => n + r.length, 0) === groups.length ? rows : groups.map((g) => [g]);
}

interface Row {
  /** The row's item, or null for the lead row. */
  head: string | null;
  ids: string[];
}

/** The top-level set as rows, or null if any item fell outside them (never sent short). */
function rowsOf(items: readonly ChecklistItem[]): Row[] | null {
  const top = items.filter((i) => !i.parentId);
  const rows = marginRows(top).map((row) => ({
    head: row.item?.id ?? null,
    ids: [...(row.item ? [row.item] : []), ...row.drawings].map((i) => i.id),
  }));
  return rows.reduce((n, r) => n + r.ids.length, 0) === top.length ? rows : null;
}

/** `movable` rows re-seated in `order` into the slots they hold; every other row stays put. */
function reseatRows(rows: Row[], movable: number[], order: number[]): string[] {
  const next = [...rows];
  movable.forEach((slot, i) => {
    next[slot] = rows[order[i]];
  });
  return next.flatMap((r) => r.ids);
}

/** The rows that can move: those with an item that `visible` shows (all when omitted). */
function movableRows(rows: Row[], visible?: ReadonlySet<string>): number[] {
  return rows.flatMap((r, i) => (r.head && (!visible || visible.has(r.head)) ? [i] : []));
}

/**
 * The whole top-level order after moving row `id` one place among the visible rows, with its
 * drawings, or null at an end. Hidden rows keep their slots, as `moveOneStep` keeps hidden siblings.
 */
export function moveRowStep(
  items: readonly ChecklistItem[],
  id: string,
  direction: MoveDirection,
  visible?: ReadonlySet<string>
): string[] | null {
  const rows = rowsOf(items);
  if (!rows) return null;
  const movable = movableRows(rows, visible);
  const from = movable.findIndex((slot) => rows[slot].head === id);
  const to = direction === 'down' ? from + 1 : from - 1;
  if (from === -1 || to < 0 || to >= movable.length) return null;
  const order = [...movable];
  [order[from], order[to]] = [order[to], order[from]];
  return reseatRows(rows, movable, order);
}

/**
 * The whole top-level order after dropping row `id` on `overId`'s row (an item, or one of the
 * drawings beside it), or null: the same row, the lead row, or nothing to land on.
 */
export function moveRowOnto(
  items: readonly ChecklistItem[],
  id: string,
  overId: string,
  visible?: ReadonlySet<string>
): string[] | null {
  const rows = rowsOf(items);
  if (!rows) return null;
  const movable = movableRows(rows, visible);
  const from = movable.findIndex((slot) => rows[slot].head === id);
  const to = movable.findIndex((slot) => rows[slot].ids.includes(overId));
  if (from === -1 || to === -1 || from === to) return null;
  const order = [...movable];
  order.splice(to, 0, ...order.splice(from, 1));
  return reseatRows(rows, movable, order);
}

/**
 * The whole top-level order with drawing `drawingId` at `slot` among row `headId`'s other drawings
 * (`null` for the lead row), counted from the top of its margin; a slot past the last is last.
 * Every other id keeps its place, so every other drawing keeps its neighbour (G28, R211). Null when
 * the order would not change, or the row or the drawing isn't among the top-level rows.
 */
export function placeAtSlot(
  items: readonly ChecklistItem[],
  drawingId: string,
  headId: string | null,
  slot: number
): string[] | null {
  const rows = rowsOf(items);
  const row = rows?.find((r) => r.head === headId);
  const isDrawing = rows?.some((r) => r.head !== drawingId && r.ids.includes(drawingId));
  if (!rows || !row || !isDrawing) return null;
  const beside = row.ids.filter((id) => id !== headId && id !== drawingId);
  const at = Math.max(0, Math.min(slot, beside.length));
  const next = rows.flatMap((r) => {
    const ids = r.ids.filter((id) => id !== drawingId);
    if (r !== row) return ids;
    const lead = headId === null ? 0 : 1;
    ids.splice(lead + at, 0, drawingId);
    return ids;
  });
  const before = rows.flatMap((r) => r.ids);
  return next.every((id, i) => id === before[i]) ? null : next;
}

/**
 * The whole top-level order with drawing `drawingId` last in row `headId`'s margin, after its last
 * drawing (a drop on the row's card, R211), or null when it is already there.
 */
export function placeLastInRow(
  items: readonly ChecklistItem[],
  drawingId: string,
  headId: string | null
): string[] | null {
  return placeAtSlot(items, drawingId, headId, Number.POSITIVE_INFINITY);
}

/**
 * The sibling set's order with `id` taken out and put back next to `targetId`: after it when the
 * target came later, before it when it came earlier. Nothing else moves, so every other drawing
 * keeps the item it is beside (G28). Null when either is missing or they are the same item.
 */
function placeBeside(items: readonly ChecklistItem[], id: string, targetId: string): string[] | null {
  const ids = siblingsOf([...items], id).map((s) => s.id);
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from === -1 || to === -1 || from === to) return null;
  const rest = ids.filter((s) => s !== id);
  rest.splice(rest.indexOf(targetId) + (to > from ? 1 : 0), 0, id);
  return rest;
}

/**
 * The whole set's order after stepping drawing `id` one place among what `visible` shows (every
 * sibling when omitted), or null at an end. It is put just past the next shown sibling rather
 * than swapped with it: under the Drawings filter a swap would trade two drawings' rows (G28).
 */
export function moveDrawingStep(
  items: readonly ChecklistItem[],
  id: string,
  direction: MoveDirection,
  visible?: ReadonlySet<string>
): string[] | null {
  const shown = siblingsOf([...items], id)
    .map((s) => s.id)
    .filter((s) => !visible || visible.has(s));
  const from = shown.indexOf(id);
  const target = shown[direction === 'down' ? from + 1 : from - 1];
  return from === -1 || target === undefined ? null : placeBeside(items, id, target);
}

/**
 * The whole set's order after dropping drawing `id` on sibling `overId`, landing where it was
 * dropped and moving nothing else (G28), or null for a drop on itself or outside its set.
 */
export function moveDrawingOnto(
  items: readonly ChecklistItem[],
  id: string,
  overId: string,
  visible?: ReadonlySet<string>
): string[] | null {
  if (visible && (!visible.has(id) || !visible.has(overId))) return null;
  return placeBeside(items, id, overId);
}
