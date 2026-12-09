import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  api,
  item,
  plan,
  progressSlot,
  renderHome,
} from '@/test/dashboardHarness';

/**
 * FS-FSFEC slice 2 (I-FSFEC-2): the milestone strip on home's Continue cards
 * (R23–R28, §Edge States).
 *
 * The strip's reading is pinned in the lib tests. What is asserted here is
 * what the card shows: the fallback to done/total for a plan with no
 * milestones, an empty slot when items failed, and ticks from Today moving the
 * strip in the same visit.
 */

const { listPlans, listChecklists } = api;

/**
 * Everything R1 has to filter out, around two real milestones: the fetch
 * carries every scope, so the daily rows and the archived one are on the wire.
 */
const mixedPlan = () => [
  item('Ship v1'),
  item('Ship v1 / write docs', { parentId: 'Ship v1' }),
  item('Launch'),
  item('Stretch', { scope: 'daily' }),
  item('Read', { scope: 'daily', done: true }),
  item('Old milestone', { archived: true }),
  item('A thought', { type: 'note' }),
];

describe('Dashboard — the milestone strip on Continue cards (FS-FSFEC R23–R28)', () => {
  it('should show done/total as before for a plan with only daily items', async () => {
    listPlans.mockResolvedValue([plan('a')]);
    listChecklists.mockResolvedValue([
      item('d1', { scope: 'daily', done: true }),
      item('d2', { scope: 'daily' }),
    ]);

    await renderHome();

    await waitFor(() => expect(progressSlot('a')).toHaveTextContent('1/2'));
    expect(document.querySelector('[data-milestone-strip]')).toBeNull();
    expect(screen.queryByText(/milestone/)).toBeNull();
  });

  it('should keep the slot empty for good when the items failed', async () => {
    listPlans.mockResolvedValue([plan('a'), plan('b', '2026-08-01T00:00:00Z')]);
    listChecklists.mockImplementation(async (id: string) => {
      if (id === 'b') throw new Error('nope');
      return mixedPlan();
    });

    await renderHome();

    await screen.findByText('0 of 2 milestones');
    const slot = progressSlot('b');
    expect(slot).toHaveTextContent('');
    expect(slot.querySelector('[data-milestone-strip]')).toBeNull();
  });
});

describe('Dashboard — ticks from Today move the strip (FS-FSFEC R25)', () => {
  // A fixed Monday so "due today" is a fact of the fixture, not the machine.
  beforeEach(() => vi.setSystemTime(new Date(2026, 2, 16, 9, 0)));
  afterEach(() => vi.useRealTimers());

  const DUE = '2026-03-16T00:00:00Z';

  const card = (id: string) => progressSlot(id).closest('li') as HTMLElement;

  it('should close a milestone ticked from Today in the same visit', async () => {
    listPlans.mockResolvedValue([plan('a')]);
    listChecklists.mockResolvedValue([
      item('Ship v1', { dueDate: DUE }),
      item('Launch'),
    ]);

    await renderHome();
    await screen.findByText('0 of 2 milestones');

    await userEvent.click(await screen.findByRole('checkbox', { name: 'Ship v1' }));

    expect(await screen.findByText('1 of 2 milestones')).toBeInTheDocument();
    expect(listChecklists).toHaveBeenCalledTimes(1);
  });

  it('should fill a segment when one of its steps is ticked from Today', async () => {
    listPlans.mockResolvedValue([plan('a')]);
    listChecklists.mockResolvedValue([
      item('Ship v1'),
      item('write docs', { parentId: 'Ship v1', dueDate: DUE }),
      item('cut release', { parentId: 'Ship v1', done: true }),
      item('Launch'),
    ]);

    await renderHome();
    await screen.findByText('0 of 2 milestones');
    const fill = () =>
      card('a').querySelector<HTMLElement>('[data-milestone-fill]')!.style.width;
    expect(fill()).toBe('50%');

    await userEvent.click(await screen.findByRole('checkbox', { name: 'write docs' }));

    await waitFor(() => expect(fill()).toBe('100%'));
    // A full segment is not a closed milestone: only a person closes one (R10).
    expect(screen.getByText('0 of 2 milestones')).toBeInTheDocument();
  });
});
