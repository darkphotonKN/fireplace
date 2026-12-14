import { itemName } from './noteText';

/**
 * The margin reading of a plan (FS-KP5R3 G25, D16 "margin sketches"): the plan is a notebook
 * page, each milestone or note a row in the wide column, and each drawing in the margin beside
 * the nearest live top-level item before it that isn't a drawing. Drawings with no such item
 * before them form the **lead row**, "at the top of the margin".
 *
 * Pure. Pass a plan's items in the server's order (its `sequence` order, as the items list
 * answers). Archived, nested (`parentId`) and daily items are skipped here, so the whole list
 * may be passed as read.
 *
 * Shared by the board's save flow (the clip note, the save dialog's mini-map, the toast) and the
 * plan's margin reading.
 */

/** The fields the margin reads. Structural, so the generated item type fits as it is. */
export interface MarginItem {
  id: string;
  type?: string;
  description: string;
  summary?: string | null;
  parentId?: string | null;
  archived?: boolean;
  scope?: string;
}

/** One row: a non-drawing item (`null` for the lead row) and the drawings that follow it. */
export interface MarginRow<T extends MarginItem = MarginItem> {
  item: T | null;
  drawings: T[];
}

/** Where a drawing sits: beside an item, or in the lead row. */
export type Neighbour<T extends MarginItem = MarginItem> = { kind: 'item'; item: T } | { kind: 'lead' };

const isLiveTopLevel = (item: MarginItem) =>
  !item.archived && !item.parentId && (item.scope === undefined || item.scope === 'longterm');

/** The plan's rows in order. The lead row comes first, and only when it holds a drawing. */
export function marginRows<T extends MarginItem>(items: readonly T[]): MarginRow<T>[] {
  const rows: MarginRow<T>[] = [];
  for (const item of items) {
    if (!isLiveTopLevel(item)) continue;
    if (item.type !== 'drawing') rows.push({ item, drawings: [] });
    else if (rows.length > 0) rows[rows.length - 1].drawings.push(item);
    else rows.push({ item: null, drawings: [item] });
  }
  return rows;
}

/** Where drawing `drawingId` sits, or `undefined` when it isn't among the plan's live drawings. */
export function neighbourOf<T extends MarginItem>(items: readonly T[], drawingId: string): Neighbour<T> | undefined {
  const row = marginRows(items).find((r) => r.drawings.some((d) => d.id === drawingId));
  if (!row) return undefined;
  return row.item ? { kind: 'item', item: row.item } : { kind: 'lead' };
}

/** How a sentence places a drawing: "beside ‹item›" (a note by its first line), or the lead row's words. */
export function besidePhrase(neighbour: Neighbour): string {
  return neighbour.kind === 'lead' ? 'at the top of the margin' : `beside ${itemName(neighbour.item)}`;
}

/**
 * What a move that re-clips a drawing says (FS-KP5R3 R215): "Clipped ‹drawing› to ‹card›" (a note
 * by its first line), or "Moved ‹drawing› to the top of the margin" for the lead row. The toast's
 * words and the move's announcement both, and a drawing made from a card says the same.
 */
export function clipToastWords(drawing: { description: string }, neighbour: Neighbour): string {
  return neighbour.kind === 'lead'
    ? `Moved ${drawing.description} to the top of the margin`
    : `Clipped ${drawing.description} to ${itemName(neighbour.item)}`;
}

const sameNeighbour = (a: Neighbour, b: Neighbour) =>
  a.kind === 'lead' ? b.kind === 'lead' : b.kind === 'item' && a.item.id === b.item.id;

/**
 * What moving drawing `drawingId` from order `before` to order `after` says (R215): the
 * `clipToastWords` of its new neighbour when the move changed it, or null when it didn't (a move
 * within its row, a row carrying its drawings) or `drawingId` is not a live drawing.
 */
export function reclipWords<T extends MarginItem>(
  before: readonly T[],
  after: readonly T[],
  drawingId: string
): string | null {
  const now = neighbourOf(after, drawingId);
  if (!now) return null;
  const was = neighbourOf(before, drawingId);
  if (was && sameNeighbour(was, now)) return null;
  return clipToastWords(after.find((i) => i.id === drawingId)!, now);
}

/** A drawing's spot in its plan (G32): the plan opens on its page, scrolled to it. */
export function drawingSpotHref(planId: string, itemId: string): string {
  return `/plan/${planId}#drawing-${itemId}`;
}
