import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import {
  addInput,
  item as baseItem,
  renderTodo,
  routeParams,
  typeFilter as filter,
} from '@/test/todoHarness';
import Todo from './Todo';

/**
 * FS-0008 R19–R22, R33–R34: the add bar makes tasks unless the Notes tab is
 * on. Choosing a tab sets it (Notes to note, All and Checklist to task), a
 * click on the type icon after that still wins, and every arrival and every
 * plan starts at task.
 */

const item = (id: string, type: 'task' | 'note') => baseItem(id, { type });

const ITEMS = [item('T', 'task'), item('N', 'note')];

// The add bar's type, read the way a user reads it: off the input's name.
const addType = () =>
  addInput().getAttribute('aria-label')?.startsWith('New note') ? 'note' : 'task';
const flipType = () =>
  fireEvent.click(
    screen.getByRole('button', { name: /^Switch to adding a/ })
  );

// This is the list's add bar; in the grid the bar is the new-milestone
// composer (FS-FSFEC R29), whose notes (R39) are covered with its edges.
const renderList = (items: unknown[] = ITEMS) => renderTodo(items, { view: 'list' });

describe('Todo filter sets the add bar type', () => {
  it('should set the add bar to note on Notes and back to task on Checklist', async () => {
    await renderList();
    expect(addType()).toBe('task');

    fireEvent.click(filter('Notes'));
    expect(addType()).toBe('note');

    fireEvent.click(filter('Checklist'));
    expect(addType()).toBe('task');
  });

  it('should set the add bar back to task when All is chosen', async () => {
    await renderList();
    fireEvent.click(filter('Notes'));
    expect(addType()).toBe('note');

    fireEvent.click(filter('All'));
    expect(addType()).toBe('task');
  });

  it('should keep a type icon flip on All until another tab is chosen', async () => {
    await renderList();
    flipType();
    expect(addType()).toBe('note');

    // All is already on; re-choosing it is not a fresh choice (R21).
    fireEvent.click(filter('All'));
    expect(addType()).toBe('note');

    fireEvent.click(filter('Checklist'));
    fireEvent.click(filter('All'));
    expect(addType()).toBe('task');
  });

  it('should start another plan at task after a note flip', async () => {
    const { rerender } = await renderList();
    flipType();
    expect(addType()).toBe('note');

    routeParams.planId = 'plan-2';
    rerender(<Todo fixedTaskType="longterm" enableTypeFilter />);

    expect(await screen.findByText('item T')).toBeTruthy();
    expect(addType()).toBe('task');
  });

  it('should start a new plan at note when the Notes tab is still on', async () => {
    const { rerender } = await renderList();
    fireEvent.click(filter('Notes'));

    routeParams.planId = 'plan-2';
    rerender(<Todo fixedTaskType="longterm" enableTypeFilter />);

    expect(await screen.findByText('item N')).toBeTruthy();
    expect(addType()).toBe('note');
  });

  it('should let the type icon override a filter set, and re-choosing that filter keeps the override', async () => {
    await renderList();
    fireEvent.click(filter('Notes'));
    expect(addType()).toBe('note');

    flipType();
    expect(addType()).toBe('task');
    // The tab is still Notes; clicking it again is not a fresh choice.
    fireEvent.click(filter('Notes'));
    expect(addType()).toBe('task');
  });
});
