import { describe, it, expect, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
import {
  api,
  item,
  renderTodo,
  addInput,
  card,
  counter,
  composerState,
  echoCreate,
  fillingInput,
  nestedUnder,
  startFilling,
  traced,
  nextPage,
  routeParams,
  topLevel,
  typeFilter,
} from '@/test/todoHarness';
import Todo from './Todo';

/**
 * Item search (FS-MKX8V): the Items header's search box narrows both readings
 * to the top-level items that match or hold a match, each shown whole, with
 * every match washed in coral. A view concern: nothing is fetched or stored.
 */

// Two milestones with steps, a lone task and a note.
const PLAN = [
  item('M1', { description: 'Launch site' }),
  item('S1', { description: 'Deploy to prod', parentId: 'M1' }),
  item('S2', { description: 'Write copy', parentId: 'M1' }),
  item('M2', { description: 'Hire designer' }),
  item('S3', { description: 'Post the role', parentId: 'M2' }),
  item('T1', { description: 'Book flights' }),
  item('N1', { description: 'Reading list', type: 'note' }),
];

const searchBox = () => screen.getByRole('searchbox', { name: 'Search items' });
const search = (q: string) => fireEvent.change(searchBox(), { target: { value: q } });
const washOf = (text: string) =>
  screen.getByText(text).closest('[class~="bg-primary/20"]');
const cards = () =>
  Array.from(document.querySelectorAll('[data-checklist-card]')).map((el) =>
    el.getAttribute('data-checklist-card')
  );

describe('Todo item search', () => {
  it("should narrow the grid to the card holding a matching step, whole, with only the step washed", async () => {
    await renderTodo(PLAN, { view: 'grid' });
    search('deploy');

    expect(cards()).toEqual(['M1']);
    // Shown whole: the step that didn't match is there too.
    expect(screen.getByText('Write copy')).toBeTruthy();
    expect(washOf('Deploy to prod')).not.toBeNull();
    expect(washOf('Write copy')).toBeNull();
    expect(washOf('Launch site')).toBeNull();
    expect(card('M1').className).not.toContain('bg-primary/20');
  });

  it('should narrow the list to matching families, washing the matched rows, and AND with the type filter', async () => {
    await renderTodo(PLAN, { view: 'list' });
    search('o');

    // "o" is one letter, so exact only: every name holding an "o" matches.
    expect(screen.queryByText('Launch site')).toBeTruthy();
    expect(screen.queryByText('Reading list')).toBeNull();
    expect(washOf('Book flights')).not.toBeNull();
    expect(washOf('Launch site')).toBeNull();
    expect(screen.getByText('Deploy to prod').closest('li')!.className).toContain('bg-primary/20');

    // Changing the type filter keeps the query; the query keeps the filter.
    fireEvent.click(typeFilter('Notes'));
    expect(searchBox()).toHaveValue('o');
    expect(screen.getByText('No items match "o"')).toBeTruthy();
    search('reading');
    expect(screen.getByText('Reading list')).toBeTruthy();
    expect(typeFilter('Notes')).toHaveAttribute('aria-pressed', 'true');
  });

  // The × and Escape on their own are ItemSearchBox's tests; this is the wiring.
  it("should clear the query from the box's × and from the empty state's Clear search", async () => {
    await renderTodo(PLAN, { view: 'list' });
    // The × is the box's own; the empty state carries a second "Clear search".
    const cross = () =>
      within(searchBox().parentElement!).queryByRole('button', { name: 'Clear search' });

    search('  zzz ');
    // The trimmed query is what the empty state names.
    expect(screen.getByText('No items match "zzz"')).toBeTruthy();
    fireEvent.click(cross()!);
    expect(searchBox()).toHaveValue('');
    expect(screen.getByText('Book flights')).toBeTruthy();

    search('zzz');
    const action = screen
      .getAllByRole('button', { name: 'Clear search' })
      .find((b) => b !== cross())!;
    fireEvent.click(action);
    expect(searchBox()).toHaveValue('');
    expect(screen.getByText('Book flights')).toBeTruthy();
  });

  it('should page the searched groups only, from page 1 on every query change', async () => {
    // Forty-five rows, three pages of twenty; "item t1" matches t1 and t10–t19.
    await renderTodo(topLevel(45), { view: 'list' });
    fireEvent.click(nextPage());
    expect(counter().textContent).toBe('2 of 3');

    search('item t1');
    // Eleven matches fit one page, so the controls go.
    expect(screen.queryByTestId('page-counter')).toBeNull();
    expect(screen.getByText('item t19')).toBeTruthy();
    expect(screen.queryByText('item t2')).toBeNull();

    search('');
    expect(counter().textContent).toBe('1 of 3');
    fireEvent.click(nextPage());
    search('item');
    expect(counter().textContent).toBe('1 of 3');
  });

  it('should leave the progress strip reading the whole plan', async () => {
    await renderTodo(PLAN, { view: 'grid' });
    expect(screen.getByText('0 of 3 milestones')).toBeTruthy();
    search('book');
    expect(cards()).toEqual(['T1']);
    expect(screen.getByText('0 of 3 milestones')).toBeTruthy();
  });

  it('should keep the query out of storage, and offer no box in Settings or Archived, coming back empty', async () => {
    await renderTodo(PLAN, { view: 'list' });
    search('book');
    const stored = Object.keys(window.localStorage).map((k) => window.localStorage.getItem(k));
    expect(stored.some((v) => v?.includes('book'))).toBe(false);

    fireEvent.click(screen.getByTitle('Settings'));
    expect(screen.queryByRole('searchbox', { name: 'Search items' })).toBeNull();
    fireEvent.click(screen.getByText('View archived tasks'));
    expect(screen.queryByRole('searchbox', { name: 'Search items' })).toBeNull();
    fireEvent.click(await screen.findByText('Back to settings'));
    fireEvent.click(screen.getByText('Back to tasks'));

    expect(searchBox()).toHaveValue('');
    expect(screen.getByText('Launch site')).toBeTruthy();
  });

  it('should start another plan with an empty query', async () => {
    const { rerender } = await renderTodo(PLAN, { view: 'list' });
    search('book');
    expect(screen.queryByText('Launch site')).toBeNull();

    routeParams.planId = 'plan-2';
    rerender(<Todo fixedTaskType="longterm" enableTypeFilter />);

    // The new plan loads before its header comes back.
    expect(await screen.findByText('Launch site')).toBeTruthy();
    expect(searchBox()).toHaveValue('');
  });
});

/**
 * Matches are never hidden (FS-MKX8V R12, R13): while a query is active every
 * shown group draws open and the collapse controls rest. Display only: what
 * was collapsed is remembered, unsaved, and back when the query clears.
 */
describe('Todo item search over collapsed groups', () => {
  // A and B both have children; A starts collapsed, B open.
  const FAMILIES = [
    item('A'),
    item('A1', { description: 'deploy api', parentId: 'A' }),
    item('B'),
    item('B1', { description: 'deploy web', parentId: 'B' }),
  ];
  const collapsedWrites = (setItem: { mock: { calls: unknown[][] } }) =>
    setItem.mock.calls.filter(([key]) => String(key).startsWith('collapsedGroups:'));

  it('should draw every group open with no collapse controls, write nothing, and restore each group on clear', async () => {
    await renderTodo(FAMILIES, { view: 'list' });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse item A' }));
    expect(screen.queryByText('deploy api')).toBeNull();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    search('deploy');
    expect(washOf('deploy api')).not.toBeNull();
    expect(screen.getByText('deploy web')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^(Collapse|Expand) item / })).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Collapse|Expand) all$/ })).toBeNull();

    search('');
    expect(screen.queryByText('deploy api')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expand item A' })).toBeTruthy();
    expect(screen.getByText('deploy web')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Collapse item B' })).toBeTruthy();
    expect(collapsedWrites(setItem)).toEqual([]);
    setItem.mockRestore();
  });

  it('should draw a collapsed card open and a bounded card whole while searching, and fold both back on clear', async () => {
    // V2 has nine steps, three done: bounded, the done ones fold into a chip.
    const steps = Array.from({ length: 9 }, (_, i) =>
      item(`V${i}`, { description: `step ${i}`, parentId: 'V2', done: i < 3 })
    );
    await renderTodo(
      [item('V2', { description: 'Ship v2' }), ...steps, item('H', { description: 'Hire' }),
        item('H1', { description: 'step hire', parentId: 'H' })],
      { view: 'grid' }
    );
    const doneChip = () => screen.queryByRole('link', { name: '3 done steps: open Ship v2' });
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Hire' }));
    expect(doneChip()).not.toBeNull();
    expect(screen.queryByText('step 0')).toBeNull();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    search('step');
    expect(screen.getByText('step hire')).toBeTruthy();
    expect(screen.getByText('step 0')).toBeTruthy();
    expect(doneChip()).toBeNull();
    expect(screen.queryByRole('button', { name: /^(Collapse|Expand) / })).toBeNull();

    search('');
    expect(screen.queryByText('step hire')).toBeNull();
    expect(screen.getByRole('button', { name: 'Expand Hire' })).toBeTruthy();
    expect(doneChip()).not.toBeNull();
    expect(screen.queryByText('step 0')).toBeNull();
    expect(collapsedWrites(setItem)).toEqual([]);
    setItem.mockRestore();
  });

  it("should keep a card's Show through a query that matches nothing", async () => {
    // Nine steps, three done: bounded, the done ones folded into a chip.
    const steps = Array.from({ length: 9 }, (_, i) =>
      item(`V${i}`, { description: `step ${i}`, parentId: 'V2', done: i < 3 })
    );
    await renderTodo([item('V2', { description: 'Ship v2' }), ...steps], { view: 'grid' });
    fireEvent.click(screen.getByRole('button', { name: 'Show done steps: Ship v2' }));
    expect(screen.getByText('step 0')).toBeTruthy();

    // A typo: nothing matches for a moment, then the query clears.
    search('stpe zzz');
    expect(screen.getByText('No items match "stpe zzz"')).toBeTruthy();
    search('');

    expect(screen.getByRole('button', { name: 'Hide done steps: Ship v2' })).toBeTruthy();
    expect(screen.getByText('step 0')).toBeTruthy();
  });
});

