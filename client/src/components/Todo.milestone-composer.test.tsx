import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  api,
  card,
  composer,
  composerState,
  counter,
  echoCreate,
  fillingInput,
  item,
  namingInput,
  renderTodo as renderHarness,
  startFilling,
  topLevel,
  traced,
} from '@/test/todoHarness';

/**
 * The grid's new-milestone composer (FS-FSFEC R29–R36, R40, R42–R45): the
 * pinned bar rests as "+ New milestone", names a new top-level task, then
 * fills it with steps while the grid traces the card it is filling. List view
 * keeps its add bar untouched.
 */

const { createChecklistItem } = api;
// Queried by name rather than inside the composer: the list view has none.
const resting = () => screen.queryByRole('button', { name: 'New milestone' });
const renderTodo = (items: unknown[] = [item('P0')]) => renderHarness(items);

describe('Todo new-milestone composer', () => {
  beforeEach(() => {
    createChecklistItem.mockImplementation(echoCreate);
  });

  it('should name a milestone, then fill it with a step, tracing its card', async () => {
    const user = userEvent.setup();
    await renderTodo();

    await startFilling(user, 'Launch');
    await user.type(fillingInput('Launch')!, 'Write copy{Enter}');

    expect(createChecklistItem).toHaveBeenCalledTimes(2);
    const [first, second] = createChecklistItem.mock.calls;
    expect(first.slice(0, 3)).toEqual(['Launch', 'plan-1', 'longterm']);
    const opts = first[3] as { type?: string; parentId?: string } | undefined;
    expect(opts?.parentId).toBeUndefined();
    expect(opts?.type).toBe('task');
    expect(second).toEqual([
      'Write copy',
      'plan-1',
      'longterm',
      { type: 'task', parentId: 'new1' },
    ]);
    expect(traced()).toEqual(['new1']);
    expect(within(card('new1')!).getByText('Write copy')).toBeTruthy();
  });

  it('should leave the list view its add bar, with no composer', async () => {
    window.localStorage.setItem('checklistView', 'list');
    await renderTodo();

    expect(composer()).toBeNull();
    expect(resting()).toBeNull();
    expect(screen.getByRole('textbox', { name: 'New task' })).toBeTruthy();
  });

  it('should open naming with focus on click, Enter or Space', async () => {
    const user = userEvent.setup();
    await renderTodo();

    await user.click(resting()!);
    expect(composerState()).toBe('naming');
    expect(document.activeElement).toBe(namingInput());

    for (const key of ['{Enter}', ' ']) {
      await user.keyboard('{Escape}');
      expect(composerState()).toBe('resting');
      resting()!.focus();
      await user.keyboard(key);
      expect(composerState()).toBe('naming');
      expect(document.activeElement).toBe(namingInput());
    }
  });

  it('should follow a new milestone to the last page, traced and named in the input', async () => {
    const user = userEvent.setup();
    await renderTodo(topLevel(24));
    expect(counter().textContent).toBe('1 of 2');

    await startFilling(user, 'Launch');

    // 25 milestones is three pages of twelve, and the new one opens the third.
    expect(counter().textContent).toBe('3 of 3');
    expect(card('new1')).not.toBeNull();
    expect(traced()).toEqual(['new1']);
    expect(composerState()).toBe('filling');
    expect(document.activeElement).toBe(fillingInput('Launch'));
  });

  it('should do nothing on an empty Enter in naming', async () => {
    const user = userEvent.setup();
    await renderTodo();
    await user.click(resting()!);

    await user.type(namingInput()!, '   {Enter}');

    expect(createChecklistItem).not.toHaveBeenCalled();
    expect(composerState()).toBe('naming');
  });

  it('should stay naming with the text kept when the create fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    createChecklistItem.mockRejectedValueOnce(new Error('nope'));
    const user = userEvent.setup();
    await renderTodo();
    await user.click(resting()!);

    await user.type(namingInput()!, 'Launch{Enter}');

    expect(composerState()).toBe('naming');
    expect(namingInput()!.value).toBe('Launch');
    expect(traced()).toEqual([]);
    expect(
      screen.getByText('Failed to add milestone. Please try again.')
    ).toBeTruthy();
  });

  it('should add a step, clear the input and keep focus, staying in filling', async () => {
    const user = userEvent.setup();
    await renderTodo();
    await startFilling(user);

    await user.type(fillingInput('Launch')!, 'Write copy{Enter}');
    await user.type(fillingInput('Launch')!, 'Ship it{Enter}');

    expect(composerState()).toBe('filling');
    expect(fillingInput('Launch')!.value).toBe('');
    expect(document.activeElement).toBe(fillingInput('Launch'));
    expect(within(card('new1')!).getByText('Write copy')).toBeTruthy();
    expect(within(card('new1')!).getByText('Ship it')).toBeTruthy();
  });

  it('should keep the step text when the step create fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    await renderTodo();
    await startFilling(user);
    createChecklistItem.mockRejectedValueOnce(new Error('nope'));

    await user.type(fillingInput('Launch')!, 'Write copy{Enter}');

    expect(composerState()).toBe('filling');
    expect(fillingInput('Launch')!.value).toBe('Write copy');
    expect(traced()).toEqual(['new1']);
  });

  it('should go from filling to naming on Tab or Shift+Tab, text kept and trace cleared', async () => {
    const user = userEvent.setup();
    await renderTodo();

    for (const key of ['{Tab}', '{Shift>}{Tab}{/Shift}']) {
      await user.keyboard('{Escape}');
      await startFilling(user, `Launch ${key.length}`);
      await user.type(fillingInput(`Launch ${key.length}`)!, 'half typed');

      await user.keyboard(key);

      expect(composerState()).toBe('naming');
      expect(namingInput()!.value).toBe('half typed');
      expect(document.activeElement).toBe(namingInput());
      expect(traced()).toEqual([]);
    }
  });

  it('should rest on Esc from naming or filling, text gone and nothing traced', async () => {
    const user = userEvent.setup();
    await renderTodo();

    await user.click(resting()!);
    await user.type(namingInput()!, 'Launch');
    await user.keyboard('{Escape}');
    expect(composerState()).toBe('resting');
    expect(document.activeElement).toBe(resting());

    await startFilling(user);
    await user.type(fillingInput('Launch')!, 'half');
    await user.keyboard('{Escape}');
    expect(composerState()).toBe('resting');
    expect(traced()).toEqual([]);

    await user.click(resting()!);
    expect(namingInput()!.value).toBe('');
  });

  it('should ignore Enter while a create is in flight, focus kept', async () => {
    let resolve!: (v: unknown) => void;
    createChecklistItem.mockImplementationOnce(
      () => new Promise((r) => (resolve = r))
    );
    const user = userEvent.setup();
    await renderTodo();
    await user.click(resting()!);
    await user.type(namingInput()!, 'Launch{Enter}');

    expect(namingInput()!.readOnly).toBe(true);
    await user.keyboard('{Enter}');
    await user.keyboard('{Tab}');
    await user.keyboard('{Escape}');

    expect(createChecklistItem).toHaveBeenCalledTimes(1);
    expect(composerState()).toBe('naming');
    expect(document.activeElement).toBe(namingInput());

    await act(async () => resolve(item('new1', { description: 'Launch' })));
    expect(composerState()).toBe('filling');
    expect(traced()).toEqual(['new1']);
  });

  it("should let a card's own add step add to that card, leaving the composer alone", async () => {
    const user = userEvent.setup();
    await renderTodo();
    await startFilling(user);
    await user.type(fillingInput('Launch')!, 'half');

    await user.click(within(card('P0')!).getByRole('button', { name: 'add step' }));
    await user.type(
      within(card('P0')!).getByRole('textbox', { name: 'Add a step to item P0' }),
      'Old step{Enter}'
    );

    expect(createChecklistItem).toHaveBeenLastCalledWith(
      'Old step',
      'plan-1',
      'longterm',
      { type: 'task', parentId: 'P0' }
    );
    expect(within(card('P0')!).getByText('Old step')).toBeTruthy();
    expect(composerState()).toBe('filling');
    expect(traced()).toEqual(['new1']);
    expect(fillingInput('Launch')!.value).toBe('half');
  });
});

