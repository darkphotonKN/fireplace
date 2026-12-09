import { describe, it, expect } from 'vitest';
import { fireEvent, waitFor } from '@testing-library/react';
import { api, item as baseItem, railOf, renderTodo, rowOf } from '@/test/todoHarness';

/**
 * FS-0007 R1–R4: a Parent Item with visible children draws a guide rail that
 * its child rows continue.
 */

const { updateChecklistItem } = api;
const item = (id: string, type: 'task' | 'note', parentId?: string) =>
  baseItem(id, { type, parentId: parentId ?? null });

// A(task) ─ B(task), C(note); D(task) alone.
const ITEMS = [
  item('A', 'task'),
  item('B', 'task', 'A'),
  item('C', 'note', 'A'),
  item('D', 'task'),
];

const renderList = (items: unknown[] = ITEMS) => renderTodo(items, { view: 'list' });

describe('Todo guide rail', () => {
  it('should start a rail on a parent with children and continue it on each child', async () => {
    await renderList();
    expect(railOf('A')).toBe('parent');
    expect(railOf('B')).toBe('child');
    expect(railOf('C')).toBe('child');
  });
});

describe('Todo row Tab / Shift+Tab (regression)', () => {
  it('should nest a row under the top-level row above on Tab and join its rail', async () => {
    await renderList();
    fireEvent.keyDown(rowOf('D'), { key: 'Tab' });
    expect(updateChecklistItem).toHaveBeenCalledWith(
      'D',
      { parentId: 'A' },
      expect.anything(),
      'longterm'
    );
    await waitFor(() => expect(railOf('D')).toBe('child'));
  });

  it('should move a child to top level on Shift+Tab and take it off the rail', async () => {
    await renderList();
    fireEvent.keyDown(rowOf('B'), { key: 'Tab', shiftKey: true });
    expect(updateChecklistItem).toHaveBeenCalledWith(
      'B',
      { parentId: null },
      expect.anything(),
      'longterm'
    );
    await waitFor(() => expect(railOf('B')).toBeNull());
    expect(railOf('C')).toBe('child');
  });
});
