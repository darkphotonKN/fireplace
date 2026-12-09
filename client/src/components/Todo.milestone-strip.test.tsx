import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, act, waitFor } from '@testing-library/react';
import { api, item, renderTodo as renderHarness } from '@/test/todoHarness';

/**
 * The plan header's progress strip (FS-FSFEC R15–R22). It reads the whole
 * long-term list, so neither the page, the type filter nor collapse decides
 * what it counts.
 */

const { fetchChecklist, updateChecklistItem } = api;

// Fourteen milestones and a note: two pages of cards. P0 is half done, P1 closed.
const PLAN = [
  item('P0'),
  item('C0', { parentId: 'P0', done: true }),
  item('C1', { parentId: 'P0' }),
  item('P1', { done: true }),
  ...Array.from({ length: 12 }, (_, i) => item(`P${i + 2}`)),
  item('N1', { type: 'note' }),
];

// The strip's fill width is the only place the progress of a milestone shows.
const segments = () =>
  document.querySelectorAll<HTMLElement>('[data-milestone-segment]');
const fillOf = (title: string) =>
  Array.from(segments())
    .find((s) => s.title.startsWith(`${title}:`))!
    .querySelector<HTMLElement>('[data-milestone-fill]')!.style.width;
const renderTodo = (items: unknown[] = PLAN, taskType = 'longterm') =>
  renderHarness(items, { props: { fixedTaskType: taskType as 'longterm' } });

describe('Todo milestone strip', () => {
  // The Day plan section writes items behind this card's back (FS-02JBZ
  // R77): it announces, and the card re-reads so the strip moves.
  it('should re-read and move the strip when another part of the page changes this plan', async () => {
    await renderTodo();
    expect(fillOf('item P0')).toBe('50%');
    const { announcePlanItemsChanged } = await import('@/lib/planItemsChanged');
    fetchChecklist.mockClear();

    act(() => announcePlanItemsChanged('plan-2'));
    expect(fetchChecklist).not.toHaveBeenCalled();

    fetchChecklist.mockImplementation(async () =>
      PLAN.map((i) => (i.id === 'C1' ? { ...i, done: true } : i))
    );
    await act(async () => announcePlanItemsChanged('plan-1'));

    expect(fetchChecklist).toHaveBeenCalledWith('plan-1', 'longterm');
    await waitFor(() => expect(fillOf('item P0')).toBe('100%'));
  });

  it('should count the whole plan in the milestone reading, whatever the page or filter', async () => {
    await renderTodo();
    // The grid holds twelve cards a page; the strip holds all fourteen.
    expect(screen.getByTestId('page-counter').textContent).toBe('1 of 2');
    expect(screen.getByText('1 of 14 milestones')).toBeTruthy();
    expect(segments().length).toBe(14);
    expect(fillOf('item P0')).toBe('50%');

    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));

    expect(screen.getByText('1 of 14 milestones')).toBeTruthy();
    expect(segments().length).toBe(14);
  });

  it('should move a segment on a tick before the request lands, and back if it fails', async () => {
    let reject!: (e: Error) => void;
    updateChecklistItem.mockImplementation(
      () => new Promise((_, r) => (reject = r))
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await renderTodo();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Mark item C1 done' }));

    expect(fillOf('item P0')).toBe('100%');

    await act(async () => reject(new Error('nope')));

    expect(fillOf('item P0')).toBe('50%');
  });
});
