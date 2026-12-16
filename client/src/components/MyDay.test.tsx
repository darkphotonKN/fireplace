import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MyDay from '@/components/MyDay';
import type { ResolvedEntry } from '@/lib/dayPlan';

const entry = (n: number): ResolvedEntry => ({
  id: `e${n}`,
  kind: 'existing_item',
  milestoneTitle: null,
  text: `To-do ${n}`,
  reason: '',
  itemId: `i${n}`,
  done: false,
  ticked: false,
});

const entries = (count: number) =>
  Array.from({ length: count }, (_, i) => entry(i + 1));

const view = (list: readonly ResolvedEntry[]) => (
  <MyDay
    entries={list}
    renderRow={(e) => <li key={e.id}>{e.text}</li>}
    picker={null}
    onAddTodos={() => {}}
    removeFailed={false}
  />
);

const rows = () =>
  within(screen.getByRole('list', { name: 'My day' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('MyDay pagination', () => {
  it('shows every entry and no pager when five or fewer', () => {
    render(view(entries(5)));
    expect(rows()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
  });

  it('shows five a page and pages through the rest', async () => {
    const user = userEvent.setup();
    render(view(entries(12)));
    expect(rows()).toEqual(['To-do 1', 'To-do 2', 'To-do 3', 'To-do 4', 'To-do 5']);
    expect(screen.getByRole('status')).toHaveTextContent('Page 1 of 3');
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(rows()).toEqual(['To-do 11', 'To-do 12']);
    expect(screen.getByRole('status')).toHaveTextContent('Page 3 of 3');
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });

  it('falls back a page when a remove empties the last one', async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(entries(6)));
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(rows()).toEqual(['To-do 6']);

    rerender(view(entries(5)));
    expect(rows()).toHaveLength(5);
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
  });

  it('has no pager in Focus mode', () => {
    render(
      <MyDay
        entries={entries(12)}
        renderRow={(e) => <li key={e.id}>{e.text}</li>}
        picker={null}
        onAddTodos={() => {}}
        removeFailed={false}
        focus={<p>Focus</p>}
      />
    );
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
  });
});
