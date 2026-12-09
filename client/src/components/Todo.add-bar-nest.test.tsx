import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import {
  addBarRail,
  addInput,
  api,
  item as baseItem,
  nestedUnder,
  railOf,
  renderTodo,
  rowOf,
} from '@/test/todoHarness';

/**
 * FS-0007 R8: Tab in the add bar nests it under the nearest top-level task
 * above; Enter then creates a child of that task. Shift+Tab returns to top level.
 */

const { createChecklistItem } = api;
const item = (id: string, type: 'task' | 'note', parentId?: string) =>
  baseItem(id, { type, parentId: parentId ?? null });

// A(task) ─ B(task); D(task) alone at the bottom.
const ITEMS = [item('A', 'task'), item('B', 'task', 'A'), item('D', 'task')];

async function renderList(items: unknown[] = ITEMS) {
  await renderTodo(items, { view: 'list' });
  const input = addInput();
  input.focus();
  return input;
}

describe('Todo add bar Tab to nest', () => {
  it('should nest under the trailing top-level task on Tab, keeping focus and text, and extend its rail', async () => {
    const input = await renderList();
    fireEvent.change(input, { target: { value: 'half typed' } });
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(nestedUnder()).toBe('D');
    expect(addInput().value).toBe('half typed');
    expect(document.activeElement).toBe(addInput());
    expect(addBarRail()).not.toBeNull();
    // A childless target starts a rail so the add bar has one to join.
    expect(railOf('D')).toBe('parent');
  });

  it('should create a child of the target on Enter and stay nested, empty and focused', async () => {
    createChecklistItem.mockImplementation(async () => item('E', 'note', 'A'));
    const input = await renderList([item('A', 'task'), item('B', 'task', 'A')]);
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.click(screen.getByRole('button', { name: 'Switch to adding a note' }));
    fireEvent.change(addInput(), { target: { value: 'item E' } });
    fireEvent.submit(addInput().closest('form')!);

    expect(createChecklistItem).toHaveBeenCalledWith('item E', 'plan-1', 'longterm', {
      type: 'note',
      parentId: 'A',
    });
    await screen.findByText('item E');
    // Appended as A's last child.
    const rows = Array.from(document.querySelectorAll('li')).map((li) => li.textContent);
    expect(rows.findIndex((t) => t?.includes('item E'))).toBe(rows.length - 1);
    expect(railOf('E')).toBe('child');

    await waitFor(() => expect(addInput().readOnly).toBe(false));
    expect(nestedUnder()).toBe('A');
    expect(addInput().value).toBe('');
    expect(document.activeElement).toBe(addInput());
  });

  it('should swallow Tab and stay at top level with focus given a list of only notes', async () => {
    const input = await renderList([item('N', 'note'), item('M', 'note')]);
    fireEvent.change(input, { target: { value: 'kept' } });
    // fireEvent returns false when the default (focus navigation) was prevented.
    expect(fireEvent.keyDown(input, { key: 'Tab' })).toBe(false);
    expect(nestedUnder()).toBeNull();
    expect(addInput().value).toBe('kept');
    expect(document.activeElement).toBe(addInput());
    expect(addBarRail()).toBeNull();
  });

  it('should return to top level on Shift+Tab, and swallow Shift+Tab at top level', async () => {
    const input = await renderList();
    fireEvent.keyDown(input, { key: 'Tab' });
    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(nestedUnder()).toBeNull();
    expect(addBarRail()).toBeNull();

    expect(fireEvent.keyDown(input, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(nestedUnder()).toBeNull();
    expect(document.activeElement).toBe(addInput());
  });

  it('should stay nested with text and focus in the input when the create fails', async () => {
    createChecklistItem.mockRejectedValue(new Error('boom'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const input = await renderList();
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.change(addInput(), { target: { value: 'not saved' } });
    // Use the Add button, which takes focus away from the input on click.
    const add = screen.getByRole('button', { name: 'Add' });
    add.focus();
    fireEvent.click(add);

    await waitFor(() => expect(addInput().readOnly).toBe(false));
    expect(nestedUnder()).toBe('D');
    expect(addInput().value).toBe('not saved');
    expect(document.activeElement).toBe(addInput());
  });

  it('should return to top level with text intact when the target is archived', async () => {
    const input = await renderList();
    fireEvent.keyDown(input, { key: 'Tab' });
    fireEvent.change(addInput(), { target: { value: 'kept' } });
    // The row's actions panel opens on the trigger beside the text, in a portal.
    fireEvent.click(within(rowOf('D')).getByRole('button', { name: /^Actions for/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    await waitFor(() => expect(nestedUnder()).toBeNull());
    expect(addInput().value).toBe('kept');
    expect(addBarRail()).toBeNull();
  });
});

describe('Todo add bar nesting into a collapsed parent (FS-0007 R8.9)', () => {
  // A is the last group and has a child, so it is both the Tab target and
  // collapsible.
  const NESTED = [item('A', 'task'), item('B', 'task', 'A')];

  it('should open a collapsed target when the add bar nests under it', async () => {
    const input = await renderList(NESTED);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse item A' }));
    expect(screen.queryByText('item B')).toBeNull();

    fireEvent.keyDown(input, { key: 'Tab' });

    expect(nestedUnder()).toBe('A');
    expect(screen.getByText('item B')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse item A' })).toBeTruthy();
    // The parent's own rail is back, so the bar's piece isn't left hanging.
    expect(railOf('A')).toBe('parent');
    expect(addBarRail()).not.toBeNull();
  });

  it('should open the target on a nested add when it was collapsed after nesting', async () => {
    createChecklistItem.mockImplementation(async () => item('E', 'task', 'A'));
    const input = await renderList(NESTED);
    fireEvent.keyDown(input, { key: 'Tab' });
    // Collapsed while the bar is already nested (by chevron here, the same
    // way "Collapse all" would).
    fireEvent.click(screen.getByRole('button', { name: 'Collapse item A' }));
    expect(screen.queryByText('item B')).toBeNull();
    expect(nestedUnder()).toBe('A');

    fireEvent.change(addInput(), { target: { value: 'item E' } });
    fireEvent.submit(addInput().closest('form')!);

    await screen.findByText('item E');
    expect(screen.getByText('item B')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse item A' })).toBeTruthy();
  });
});
