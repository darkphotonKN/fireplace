import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import {
  api,
  item as baseItem,
  nextPage as next,
  prevPage as prev,
  topLevel,
} from '@/test/todoHarness';

/**
 * FS-0008 R1–R12, R25: the list is paged twenty top-level items at a time, with quiet
 * controls bottom-right. Paging is a view concern — no request gains a page.
 */

const { fetchChecklist, archiveChecklistItem, createChecklistItem, updateChecklistItem } = api;
const item = (id: string, type: 'task' | 'note' = 'task', parentId?: string) =>
  baseItem(id, { type, parentId: parentId ?? null });

// A query, unlike the harness's: several tests expect no counter at all.
const counter = () => screen.queryByTestId('page-counter');

// Renders without serving items: each test sets fetchChecklist itself, over the
// twenty-five the beforeEach serves.
async function renderList(firstItem = 'item t1') {
  const Todo = (await import('./Todo')).default;
  const view = render(<Todo fixedTaskType="longterm" enableTypeFilter />);
  await screen.findByText(firstItem);
  return view;
}

describe('Todo paging', () => {
  beforeEach(() => {
    // Rows are what this file covers, and blocks are the default view,
    // so say which one these expectations are about.
    window.localStorage.setItem('checklistView', 'list');
    fetchChecklist.mockImplementation(async () => topLevel(25));
  });

  it('should show the first twenty top-level items with controls reading 1 of 2', async () => {
    await renderList();
    expect(screen.getByText('item t20')).toBeTruthy();
    expect(screen.queryByText('item t21')).toBeNull();
    expect(counter()!.textContent).toBe('1 of 2');

    // Page 2 holds the other five.
    fireEvent.click(next());
    for (let i = 21; i <= 25; i++) {
      expect(screen.getByText(`item t${i}`)).toBeTruthy();
    }
    expect(screen.queryByText('item t20')).toBeNull();
  });

  it('should count a parent with eight children as one of the twenty and keep the family together', async () => {
    fetchChecklist.mockImplementation(async () => [
      item('t1'),
      ...Array.from({ length: 8 }, (_, i) => item(`c${i + 1}`, 'task', 't1')),
      ...topLevel(24).slice(1),
    ]);
    await renderList();
    for (let i = 1; i <= 8; i++) {
      expect(screen.getByText(`item c${i}`)).toBeTruthy();
    }
    // t1 + nineteen more top-level rows fill the page; t21 waits for page 2.
    expect(screen.getByText('item t20')).toBeTruthy();
    expect(screen.queryByText('item t21')).toBeNull();
    expect(counter()!.textContent).toBe('1 of 2');
  });

  it('should open a second page at the twenty-first top-level item', async () => {
    fetchChecklist.mockImplementation(async () => topLevel(21));
    await renderList();
    expect(counter()!.textContent).toBe('1 of 2');
  });

  it('should walk pages with next and previous, disabling each at its end', async () => {
    // Three pages, so there is a middle one with both controls live.
    fetchChecklist.mockImplementation(async () => topLevel(45));
    await renderList();
    expect(prev()).toBeDisabled();
    expect(next()).toBeEnabled();

    fireEvent.click(next());
    expect(screen.getByText('item t21')).toBeTruthy();
    expect(screen.queryByText('item t20')).toBeNull();
    expect(counter()!.textContent).toBe('2 of 3');
    expect(prev()).toBeEnabled();

    fireEvent.click(next());
    expect(screen.getByText('item t45')).toBeTruthy();
    expect(counter()!.textContent).toBe('3 of 3');
    expect(next()).toBeDisabled();

    fireEvent.click(prev());
    expect(counter()!.textContent).toBe('2 of 3');
  });

  it('should make no request when the page changes', async () => {
    fetchChecklist.mockImplementation(async () => topLevel(45));
    await renderList();
    fetchChecklist.mockClear();
    fireEvent.click(next());
    fireEvent.click(next());
    fireEvent.click(prev());
    expect(fetchChecklist).not.toHaveBeenCalled();
    expect(createChecklistItem).not.toHaveBeenCalled();
    expect(updateChecklistItem).not.toHaveBeenCalled();
    expect(archiveChecklistItem).not.toHaveBeenCalled();
  });

  it('should return to page 1 when the type filter changes', async () => {
    fetchChecklist.mockImplementation(async () => [
      ...topLevel(45),
      ...Array.from({ length: 25 }, (_, i) => item(`n${i + 1}`, 'note')),
    ]);
    await renderList();
    fireEvent.click(next());
    expect(counter()!.textContent).toBe('2 of 4');

    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));
    expect(counter()!.textContent).toBe('1 of 2');
    expect(screen.getByText('item n1')).toBeTruthy();
  });

  it('should clamp to the new last page when the current page is archived away', async () => {
    fetchChecklist.mockImplementation(async () => topLevel(41));
    await renderList();
    expect(counter()!.textContent).toBe('1 of 3');
    fireEvent.click(next());
    fireEvent.click(next());
    expect(counter()!.textContent).toBe('3 of 3');

    // Page 3 holds t41 alone; archiving it leaves two pages, not an empty one.
    const row = screen.getByText('item t41').closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: /^Actions for/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));
    await waitFor(() => expect(counter()!.textContent).toBe('2 of 2'));
    expect(screen.getByText('item t40')).toBeTruthy();
  });
});
