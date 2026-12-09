import { describe, it, expect } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import {
  item,
  renderTodo as renderHarness,
  router,
  viewButton as toggle,
} from '@/test/todoHarness';

/**
 * The header's list / blocks toggle. What it changes is the drawing and the
 * page size; what it must NOT change is which items are on screen, the type
 * filter or the remembered folds — those stay shared between the two views.
 */

const { push } = router;

// Fourteen top-level items: one page of rows (twenty), two pages of blocks
// (twelve, then two).
const FOURTEEN = [
  item('P0'),
  item('C0', { parentId: 'P0', done: true }),
  ...Array.from({ length: 13 }, (_, i) => item(`P${i + 1}`)),
];

const cards = () => document.querySelectorAll('[data-checklist-card]');
const renderTodo = (items: unknown[] = FOURTEEN) => renderHarness(items);

describe('Todo list / blocks toggle', () => {
  it('should open on the blocks, with the list one click away', async () => {
    await renderTodo();
    // Twelve blocks, not fourteen: a block is taller than a row, so a page
    // holds fewer of them.
    expect(cards().length).toBe(12);
    expect(toggle('Milestones').getAttribute('aria-pressed')).toBe('true');
    // The guide rail belongs to the rows; a card carries its own structure.
    expect(document.querySelector('[data-guide-rail]')).toBeNull();

    fireEvent.click(toggle('Checklist'));

    expect(cards().length).toBe(0);
    expect(document.querySelectorAll('li[tabindex]').length).toBe(15);
  });

  it("should open a milestone's page from its card menu (FS-043WP R6)", async () => {
    await renderTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for item P0' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open' }));
    expect(push).toHaveBeenCalledWith('/plan/plan-1/m/P0');
  });

  it('should name the two readings Milestones and Checklist, inside a View group', async () => {
    await renderTodo();
    expect(toggle('Milestones').getAttribute('title')).toBe('Milestones');
    expect(toggle('Checklist').getAttribute('title')).toBe('Checklist');
    // The type filter keeps its own "Checklist", outside the group.
    expect(screen.getAllByRole('button', { name: 'Checklist' }).length).toBe(2);
    expect(screen.queryByRole('button', { name: 'Card view' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'List view' })).toBeNull();
  });

  it('should page the blocks at twelve where the same list needs no pages', async () => {
    await renderTodo();
    expect(screen.getByTestId('page-counter').textContent).toBe('1 of 2');
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(cards().length).toBe(2);

    fireEvent.click(toggle('Checklist'));

    // Fourteen top-level items fit one page of rows.
    expect(screen.queryByTestId('page-counter')).toBeNull();
  });

  it('should come back to page one when the view changes under a paged list', async () => {
    await renderTodo();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByTestId('page-counter').textContent).toBe('2 of 2');

    fireEvent.click(toggle('Checklist'));
    fireEvent.click(toggle('Milestones'));

    // Twenty rows a page and twelve blocks a page disagree about where anything
    // is, so the view starts again at the top rather than somewhere random.
    expect(screen.getByTestId('page-counter').textContent).toBe('1 of 2');
    expect(screen.getByText('item P0')).toBeTruthy();
  });

  it('should fit exactly twelve blocks on one page and open a second at the thirteenth', async () => {
    const blocks = (n: number) =>
      Array.from({ length: n }, (_, i) => item(`P${i}`));
    const first = await renderTodo(blocks(12));
    expect(cards().length).toBe(12);
    expect(screen.queryByTestId('page-counter')).toBeNull();
    first.unmount();

    await renderTodo(blocks(13));
    expect(cards().length).toBe(12);
    expect(screen.getByTestId('page-counter').textContent).toBe('1 of 2');
  });

  it('should keep a child inside its own block', async () => {
    await renderTodo();
    const card = document.querySelector(
      '[data-checklist-card="P0"]'
    ) as HTMLElement;
    // C0 is done, so the bounded milestone card folds it into its own done
    // line rather than drawing it (FS-FSFEC R53): still inside P0's card, and
    // nowhere else as a card of its own.
    expect(
      within(card).getByRole('link', { name: '1 done step: open item P0' })
    ).toHaveTextContent('✓ 1 done');
    expect(within(card).getByText('1/1')).toBeTruthy();
    expect(document.querySelector('[data-checklist-card="C0"]')).toBeNull();
  });

  it('should remember the view for the next visit', async () => {
    const first = await renderTodo();
    fireEvent.click(toggle('Checklist'));
    expect(window.localStorage.getItem('checklistView')).toBe('list');
    first.unmount();

    await renderTodo();

    expect(cards().length).toBe(0);
  });

  it('should honour the type filter in blocks as in rows', async () => {
    await renderTodo([...FOURTEEN, item('N1', { type: 'note' })]);
    fireEvent.click(screen.getByRole('button', { name: 'Notes' }));

    expect(cards().length).toBe(1);
    expect(screen.getByText('item N1')).toBeTruthy();
  });
});
