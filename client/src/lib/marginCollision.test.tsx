import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import {
  DndContext,
  useDndContext,
  useDroppable,
  type ClientRect,
  type Collision,
  type CollisionDetection,
  type DroppableContainer,
  type DroppableContainers,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import {
  MARGIN_SET,
  marginCollision,
  marginKeyboardCoordinates,
  marginLandingOf,
  marginRowDroppable,
} from './marginCollision';

/**
 * Where a drawing dragged in the margin reading lands (FS-KP5R3 R210, R211, R213): a row, card and
 * margin together, and a slot in it. Two rows 200px tall with 20px between: M1 beside tiles T1
 * and T2, M2 beside T3. Cards span x 0–452, margins x 470–700; tiles are 80px tall, 90px apart.
 */

const rect = (left: number, top: number, width: number, height: number): ClientRect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
});

const container = (id: string, data: Record<string, unknown>): DroppableContainer =>
  ({ id, key: id, data: { current: data }, disabled: false, node: { current: null }, rect: { current: null } }) as DroppableContainer;

const TILES = ['T1', 'T2', 'T3'];
const tile = (id: string) => container(id, { sortable: { containerId: MARGIN_SET, index: TILES.indexOf(id), items: TILES } });
// A card sits inside the tiles' SortableContext in ChecklistGrid, so it reports their set but is
// not one of its items.
const card = (id: string) => container(id, { sortable: { containerId: MARGIN_SET, index: -1, items: TILES } });

const rows = [
  marginRowDroppable({ key: 'M1', head: 'M1', tiles: ['T1', 'T2'] }),
  marginRowDroppable({ key: 'M2', head: 'M2', tiles: ['T3'] }),
];

const containers: DroppableContainer[] = [
  ...rows.flatMap((r) => [container(r.id, r.data), container(r.cellId, r.cellData)]),
  tile('T1'),
  tile('T2'),
  tile('T3'),
  card('card-M1'),
];

const droppableRects = new Map([
  [rows[0].id, rect(0, 0, 700, 200)],
  [rows[0].cellId, rect(470, 0, 230, 200)],
  [rows[1].id, rect(0, 220, 700, 200)],
  [rows[1].cellId, rect(470, 220, 230, 200)],
  ['T1', rect(470, 0, 230, 80)],
  ['T2', rect(470, 90, 230, 80)],
  ['T3', rect(470, 220, 230, 80)],
  ['card-M1', rect(0, 0, 452, 200)],
]);

type Args = Parameters<CollisionDetection>[0];

const run = (
  active: string,
  pointer: { x: number; y: number } | null,
  options: { collisionRect?: ClientRect; only?: DroppableContainer[] } = {}
): Collision[] =>
  marginCollision({
    active: { id: active, data: containers.find((c) => c.id === active)?.data ?? card(active).data, rect: { current: { initial: null, translated: null } } },
    collisionRect: options.collisionRect ?? rect((pointer?.x ?? 0) - 115, (pointer?.y ?? 0) - 40, 230, 80),
    droppableRects,
    droppableContainers: options.only ?? containers,
    pointerCoordinates: pointer,
  } as unknown as Args);

const landing = (...args: Parameters<typeof run>) => marginLandingOf(run(...args));

