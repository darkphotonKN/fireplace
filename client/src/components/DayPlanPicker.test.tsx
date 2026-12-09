import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DayPlanPicker from './DayPlanPicker';
import { ApiError } from '@/api/client';
import { deferred, settle } from '@/test/async';

/**
 * My day's picker (FS-QVWTD R33–R38): one candidates read per open, local
 * filtering, grouped by milestone, click to add, refusals read by `code`.
 */

const listDayPlanCandidates = vi.fn();
const addCustomDayPlanEntry = vi.fn();

vi.mock('@/api/insights', () => ({
  listDayPlanCandidates: (...a: unknown[]) => listDayPlanCandidates(...a),
  addCustomDayPlanEntry: (...a: unknown[]) => addCustomDayPlanEntry(...a),
}));

const CANDIDATES = [
  { itemId: 'M1', text: 'Ship the beta' },
  { itemId: 'S1', text: 'Write the release notes', parentItemId: 'M1', parentText: 'Ship the beta' },
  { itemId: 'S2', text: 'Book a demo slot', parentItemId: 'M1', parentText: 'Ship the beta' },
  // Its milestone is done, so not a candidate itself (R34).
  { itemId: 'S3', text: 'Read chapter two', parentItemId: 'M2', parentText: 'Learn Go' },
];

const PLAN = { planId: 'plan-1', date: '2026-12-09', status: 'planned', entries: [] };

const apiError = (code: string, status: number, detail?: string) =>
  new ApiError({ code, status, ...(detail ? { detail } : {}) } as never, status);

const onAdded = vi.fn();
const onClose = vi.fn();

const open = async (
  props: { added?: string[]; full?: boolean } = {}
) => {
  const view = render(
    <div>
      <button type="button">outside</button>
      <DayPlanPicker
        planId="plan-1"
        date="2026-12-09"
        addedItemIds={new Set(props.added ?? [])}
        full={props.full ?? false}
        onAdded={onAdded}
        onClose={onClose}
      />
    </div>
  );
  await settle();
  return view;
};

const row = (name: RegExp) => screen.getByRole('button', { name });
const search = () => screen.getByRole('searchbox', { name: 'Search to-dos' });

beforeEach(() => {
  listDayPlanCandidates.mockReset().mockResolvedValue(CANDIDATES);
  addCustomDayPlanEntry.mockReset().mockResolvedValue(PLAN);
  onAdded.mockReset();
  onClose.mockReset();
});