/**
 * The edits a searched subset would make ambiguous or invisible (FS-MKX8V
 * R19, R20): reorder and re-parenting rest while a query is active, and an
 * add from the add bar or the composer clears the query so the arrival is seen.
 */
describe('Todo edits while searching', () => {
  // Plan order A, A1, B, B1, C. C is childless and top-level below B, so
  // unsearched, Tab on C nests it under B.
  const FAMILIES = [
    item('A', { description: 'alpha' }),
    item('A1', { description: 'deploy api', parentId: 'A' }),
    item('B', { description: 'beta' }),
    item('B1', { description: 'deploy web', parentId: 'B' }),
    item('C', { description: 'deploy docs' }),
  ];
  const grips = () => screen.queryAllByRole('button', { name: /^Reorder / });
  // What one item's actions panel offers; the trigger toggles it shut again.
  const menuOf = (description: string) => {
    const trigger = screen.getByRole('button', { name: `Actions for ${description}` });
    fireEvent.click(trigger);
    const items = screen.getAllByRole('menuitem').map((m) => m.textContent);
    fireEvent.click(trigger);
    expect(screen.queryAllByRole('menuitem')).toEqual([]);
    return items;
  };
  const REORDERS = ['Move up', 'Move down', 'Nest under above', 'Move out'];

  it('should offer no drag, move or re-parent on a list row while searching, and bring them back on clear', async () => {
    await renderTodo(FAMILIES, { view: 'list' });
    expect(grips().length).toBeGreaterThan(0);

    search('deploy');
    expect(grips()).toEqual([]);
    expect(menuOf('beta').filter((m) => REORDERS.includes(m!))).toEqual([]);
    expect(menuOf('deploy web').filter((m) => REORDERS.includes(m!))).toEqual([]);
    // Tab would nest C under B, Shift+Tab would lift B1 out: both keys are
    // swallowed (a false return is a prevented default, so focus stays) and
    // neither writes.
    const row = (description: string) => screen.getByText(description).closest('li')!;
    expect(fireEvent.keyDown(row('deploy docs'), { key: 'Tab' })).toBe(false);
    expect(fireEvent.keyDown(row('deploy web'), { key: 'Tab', shiftKey: true })).toBe(false);
    expect(api.updateChecklistItem).not.toHaveBeenCalled();
    expect(api.reorderChecklistItems).not.toHaveBeenCalled();

    search('');
    expect(grips().length).toBeGreaterThan(0);
    expect(menuOf('beta')).toEqual(expect.arrayContaining(['Move up', 'Nest under above']));
    expect(menuOf('deploy web')).toContain('Move out');
  });

  it('should offer no drag, move or Move out on a card or a step while searching, and bring them back on clear', async () => {
    await renderTodo(FAMILIES, { view: 'grid' });
    const reorders = (description: string) =>
      menuOf(description).filter((m) => REORDERS.includes(m!));

    search('deploy');
    expect(grips()).toEqual([]);
    expect(reorders('beta')).toEqual([]);
    expect(reorders('deploy web')).toEqual([]);

    search('');
    expect(screen.getByRole('button', { name: 'Reorder beta' })).toBeTruthy();
    expect(reorders('beta')).toEqual(['Move up', 'Move down']);
    expect(reorders('deploy web')).toEqual(['Move out']);
  });

  it("should clear the query on an add from the list's add bar and land on the new row's page", async () => {
    api.createChecklistItem.mockImplementation(echoCreate);
    await renderTodo(topLevel(45), { view: 'list' });
    search('item t1');
    expect(screen.queryByTestId('page-counter')).toBeNull();

    fireEvent.change(addInput(), { target: { value: 'Pack bags' } });
    fireEvent.submit(addInput().closest('form')!);

    // 46 rows unsearched: three pages, and the new row closes the last one.
    expect(await screen.findByText('Pack bags')).toBeTruthy();
    expect(searchBox()).toHaveValue('');
    expect(counter().textContent).toBe('3 of 3');
  });

  it('should Tab-nest the add bar under a folded parent without saving it open, and save the open only once the add clears the query', async () => {
    api.createChecklistItem.mockImplementation(echoCreate);
    await renderTodo(
      [item('A'), item('A1', { description: 'deploy api', parentId: 'A' }),
        item('B'), item('B1', { description: 'deploy web', parentId: 'B' })],
      { view: 'list' }
    );
    fireEvent.click(screen.getByRole('button', { name: 'Collapse item B' }));
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const collapsedWrites = () =>
      setItem.mock.calls.filter(([key]) => String(key).startsWith('collapsedGroups:'));

    search('deploy');
    fireEvent.keyDown(addInput(), { key: 'Tab' });
    expect(nestedUnder()).toBe('B');
    expect(searchBox()).toHaveValue('deploy');
    expect(collapsedWrites()).toEqual([]);

    fireEvent.change(addInput(), { target: { value: 'deploy db' } });
    fireEvent.submit(addInput().closest('form')!);
    expect(await screen.findByText('deploy db')).toBeTruthy();
    expect(searchBox()).toHaveValue('');
    // The ordinary add rule: the parent the item joined is open, and remembered so.
    expect(screen.getByRole('button', { name: 'Collapse item B' })).toBeTruthy();
    expect(collapsedWrites().map(([, value]) => JSON.parse(String(value)))).toEqual([[]]);
    setItem.mockRestore();
  });

  it('should clear the query on each add from the grid composer, naming and filling, and keep it filling', async () => {
    api.createChecklistItem.mockImplementation(echoCreate);
    const user = userEvent.setup();
    await renderTodo(topLevel(24), { view: 'grid' });
    search('item t2');

    await startFilling(user, 'Launch');
    expect(searchBox()).toHaveValue('');
    // 25 milestones unsearched: the new one opens the third page, traced.
    expect(counter().textContent).toBe('3 of 3');
    expect(traced()).toEqual(['new1']);
    expect(composerState()).toBe('filling');

    // A search typed mid-fill hides the traced card; the next step clears it.
    search('item t2');
    expect(card('new1')).toBeNull();
    await user.type(fillingInput('Launch')!, 'Write copy{Enter}');
    expect(await within(card('new1')!).findByText('Write copy')).toBeTruthy();
    expect(searchBox()).toHaveValue('');
    expect(counter().textContent).toBe('3 of 3');
    expect(composerState()).toBe('filling');
    expect(traced()).toEqual(['new1']);
  });

  it("should keep the query through a card's own add step and a duplicate, neither being the add bar or the composer", async () => {
    api.createChecklistItem.mockImplementation(echoCreate);
    api.duplicateChecklistItem.mockResolvedValue([
      item('S1c', { description: 'Deploy to prod', parentId: 'M1' }),
    ]);
    const user = userEvent.setup();
    await renderTodo(PLAN, { view: 'grid' });
    search('deploy');

    await user.click(within(card('M1')).getByRole('button', { name: 'add step' }));
    await user.type(
      within(card('M1')).getByRole('textbox', { name: 'Add a step to Launch site' }),
      'Deploy staging{Enter}'
    );
    expect(await within(card('M1')).findByText('Deploy staging')).toBeTruthy();
    expect(searchBox()).toHaveValue('deploy');

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Deploy to prod' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(within(card('M1')).getAllByText('Deploy to prod')).toHaveLength(2)
    );
    expect(searchBox()).toHaveValue('deploy');
    expect(cards()).toEqual(['M1']);
  });
});

