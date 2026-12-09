import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { item as baseItem, renderTodo, router, viewButton } from '@/test/todoHarness';

/**
 * Note rows in the checklist reading (FS-PGG2N R11, R48): the card text,
 * upright in a paper chip and clamped to two lines, where a slanted grey line
 * used to be. Tasks keep their look.
 */

const { push } = router;
const item = (id: string, description: string, extra: Record<string, unknown> = {}) =>
  baseItem(id, { description, ...extra });

const ITEMS = [
  item('T0', 'a task'),
  item('N0', 'the long body\nwith lines', { type: 'note', summary: 'the gist' }),
  item('N1', 'first\nsecond', { type: 'note' }),
];

async function renderList() {
  await renderTodo(ITEMS, { props: { enableTypeFilter: false } });
  fireEvent.click(viewButton('Checklist'));
}

const noteText = (id: string) =>
  document.querySelector(`[data-note-text="${id}"]`) as HTMLElement;

describe('Todo — note rows on paper (FS-PGG2N R11, R48)', () => {
  it('should show a note row its summary rather than its body', async () => {
    await renderList();
    expect(noteText('N0').textContent).toBe('the gist');
    expect(screen.queryByText(/the long body/)).toBeNull();
  });
});

describe('Todo — ways into a note (FS-PGG2N R12–R15)', () => {
  it("should make a live list note row's text a link to its page", async () => {
    await renderList();
    const link = screen.getByRole('link', { name: /^first\s+second$/ });
    expect(link.getAttribute('href')).toBe('/plan/plan-1/n/N1');
    expect(screen.getByRole('link', { name: 'the gist' }).getAttribute('href')).toBe(
      '/plan/plan-1/n/N0'
    );
  });

  it("should open a note's page in writing mode from its menu Rename", async () => {
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Actions for first' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    expect(push).toHaveBeenCalledWith('/plan/plan-1/n/N1?edit=1');
    expect(screen.queryByRole('textbox', { name: /rename/i })).toBeNull();
  });
});