describe('DayPlanPicker', () => {
  it('should read the candidates once on open and filter locally as you type', async () => {
    await open();
    expect(listDayPlanCandidates).toHaveBeenCalledTimes(1);
    expect(listDayPlanCandidates).toHaveBeenCalledWith('plan-1');
    expect(search()).toHaveFocus();
    // Grouped by milestone; a step under a done milestone keeps its heading.
    const beta = screen.getByRole('group', { name: 'Ship the beta' });
    expect(within(beta).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Ship the beta',
      'Write the release notes',
      'Book a demo slot',
    ]);
    expect(within(screen.getByRole('group', { name: 'Learn Go' })).getByText('Read chapter two')).toBeTruthy();

    await userEvent.type(search(), 'DEMO');

    expect(screen.queryByText('Write the release notes')).toBeNull();
    expect(row(/^Book a demo slot/)).toBeTruthy();
    expect(listDayPlanCandidates).toHaveBeenCalledTimes(1);
  });

  it('should add on click with a pending state, hand back the plan, and stay open', async () => {
    const call = deferred<unknown>();
    addCustomDayPlanEntry.mockReturnValue(call.promise);
    await open();

    await userEvent.click(row(/^Write the release notes/));

    expect(addCustomDayPlanEntry).toHaveBeenCalledWith('plan-1', '2026-12-09', 'S1');
    expect(row(/^Write the release notes/)).toHaveAttribute('aria-disabled', 'true');
    expect(row(/^Write the release notes/)).toHaveTextContent('Adding…');
    await act(async () => call.resolve(PLAN));
    expect(onAdded).toHaveBeenCalledWith(PLAN);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('should mark what is already in My day as Added and not add it again', async () => {
    await open({ added: ['S1'] });

    const added = row(/^Write the release notes/);
    expect(added).toHaveTextContent('Added');
    expect(added).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(added);
    expect(addCustomDayPlanEntry).not.toHaveBeenCalled();
  });

  it('should say My day is full and stop offering adds, on the code or before any click', async () => {
    addCustomDayPlanEntry.mockRejectedValue(apiError('CUSTOM_DAY_PLAN_FULL', 400, 'prose that may change'));
    const refused = await open();
    await userEvent.click(row(/^Book a demo slot/));

    expect(await screen.findByText('My day is full (20).')).toBeTruthy();
    expect(row(/^Write the release notes/)).toHaveAttribute('aria-disabled', 'true');
    refused.unmount();

    await open({ full: true });
    expect(screen.getByText('My day is full (20).')).toBeTruthy();
    expect(row(/^Book a demo slot/)).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(row(/^Book a demo slot/));
    expect(addCustomDayPlanEntry).toHaveBeenCalledTimes(1);
  });

  it('should drop a to-do that is no longer pickable, with a quiet note, by code', async () => {
    addCustomDayPlanEntry.mockRejectedValue(apiError('DAY_PLAN_ITEM_NOT_PICKABLE', 400, 'full'));
    await open();
    await userEvent.click(row(/^Book a demo slot/));

    expect(await screen.findByText("That to-do can't be added any more.")).toBeTruthy();
    expect(screen.queryByText('Book a demo slot')).toBeNull();
    expect(screen.queryByText(/is full/)).toBeNull();
  });

  it('should say nothing is open to pick once every to-do has been dropped', async () => {
    listDayPlanCandidates.mockResolvedValue([CANDIDATES[0]]);
    addCustomDayPlanEntry.mockRejectedValue(apiError('DAY_PLAN_ITEM_NOT_PICKABLE', 400));
    await open();
    await userEvent.click(row(/^Ship the beta/));

    expect(await screen.findByText('Nothing open to pick. Add to-dos to the plan first.')).toBeTruthy();
    expect(screen.queryByText('No to-dos match')).toBeNull();
  });

  it('should keep focus on a row through its add, so the keyboard can add several in a row (R38)', async () => {
    const call = deferred<unknown>();
    addCustomDayPlanEntry.mockReturnValueOnce(call.promise);
    await open();

    await userEvent.tab();
    expect(row(/^Ship the beta/)).toHaveFocus();
    await userEvent.keyboard('{Enter}');

    expect(addCustomDayPlanEntry).toHaveBeenCalledWith('plan-1', '2026-12-09', 'M1');
    expect(row(/^Ship the beta/)).not.toBeDisabled();
    expect(row(/^Ship the beta/)).toHaveAttribute('aria-disabled', 'true');
    expect(row(/^Ship the beta/)).toHaveFocus();
    await act(async () => call.resolve(PLAN));

    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(addCustomDayPlanEntry).toHaveBeenLastCalledWith('plan-1', '2026-12-09', 'S1');
  });

  it('should move focus on from a row dropped as no longer pickable, so Escape still closes (R38)', async () => {
    addCustomDayPlanEntry.mockRejectedValue(apiError('DAY_PLAN_ITEM_NOT_PICKABLE', 400));
    listDayPlanCandidates.mockResolvedValue(CANDIDATES.slice(0, 2));
    await open();

    // A dropped row hands focus to the next one, and the last one to the search.
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText("That to-do can't be added any more.")).toBeTruthy();
    expect(row(/^Write the release notes/)).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await settle();
    expect(search()).toHaveFocus();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('should offer a quiet retry on the row for any other failure', async () => {
    addCustomDayPlanEntry
      .mockRejectedValueOnce(apiError('SERVICE_UNAVAILABLE', 503))
      .mockResolvedValueOnce(PLAN);
    await open();
    await userEvent.click(row(/^Book a demo slot/));

    expect(row(/^Book a demo slot/)).toHaveTextContent(/Try again/);
    await userEvent.click(row(/^Book a demo slot/));
    expect(addCustomDayPlanEntry).toHaveBeenCalledTimes(2);
    expect(onAdded).toHaveBeenCalledWith(PLAN);
  });

  it.each([
    ['nothing is open to pick', [], '', 'Nothing open to pick. Add to-dos to the plan first.'],
    ['nothing matches', CANDIDATES, 'zebra', 'No to-dos match'],
  ])('should say so when %s', async (_, candidates, query, line) => {
    listDayPlanCandidates.mockResolvedValue(candidates);
    await open();
    if (query) await userEvent.type(search(), query);

    expect(screen.getByText(line)).toBeTruthy();
  });

  it('should close on Done, Escape and a click outside, and not on a click inside (S11)', async () => {
    await open();
    await userEvent.click(search());
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(search(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);

    await userEvent.click(screen.getByRole('button', { name: 'outside' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
