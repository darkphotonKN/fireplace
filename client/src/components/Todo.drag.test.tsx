import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { api, item as baseItem, order, renderTodo, setItemAreaWidth, toast } from '@/test/todoHarness';
import { mockMatchMedia } from '@/test/motion';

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

  it.each([
    ['narrow fold', 'grid'],
    ['list', 'list'],
  ] as const)(
    'should say a drawing dropped into another row in the %s is clipped there (FS-KP5R3 R215)',
    async (_, which) => {
      await renderView(which, [item('A'), item('S', 'drawing'), item('B'), item('T', 'drawing')]);
      expect(document.querySelector('[data-plan-margin]')).toBeNull();

      await drag('item S', 'item T');

      expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', expect.objectContaining({ ids: ['A', 'B', 'T', 'S'] }));
      expect(toast).toHaveBeenCalledWith({ title: 'Clipped item S to item B' });
    }
  );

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

// ---------------------------------------------------------------------------
// The margin reading (FS-KP5R3 §Change: Margin drags that land, R210–R214).
//
// A geometry for the notebook page: each row 200px tall with 20px between,
// its card in the plan column (x 0–452) and its margin beside it (x 470–700),
// each tile 80px tall, 90px apart from the top of its margin.
// ---------------------------------------------------------------------------

const ROW = 200;
const ROW_GAP = 20;
const CARD_X = 200;
const MARGIN_X = 585;

const marginRowIndex = (el: Element) =>
  Array.from(document.querySelectorAll('[data-margin-row]')).indexOf(el);

function marginLayout() {
  Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
    // The drag overlay: where it was put, before its transform.
    if (this.style?.position === 'fixed') {
      const px = (v: string) => Number.parseFloat(v) || 0;
      return new DOMRect(px(this.style.left), px(this.style.top), px(this.style.width), px(this.style.height));
    }
    const row = this.closest('[data-margin-row]');
    if (!row) return new DOMRect(0, 0, 0, 0);
    const top = marginRowIndex(row) * (ROW + ROW_GAP);
    if (this.hasAttribute('data-margin-row')) return new DOMRect(0, top, 700, ROW);
    if (this.hasAttribute('data-margin-cell')) return new DOMRect(470, top, 230, ROW);
    if (this.hasAttribute('data-drawing-tile')) {
      const tiles = Array.from(row.querySelectorAll('[data-drawing-tile]'));
      return new DOMRect(470, top + tiles.indexOf(this) * 90, 230, 80);
    }
    if (this.hasAttribute('data-checklist-card')) return new DOMRect(0, top, 452, ROW);
    return new DOMRect(0, 0, 0, 0);
  };
}

const rowTop = (head: string) =>
  marginRowIndex(document.querySelector(`[data-margin-row="${head}"]`)!) * (ROW + ROW_GAP);

