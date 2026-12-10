import { describe, it, expect } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { api, item as baseItem, order, renderTodo } from '@/test/todoHarness';

/**
 * FS-0009 R3, R4, R5, R8 — picking an item up and dropping it somewhere
 * else, in the list and in the blocks. Only the drags that prove what order
 * a drop writes are kept here; the rest is covered by the actions panel
 * (`Todo.reorder.test.tsx`).
 *
 * jsdom lays nothing out, so a drag has to be given a geometry to happen in
 * (see `layout` below) and is driven through dnd-kit's mouse sensor. The
 * *feel* of the drag — the lift, the gap, the settle — is not testable here
 * and is checked by hand.
 */

const { reorderChecklistItems } = api;
const item = (
  id: string,
  type: 'task' | 'note' | 'drawing' = 'task',
  parentId: string | null = null
) =>
  baseItem(id, { type, parentId });

const THREE = [item('A'), item('B'), item('C')];

// ---------------------------------------------------------------------------
// A geometry to drag in.
//
// Every rect jsdom reports is 0×0, so dnd-kit cannot tell one row from the
// next and every drop lands on the first thing it finds. Each draggable node
// is therefore given a slot of its own, in DOM order — which is the order the
// view renders and does not change mid-drag, since dnd-kit moves items with
// transforms rather than by re-ordering the DOM.
// ---------------------------------------------------------------------------

const SLOT = 40;

const grip = (description: string) =>
  screen.getByRole('button', { name: `Reorder ${description}` });

const slots = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-sortable-id]'));

function layout() {
  Element.prototype.getBoundingClientRect = function () {
    const index = slots().indexOf(this as HTMLElement);
    if (index === -1) {
      return new DOMRect(0, 0, 0, 0);
    }
    return new DOMRect(0, index * SLOT, 300, SLOT);
  };
}

// By the item's own grip, not by its text: a card contains every one of its
// steps' descriptions, so matching on text picks the card for a step.
const nodeOf = (description: string) =>
  grip(description).closest<HTMLElement>('[data-sortable-id]')!;

const centreOf = (node: HTMLElement) => slots().indexOf(node) * SLOT + SLOT / 2;

