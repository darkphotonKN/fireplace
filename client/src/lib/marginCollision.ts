import type {
  ClientRect,
  Collision,
  CollisionDetection,
  DroppableContainer,
  DroppableContainers,
  KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { closestInSameSet } from './sortableCollision';

/**
 * Where a drawing dragged in the margin reading lands (FS-KP5R3 R210, R211, R213), and nothing
 * else: a card or a step dragged, and a drawing dragged in the narrow fold, are left to
 * `closestInSameSet` exactly as before.
 *
 * In the margin reading each row (its card and its margin) is one drop target, and the drop
 * lands at a slot in it. Weighing tiles against tiles with `closestCenter`, as the fold does,
 * lets a tile in a neighbouring row win over the row under the pointer, and never lets the card
 * the user aims at take the drop at all.
 */

/** The drag set every drawing tile belongs to, in the margin and in the fold (G28). */
export const MARGIN_SET = 'plan-margin';

const ROW_PREFIX = 'margin-row:';
const CELL_PREFIX = 'margin-cell:';

/** A margin row as a drop target: the row's item (`null` for the lead row) and its tiles, in order. */
export interface MarginRowTarget {
  key: string;
  head: string | null;
  tiles: readonly string[];
}

/** Where a drop lands: row `row`'s margin at `slot`, counted among its tiles other than the one dragged. */
export interface MarginLanding {
  /** The row's droppable id. */
  row: string;
  head: string | null;
  slot: number;
}

/**
 * The two droppables a margin row registers: the whole row (card and margin), which is the
 * target, and its margin cell, which tells the margin from the card. Their rects are kept from
 * the drag's start, so an open slot that grows a row never moves the targets under the pointer.
 */
export function marginRowDroppable(row: MarginRowTarget) {
  return {
    id: `${ROW_PREFIX}${row.key}`,
    data: { marginRow: row },
    cellId: `${CELL_PREFIX}${row.key}`,
    cellData: { marginCellOf: `${ROW_PREFIX}${row.key}` },
  };
}

const rowOf = (c: DroppableContainer): MarginRowTarget | undefined => c.data.current?.marginRow;
const isMarginTarget = (c: DroppableContainer) => !!rowOf(c) || !!c.data.current?.marginCellOf;

/**
 * Whether `id` is a drawing's tile: one of the margin set's items. Not merely in its context:
 * ChecklistGrid draws the cards inside the tiles' SortableContext, so a card reports the margin
 * set as its container too, with no index in it.
 */
export function isDrawingTile(
  id: DroppableContainer['id'],
  data: { current?: Record<string, unknown> | null } | undefined
): boolean {
  const sortable = data?.current?.sortable as { containerId?: unknown; items?: unknown[] } | undefined;
  return sortable?.containerId === MARGIN_SET && !!sortable.items?.includes(id);
}

const centreY = (r: ClientRect) => r.top + r.height / 2;

/** How far `y` is from `r`'s top-to-bottom span, 0 inside it. */
const verticalGap = (r: ClientRect, y: number) => Math.max(r.top - y, 0, y - r.bottom);

/** How far a point is from `r`, 0 inside it. */
const gapTo = (r: ClientRect, x: number, y: number) =>
  Math.hypot(Math.max(r.left - x, 0, x - r.right), verticalGap(r, y));

export const marginCollision: CollisionDetection = (args) => {
  const { active, collisionRect, droppableRects, droppableContainers, pointerCoordinates } = args;
  const rows = droppableContainers.flatMap((c) => {
    const rect = rowOf(c) && droppableRects.get(c.id);
    return rect ? [{ container: c, row: rowOf(c)!, rect }] : [];
  });
  if (!isDrawingTile(active.id, active.data) || rows.length === 0) return closestInSameSet(args);

  const x = pointerCoordinates?.x ?? collisionRect.left + collisionRect.width / 2;
  const y = pointerCoordinates?.y ?? centreY(collisionRect);

  // A pointer outside the margin reading's box has no target (R210). The keyboard has no
  // pointer to leave it with: its target is the row nearest the overlay's centre (R213).
  if (pointerCoordinates) {
    const outside =
      x < Math.min(...rows.map((r) => r.rect.left)) ||
      x > Math.max(...rows.map((r) => r.rect.right)) ||
      y < Math.min(...rows.map((r) => r.rect.top)) ||
      y > Math.max(...rows.map((r) => r.rect.bottom));
    if (outside) return [];
  }
  const distance = (r: ClientRect) => (pointerCoordinates ? verticalGap(r, y) : gapTo(r, x, y));
  const target = rows.reduce((best, r) => (distance(r.rect) < distance(best.rect) ? r : best));

  // Over the card the drawing goes last; over the margin, before the first tile whose centre is
  // below the point (R211). The lead row has no card.
  const others = target.row.tiles.filter((id) => id !== active.id);
  const cell = droppableContainers.find((c) => c.data.current?.marginCellOf === target.container.id);
  const cellRect = cell && droppableRects.get(cell.id);
  const overCard = target.row.head !== null && (!cellRect || x < cellRect.left);
  const below = others.findIndex((id) => {
    const r = droppableRects.get(id);
    return !!r && centreY(r) > y;
  });
  const slot = overCard || below === -1 ? others.length : below;

  const landing: MarginLanding = { row: String(target.container.id), head: target.row.head, slot };
  return [{ id: target.container.id, data: { droppableContainer: target.container, value: distance(target.rect), landing } }];
};

/** The landing a margin drop resolved to, or null for every other drop. */
export function marginLandingOf(collisions: readonly Collision[] | null | undefined): MarginLanding | null {
  return (collisions?.[0]?.data?.landing as MarginLanding | undefined) ?? null;
}

/**
 * `containers` with only what `keep` keeps, still a `DroppableContainers` map.
 *
 * Coupled to @dnd-kit/core's internals (6.3.1): the map is its unexported DroppableContainersMap
 * (a Map with `toArray`, `getEnabled`, `getNodeFor`), rebuilt here through its constructor taking
 * Map entries, as the core itself does. An upgrade that changes that class breaks the keyboard's
 * stops; `marginKeyboardCoordinates`' tests run against the core's own map to catch it.
 */
function narrowed(containers: DroppableContainers, keep: (c: DroppableContainer) => boolean): DroppableContainers {
  type Entry = [DroppableContainer['id'], DroppableContainer];
  const Containers = containers.constructor as new (entries: Entry[]) => DroppableContainers;
  return new Containers([...containers.entries()].filter((e): e is Entry => !!e[1] && keep(e[1])));
}

/**
 * The arrow keys' next stop (R213). A drawing in the margin reading steps among the rows and the
 * other tiles; every other drag steps as `sortableKeyboardCoordinates` always has, the margin's
 * rows never among its stops.
 */
export const marginKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { context } = args;
  const containers = context.droppableContainers;
  const { active } = context;
  const tileInMargin = !!active && isDrawingTile(active.id, active.data) && containers.toArray().some((c) => !!rowOf(c));
  const keep = tileInMargin
    ? (c: DroppableContainer) => !!rowOf(c) || isDrawingTile(c.id, c.data)
    : (c: DroppableContainer) => !isMarginTarget(c);
  return sortableKeyboardCoordinates(event, {
    ...args,
    context: { ...context, droppableContainers: narrowed(containers, keep) },
  });
};