const tileCentre = (id: string) => {
  const tile = document.querySelector(`[data-drawing-tile="${id}"]`)!;
  const r = tile.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** Pick drawing `id` up by its grip and move to `to`, then let go unless told not to. */
const dragTile = (id: string, to: { x: number; y: number }, options: { drop?: boolean } = {}) =>
  dragFrom(`item ${id}`, tileCentre(id), to, options);

async function dragFrom(
  label: string,
  from: { x: number; y: number },
  to: { x: number; y: number },
  options: { drop?: boolean } = {}
) {
  fireEvent.mouseDown(grip(label), { button: 0, clientX: from.x, clientY: from.y });
  await settle();
  fireEvent.mouseMove(document, { clientX: from.x, clientY: from.y + 10 });
  await settle();
  fireEvent.mouseMove(document, { clientX: to.x, clientY: to.y });
  await settle();
  if (options.drop === false) return;
  fireEvent.mouseUp(document, { clientX: to.x, clientY: to.y });
  await settle(CLICK_GUARD);
}

// M1 beside D1; M2 beside D2 and D3; M3 with an empty margin.
const NOTEBOOK = () => [
  item('M1'),
  item('D1', 'drawing'),
  item('M2'),
  item('D2', 'drawing'),
  item('D3', 'drawing'),
  item('M3'),
];

async function renderMargin(items = NOTEBOOK()) {
  setItemAreaWidth(1000, 800);
  const view = await renderTodo(items, { view: 'grid' });
  expect(document.querySelector('[data-plan-margin]')).not.toBeNull();
  marginLayout();
  return view;
}

describe('dragging a drawing in the margin reading', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("should land a drawing let go over another row's card last in that row's margin (R210, R211)", async () => {
    await renderMargin();

    await dragTile('D1', { x: CARD_X, y: rowTop('M2') + 150 });

    expect(reorderChecklistItems).toHaveBeenCalledTimes(1);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M1', 'M2', 'D2', 'D3', 'D1', 'M3'],
    });
    // Saved, so it says where it went (R215).
    expect(toast).toHaveBeenCalledWith({ title: 'Clipped item D1 to item M2' });
  });

  it("should land a drawing let go over a row's margin at the slot, and first in an empty margin (R211)", async () => {
    await renderMargin();

    // Between D2's centre (40px down M2's margin) and D3's (130px).
    await dragTile('D1', { x: MARGIN_X, y: rowTop('M2') + 100 });
    expect(reorderChecklistItems).toHaveBeenLastCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M1', 'M2', 'D2', 'D1', 'D3', 'M3'],
    });

    await dragTile('D3', { x: MARGIN_X, y: rowTop('M3') + 150 });
    expect(reorderChecklistItems).toHaveBeenLastCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M1', 'M2', 'D2', 'D1', 'M3', 'D3'],
    });
  });

  it('should light the target row, open a slot there and caption the overlay, moving no tile in another row (R212)', async () => {
    await renderMargin();
    const lit = () =>
      Array.from(document.querySelectorAll('[data-drop-target]')).map((r) => r.getAttribute('data-margin-row'));
    const slotIn = (head: string) =>
      Array.from(document.querySelector(`[data-margin-row="${head}"] [data-margin-cell]`)!.children).map(
        (el) => el.getAttribute('data-drawing-tile') ?? (el.hasAttribute('data-margin-slot') ? 'slot' : '?')
      );

    // Over M2's margin, above D3's centre: the slot opens between D2 and D3.
    await dragTile('D1', { x: MARGIN_X, y: rowTop('M2') + 100 }, { drop: false });
    expect(lit()).toEqual(['M2']);
    expect(slotIn('M2')).toEqual(['D2', 'slot', 'D3']);
    expect(document.querySelectorAll('[data-margin-slot]')).toHaveLength(1);
    const overlay = document.querySelector('[data-drag-overlay]') as HTMLElement;
    expect(within(overlay).getByText('beside item M2')).toBeInTheDocument();
    expect(overlay.querySelector('[data-drawing-copy="D1"]')).not.toBeNull();
    // The original stays faded in its place; nothing else is pushed about.
    const original = document.querySelector('[data-drawing-tile="D1"]') as HTMLElement;
    expect(original.style.opacity).toBe('0.4');
    for (const tile of document.querySelectorAll<HTMLElement>('[data-drawing-tile]')) {
      expect(tile.style.transform).toBe('');
    }

    // In the gap just below M2, M2 stays lit; past the bottom of the page nothing is.
    fireEvent.mouseMove(document, { clientX: CARD_X, clientY: rowTop('M2') + ROW + 6 });
    await settle();
    expect(lit()).toEqual(['M2']);
    expect(slotIn('M2')).toEqual(['D2', 'D3', 'slot']);
    fireEvent.mouseMove(document, { clientX: CARD_X, clientY: rowTop('M3') + ROW + 50 });
    await settle();
    expect(lit()).toEqual([]);
    expect(document.querySelector('[data-margin-slot]')).toBeNull();

    // Let go there: nothing is sent.
    fireEvent.mouseUp(document);
    await settle(CLICK_GUARD);
    expect(reorderChecklistItems).not.toHaveBeenCalled();
  });

  it("should send nothing for a release on its own place, or on its own row's card when already last (R211)", async () => {
    await renderMargin();

    await dragTile('D3', tileCentre('D3'));
    await dragTile('D3', { x: CARD_X, y: rowTop('M2') + 100 });
    expect(reorderChecklistItems).not.toHaveBeenCalled();
  });

  it('should keep card drags as they were: no overlay, and the card carries its drawings (R210)', async () => {
    await renderMargin();

    await dragFrom('item M3', { x: CARD_X, y: rowTop('M3') + 100 }, { x: CARD_X, y: rowTop('M1') + 100 }, { drop: false });
    expect(document.querySelector('[data-drag-overlay]')).toBeNull();
    expect(document.querySelector('[data-drop-target]')).toBeNull();
    fireEvent.mouseUp(document);
    await settle(CLICK_GUARD);

    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M3', 'M1', 'D1', 'M2', 'D2', 'D3'],
    });
  });

  describe('the settle on drop, and reduced motion (R212, R214)', () => {
    const realMatchMedia = window.matchMedia;
    // A settle is dnd-kit animating the overlay home. jsdom has no Web Animations, and computes
    // no matrix for the overlay's transform, which dnd-kit reads to start one: given both here.
    let animate: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      animate = vi.fn(() => ({
        set onfinish(done: () => void) {
          setTimeout(done, 0);
        },
      }));
      Element.prototype.animate = animate as unknown as Element['animate'];
      const computed = window.getComputedStyle.bind(window);
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
        const style = computed(el, pseudo);
        const moved = /^translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec((el as HTMLElement).style?.transform ?? '');
        if ((el as HTMLElement).style?.position !== 'fixed' || !moved) return style;
        return new Proxy(style, {
          get: (target, key) => {
            if (key === 'transform') return `matrix(1, 0, 0, 1, ${moved[1]}, ${moved[2]})`;
            const value = Reflect.get(target, key);
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      });
    });
    afterEach(() => {
      delete (Element.prototype as Partial<Element>).animate;
      window.matchMedia = realMatchMedia;
    });

    it('should settle the overlay into place on drop', async () => {
      mockMatchMedia({ reducedMotion: false });
      await renderMargin();

      await dragTile('D1', { x: CARD_X, y: rowTop('M2') + 150 });

      expect(animate).toHaveBeenCalled();
    });

    it('should drop with no settle under reduced motion, the re-clip ring steady', async () => {
      mockMatchMedia({ reducedMotion: true });
      await renderMargin();

      await dragTile('D1', { x: CARD_X, y: rowTop('M2') + 150 });

      expect(reorderChecklistItems).toHaveBeenCalledTimes(1);
      expect(animate).not.toHaveBeenCalled();
      expect(document.querySelector('[data-drag-overlay]')).toBeNull();
      // The highlight still shows, with no fade in or out (the tile's transition is off).
      const tile = document.querySelector('[data-drawing-tile="D1"]');
      expect(tile).toHaveAttribute('data-highlighted', 'true');
      expect(tile).toHaveClass('ring-2', 'motion-reduce:transition-none');
    });
  });

  it('should move a drawing to another row from the keyboard, and Escape should send nothing (R213)', async () => {
    await renderMargin();
    const key = (target: Element | Document, code: string) => {
      fireEvent.keyDown(target, { key: code === 'Space' ? ' ' : code, code });
      return settle();
    };

    grip('item D1').focus();
    await key(grip('item D1'), 'Space');
    await key(document, 'ArrowDown');
    expect(document.querySelector('[data-drop-target]')?.getAttribute('data-margin-row')).toBe('M2');
    await key(document, 'Escape');
    expect(reorderChecklistItems).not.toHaveBeenCalled();
    expect(document.querySelector('[data-drop-target]')).toBeNull();

    grip('item D1').focus();
    await key(grip('item D1'), 'Space');
    await key(document, 'ArrowDown');
    await key(document, 'Space');
    await settle(CLICK_GUARD);
    const sent = reorderChecklistItems.mock.calls[0]?.[1] as { ids: string[] } | undefined;
    // D1 is now beside M2, wherever in its margin the stop put it.
    expect(sent?.ids.indexOf('D1')).toBeGreaterThan(sent?.ids.indexOf('M2') ?? Infinity);
    expect(sent?.ids.indexOf('D1')).toBeLessThan(sent?.ids.indexOf('M3') ?? -Infinity);
  });
});