describe('Todo bounded card: a step added on the card stays drawn (FS-FSFEC R56)', () => {
  beforeEach(() => {
    createChecklistItem.mockImplementation(echoCreate);
    // Faked so the one-second arrival flag can be run out without waiting it.
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => vi.useRealTimers());

  /** A milestone P0 with exactly five open steps: a full window. */
  const fullCard = () => [
    item('P0'),
    ...['S1', 'S2', 'S3', 'S4', 'S5'].map((id) => item(id, { parentId: 'P0' })),
  ];
  const moreLink = () =>
    within(card('P0')!).queryByRole('link', { name: /more steps?: open/ });

  it("should draw a step added by the card's composer to a full card, past its arrival, with no \"+N more\"", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await renderTodo(fullCard());
    expect(moreLink()).toBeNull();

    await user.click(within(card('P0')!).getByRole('button', { name: 'add step' }));
    await user.type(
      within(card('P0')!).getByRole('textbox', { name: 'Add a step to item P0' }),
      'Sixth step{Enter}'
    );
    expect(within(card('P0')!).getByText('Sixth step')).toBeTruthy();

    // Past the second the arrival flag lasts: kept, not merely arriving.
    act(() => vi.advanceTimersByTime(1000));

    expect(within(card('P0')!).getByText('Sixth step')).toBeTruthy();
    expect(within(card('P0')!).getByText('item S5')).toBeTruthy();
    expect(moreLink()).toBeNull();
  });
});