describe('marginCollision', () => {
  it("should land a drawing over a row's card last in that row", () => {
    expect(landing('T1', { x: 200, y: 300 })).toEqual({ row: rows[1].id, head: 'M2', slot: 1 });
    // Its own row counts the others only: last beside M1 is after T2.
    expect(landing('T1', { x: 200, y: 20 })).toEqual({ row: rows[0].id, head: 'M1', slot: 1 });
  });

  it("should land a drawing over a row's margin before the first tile whose centre is below the pointer", () => {
    expect(landing('T3', { x: 600, y: 10 })).toEqual({ row: rows[0].id, head: 'M1', slot: 0 });
    expect(landing('T3', { x: 600, y: 60 })).toEqual({ row: rows[0].id, head: 'M1', slot: 1 });
    expect(landing('T3', { x: 600, y: 190 })).toEqual({ row: rows[0].id, head: 'M1', slot: 2 });
    expect(landing('T1', { x: 600, y: 400 })).toEqual({ row: rows[1].id, head: 'M2', slot: 1 });
  });

  it('should keep the nearer row between two rows, and none outside the margin reading', () => {
    expect(landing('T3', { x: 200, y: 205 })?.head).toBe('M1');
    expect(landing('T1', { x: 200, y: 216 })?.head).toBe('M2');
    expect(run('T1', { x: 200, y: 470 })).toEqual([]);
    expect(run('T1', { x: 750, y: 100 })).toEqual([]);
  });

  it("should stand the overlay's centre in for the pointer on the keyboard, outside the box included", () => {
    expect(landing('T1', null, { collisionRect: rect(470, 210, 230, 80) })).toEqual({ row: rows[1].id, head: 'M2', slot: 0 });
    expect(landing('T3', null, { collisionRect: rect(0, -200, 230, 80) })?.head).toBe('M1');
  });

  it('should leave every other drag, and a margin set with no rows (the fold), to closestInSameSet', () => {
    const cardDrag = run('card-M2', { x: 200, y: 20 });
    expect(cardDrag[0].id).toBe('card-M1');
    expect(marginLandingOf(cardDrag)).toBeNull();
    const fold = run('T1', { x: 585, y: 260 }, { only: [tile('T1'), tile('T2'), tile('T3')] });
    expect(fold[0].id).not.toMatch(/^margin-/);
    expect(marginLandingOf(fold)).toBeNull();
  });
});

/**
 * The arrow keys' stops (R213), against the droppables map dnd-kit itself builds: the narrowing
 * rebuilds that map through its constructor (an @dnd-kit/core internal), so a version that
 * changes it fails here rather than in the browser.
 */
describe('marginKeyboardCoordinates', () => {
  function Droppable({ container }: { container: DroppableContainer }) {
    const { setNodeRef } = useDroppable({ id: container.id, data: container.data.current ?? undefined });
    return <div ref={setNodeRef} />;
  }

  /** dnd-kit's own map of `containers`, registered by real droppables. */
  function registered(all: DroppableContainer[]): DroppableContainers {
    let map: DroppableContainers | undefined;
    function Probe() {
      map = useDndContext().droppableContainers;
      return null;
    }
    render(
      <DndContext>
        {all.map((c) => (
          <Droppable key={c.id} container={c} />
        ))}
        <Probe />
      </DndContext>
    );
    return map!;
  }

  const down = (active: string, from: ClientRect, all: DroppableContainer[], rects: Map<string, ClientRect>) => {
    const droppableContainers = registered(all);
    const event = new KeyboardEvent('keydown', { code: 'ArrowDown' });
    const args = {
      active,
      currentCoordinates: { x: from.left, y: from.top },
      context: {
        active: { id: active, data: droppableContainers.get(active)!.data, rect: { current: { initial: from, translated: from } } },
        collisionRect: from,
        droppableRects: rects,
        droppableContainers,
        over: null,
        scrollableAncestors: [],
      },
    } as unknown as Parameters<KeyboardCoordinateGetter>[1];
    return marginKeyboardCoordinates(event, args);
  };

  it("should step a drawing among the rows and tiles only, past a nearer card or margin cell", () => {
    // Just under T2 lie M1's card and margin cell (stand-ins: any droppable that isn't a row or a
    // tile), nearer than T3 and M2's row.
    const rects = new Map(droppableRects);
    rects.set('card-M1', rect(470, 175, 230, 30));
    rects.set(rows[0].cellId, rect(470, 172, 230, 30));
    expect(down('T2', droppableRects.get('T2')!, containers, rects)).toEqual({ x: 470, y: 220 });
  });

  it("should step a card among the cards, never onto a margin row", () => {
    const cards = [card('card-M1'), card('card-M2')];
    const rects = new Map(droppableRects);
    rects.set('card-M2', rect(0, 300, 452, 200));
    // M2's row starts higher than its card here, so it would be the nearer stop.
    rects.set(rows[1].id, rect(0, 210, 700, 200));
    const all = [...containers.filter((c) => c.id !== 'card-M1'), ...cards];
    expect(down('card-M1', rect(0, 0, 452, 200), all, rects)).toEqual({ x: 0, y: 300 });
  });
});