const settle = (ms = 32) =>
  act(async () => {
    // dnd-kit measures on an animation frame, which jsdom runs on a timer.
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

// A drag ends by swallowing the click that would otherwise follow it, and
// dnd-kit keeps that guard on the document for 50ms. Anything a test clicks
// straight after a drop has to outlast it.
const CLICK_GUARD = 60;

/** Pick `from` up by its grip and let it go over `to`'s slot. */
async function drag(from: string, to: string, options: { drop?: boolean } = {}) {
  const handle = grip(from);
  const start = centreOf(nodeOf(from));
  const end = centreOf(nodeOf(to));

  fireEvent.mouseDown(handle, { button: 0, clientX: 10, clientY: start });
  await settle();
  // Far enough to be a drag and not a click.
  fireEvent.mouseMove(document, { clientX: 10, clientY: start + 10 });
  await settle();
  fireEvent.mouseMove(document, { clientX: 10, clientY: end });
  await settle();
  if (options.drop === false) return;
  fireEvent.mouseUp(document);
  await settle(CLICK_GUARD);
}

async function renderView(
  which: 'list' | 'grid',
  items: { description: string }[]
) {
  const view = await renderTodo(items, { view: which });
  layout();
  return view;
}

const renderList = (items: { description: string }[] = THREE) =>
  renderView('list', items);

const renderGrid = (items: { description: string }[] = THREE) =>
  renderView('grid', items);

describe('Todo drag to reorder', () => {
  it('should drop a row into another row\'s place and send the whole set in that order', async () => {
    await renderList();
    expect(order()).toEqual(['item A', 'item B', 'item C']);

    await drag('item C', 'item A');

    expect(order()).toEqual(['item C', 'item A', 'item B']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['C', 'A', 'B'],
    });
  });

  it('should drop a card among the cards, and show it in the list (R4.1, R1.2)', async () => {
    await renderGrid();
    expect(document.querySelectorAll('[data-checklist-card]').length).toBe(3);

    await drag('item C', 'item A');

    expect(order()).toEqual(['item C', 'item A', 'item B']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['C', 'A', 'B'],
    });

    // The same order drawn the other way — the order is the item's, not the
    // view's (R1.1, R1.2).
    fireEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', {
        name: 'Checklist',
      }));
    expect(order()).toEqual(['item C', 'item A', 'item B']);
  });

  it('should carry the drawing after a card when the card is dropped (FS-KP5R3 G28)', async () => {
    await renderGrid([item('A'), item('S', 'drawing'), item('B'), item('C')]);
    expect(document.querySelectorAll('[data-checklist-card]').length).toBe(3);
    expect(document.querySelectorAll('[data-drawing-tile]').length).toBe(1);

    await drag('item C', 'item A');

    expect(order()).toEqual(['item C', 'item A', 'item S', 'item B']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['C', 'A', 'S', 'B'],
    });
  });

  it('should move only the drawing when a drawing is dropped on another (G28)', async () => {
    await renderGrid([item('A'), item('S', 'drawing'), item('B'), item('T', 'drawing')]);

    await drag('item S', 'item T');

    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['A', 'B', 'T', 'S'],
    });
  });

  it('should drag a step within its own card (R4.2)', async () => {
    await renderGrid([
      item('P'),
      item('P1', 'task', 'P'),
      item('P2', 'task', 'P'),
      item('P3', 'task', 'P'),
    ]);

    await drag('item P3', 'item P1');

    expect(order()).toEqual(['item P', 'item P3', 'item P1', 'item P2']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: 'P',
      ids: ['P3', 'P1', 'P2'],
    });
  });

  it('should drop a card that is let go over another card\'s steps (R4.1)', async () => {
    await renderGrid([
      item('P'),
      item('P1', 'task', 'P'),
      item('P2', 'task', 'P'),
      item('Q'),
    ]);

    await drag('item Q', 'item P1');

    expect(order()).toEqual(['item Q', 'item P', 'item P1', 'item P2']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['Q', 'P'],
    });
  });

  it('should take a top-level row\'s children with it (R3.2)', async () => {
    await renderList([
      item('A'),
      item('A1', 'task', 'A'),
      item('A2', 'task', 'A'),
      item('B'),
    ]);
    expect(order()).toEqual(['item A', 'item A1', 'item A2', 'item B']);

    await drag('item B', 'item A');

    // B is one of two top-level rows, so the set written is the two of them;
    // A1 and A2 are not named in it and still travel with A.
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['B', 'A'],
    });
    expect(order()).toEqual(['item B', 'item A', 'item A1', 'item A2']);
  });

  it('should refuse a drop that would change the item\'s parent (R5.1)', async () => {
    await renderList([
      item('P'),
      item('P1', 'task', 'P'),
      item('P2', 'task', 'P'),
      item('Q'),
      item('Q1', 'task', 'Q'),
      item('Q2', 'task', 'Q'),
    ]);
    const before = order();

    // P1 dropped on one of Q's children: a different family, so the drag
    // re-parents nothing, the row goes back, and no order is written.
    await drag('item P1', 'item Q1');

    expect(order()).toEqual(before);
    expect(reorderChecklistItems).not.toHaveBeenCalled();
  });

  it('should abandon the drag on Escape and leave the order alone (R3.5)', async () => {
    await renderList();

    // The same gesture that reorders in the first test, up to the drop.
    await drag('item C', 'item A', { drop: false });
    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });
    await settle();
    fireEvent.mouseUp(document);
    await settle(CLICK_GUARD);

    expect(order()).toEqual(['item A', 'item B', 'item C']);
    expect(reorderChecklistItems).not.toHaveBeenCalled();
  });

  it('should leave the other pages\' order untouched (R8)', async () => {
    const many = Array.from({ length: 23 }, (_, i) =>
      item(`t${String(i + 1).padStart(2, '0')}`)
    );
    await renderList(many);

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    layout();
    expect(order()).toEqual(['item t21', 'item t22', 'item t23']);

    await drag('item t23', 'item t21');

    expect(order()).toEqual(['item t23', 'item t21', 'item t22']);
    // The whole set is written, and the first page's twenty are in it, in the
    // order they already had (R8.2).
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: [
        ...many.slice(0, 20).map((i) => i.id),
        't23',
        't21',
        't22',
      ],
    });
  });
});
