import { describe, it, expect } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import {
  api,
  item as baseItem,
  chooseAction as move,
  order,
  renderTodo,
  toast,
  typeFilter,
} from '@/test/todoHarness';

/**
 * FS-0009 R1, R6, R7.2, R9 — moving an item one place from the actions panel.
 *
 * The panel is shared by both views, so these exercise the whole client write
 * path once: the order the request carries, the order the screen shows before
 * the request answers, and what is left behind when it fails.
 */

const { reorderChecklistItems } = api;
const item = (
  id: string,
  type: 'task' | 'note' | 'drawing' = 'task',
  parentId: string | null = null
) =>
  baseItem(id, { type, parentId });

const THREE = [item('A'), item('B'), item('C')];

const renderList = (items: unknown[] = THREE) => renderTodo(items, { view: 'list' });

describe('Todo reorder from the actions panel', () => {
  it('should move an item down and send the whole set in its new order', async () => {
    await renderList();
    expect(order()).toEqual(['item A', 'item B', 'item C']);

    move('item A', 'Move down');

    expect(order()).toEqual(['item B', 'item A', 'item C']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['B', 'A', 'C'],
    });
  });

  it('should send the tasks the Notes filter hides, in their existing places (R7.2)', async () => {
    // Interleaved so a set computed from the visible rows alone would both
    // drop the tasks and reorder what is left against the wrong neighbours.
    await renderList([
      item('T1'),
      item('N1', 'note'),
      item('T2'),
      item('N2', 'note'),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(order()).toEqual(['item N1', 'item N2']);

    move('item N1', 'Move down');

    // The whole set, with T1 and T2 still first and third.
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['T1', 'N2', 'T2', 'N1'],
    });
    // Read over the two notes on screen, not the four in the set.
    expect(screen.getByTestId('move-live').textContent).toBe(
      'item N1 moved to position 2 of 2'
    );
  });

  it('should carry the drawings that follow a row when it moves (FS-KP5R3 G28)', async () => {
    // A drawing sits beside the item before it, so a row moves with it: the
    // whole set is still sent, the drawing in its new place.
    await renderList([item('A'), item('S', 'drawing'), item('B'), item('N', 'note')]);
    expect(order()).toEqual(['item A', 'item S', 'item B', 'item N']);

    move('item A', 'Move down');

    expect(order()).toEqual(['item B', 'item A', 'item S', 'item N']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['B', 'A', 'S', 'N'],
    });
    // Counted among the rows, not the drawings riding with them.
    expect(screen.getByTestId('move-live').textContent).toBe('item A moved to position 2 of 3');
  });

  it('should move a drawing alone, one place in the top-level order, into the next row (G28)', async () => {
    await renderList([item('A'), item('S', 'drawing'), item('B')]);

    move('item S', 'Move down');

    expect(order()).toEqual(['item A', 'item B', 'item S']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['A', 'B', 'S'],
    });
    // It now sits beside B: read out as the re-clip, not a position (FS-KP5R3 R213).
    expect(screen.getByTestId('move-live').textContent).toBe('Clipped item S to item B');
  });

  it('should move a drawing under the Drawings filter without trading rows with another drawing (G28)', async () => {
    // A swap among the drawings shown would send M1, D2, N1, D1: D2 would leave N1 for M1.
    await renderList([item('M1'), item('D1', 'drawing'), item('N1', 'note'), item('D2', 'drawing')]);
    fireEvent.click(typeFilter('Drawings 2'));

    move('item D1', 'Move down');

    expect(order()).toEqual(['item D2', 'item D1']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M1', 'N1', 'D2', 'D1'],
    });
  });

  it('should send the drawings the Checklist filter hides, still riding with their rows (R57)', async () => {
    await renderList([item('A'), item('S', 'drawing'), item('B')]);
    fireEvent.click(typeFilter('Checklist'));
    expect(order()).toEqual(['item A', 'item B']);

    move('item A', 'Move down');

    expect(order()).toEqual(['item B', 'item A']);
    expect(reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['B', 'A', 'S'],
    });
    expect(screen.getByTestId('move-live').textContent).toBe('item A moved to position 2 of 2');
  });

  it('should put the order back and say so when the save fails (R9.2)', async () => {
    reorderChecklistItems.mockRejectedValue(new Error('nope'));
    await renderList();

    move('item A', 'Move down');
    // Shown first, taken back after (R9.1).
    expect(order()).toEqual(['item B', 'item A', 'item C']);

    await waitFor(() =>
      expect(order()).toEqual(['item A', 'item B', 'item C'])
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: expect.stringMatching(/move/i) })
    );
  });

  it('should put a drawing back with no clip toast or highlight when its re-clip fails (FS-KP5R3 R216)', async () => {
    reorderChecklistItems.mockRejectedValue(new Error('nope'));
    await renderList([item('A'), item('S', 'drawing'), item('B')]);

    move('item S', 'Move down');

    await waitFor(() => expect(order()).toEqual(['item A', 'item S', 'item B']));
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Could not move that item' }));
    expect(screen.getByText('item S').closest('li')).not.toHaveClass('ring-2');
    expect(screen.getByTestId('move-live').textContent).toBe('');
  });

  it('should take its order from the server on a remount, not from what it did last (R1.1)', async () => {
    const first = await renderList();
    move('item A', 'Move down');
    expect(order()).toEqual(['item B', 'item A', 'item C']);
    first.unmount();

    // The server is the only thing that says what the order is: it answers
    // with C first, and that is what comes back up, not the local swap.
    await renderList([item('C'), item('B'), item('A')]);

    expect(order()).toEqual(['item C', 'item B', 'item A']);
  });
});
