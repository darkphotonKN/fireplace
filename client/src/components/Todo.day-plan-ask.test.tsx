import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { api, chooseAction, item, renderTodo } from '@/test/todoHarness';
import { onPlanItemsChanged } from '@/lib/planItemsChanged';
import { cachedPlanDate } from '@/lib/dailyResetCache';
import { ApiError, type Problem } from '@/api/client';

/**
 * Archiving or deleting a to-do on today's plan asks first, then takes it off
 * there (FS-9UZD3 R7–R9, R11, D5, D7). Not on today's plan, it acts as it
 * always did, with no dialog.
 */

const {
  archiveChecklistItem,
  deleteChecklistItem,
  fetchArchivedChecklist,
  getCustomDayPlan,
  getDayPlan,
  removeCustomDayPlanEntry,
  removeDayPlanEntry,
} = api;

const entry = (id: string, fields: Record<string, unknown>) => ({
  id,
  kind: 'existing_item',
  reason: '',
  text: id,
  ticked: false,
  ...fields,
});
const onGenerated = (...entries: unknown[]) =>
  getDayPlan.mockResolvedValue({ groups: [{ label: 'Today', entries }] });
const onCustom = (...entries: unknown[]) => getCustomDayPlan.mockResolvedValue({ entries });

let heard: ReturnType<typeof vi.fn>;
let off: () => void;
beforeEach(() => {
  heard = vi.fn();
  off = onPlanItemsChanged('plan-1', heard);
});
afterEach(() => off());

const renderList = (items = [item('P0'), item('P1')]) => renderTodo(items, { view: 'list' });
const dialog = (name: string) => screen.findByRole('dialog', { name });

describe('Todo — archive and delete on a to-do not on today\'s plan', () => {
  it("should look up today's plans for the card's date, then archive with no dialog", async () => {
    await renderList();
    chooseAction('item P0', 'Archive');

    await waitFor(() => expect(archiveChecklistItem).toHaveBeenCalledTimes(1));
    const date = cachedPlanDate('plan-1', new Date());
    expect(getDayPlan).toHaveBeenCalledWith('plan-1', date);
    expect(getCustomDayPlan).toHaveBeenCalledWith('plan-1', date);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(removeDayPlanEntry).not.toHaveBeenCalled();
  });

  it('should delete with no dialog', async () => {
    await renderList();
    chooseAction('item P0', /delete/i);

    await waitFor(() => expect(deleteChecklistItem).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('should archive with no dialog when the look-up fails (R11)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    getDayPlan.mockRejectedValue(new ApiError({ code: 'INTERNAL_ERROR' } as Problem, 503));
    getCustomDayPlan.mockRejectedValue(new ApiError({ code: 'INTERNAL_ERROR' } as Problem, 503));
    await renderList();
    chooseAction('item P0', 'Archive');

    await waitFor(() => expect(archiveChecklistItem).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe("Todo — archive on today's plan (R8, R9)", () => {
  it('should ask, and archive nothing on Cancel', async () => {
    onGenerated(entry('e1', { itemId: 'P0' }));
    await renderList();
    chooseAction('item P0', 'Archive');

    const ask = await dialog("Archive 'item P0'?");
    expect(within(ask).getByText("It's on today's plan, so archiving it also takes it off there.")).toBeInTheDocument();
    expect(within(ask).getByRole('button', { name: 'Archive' }).className).not.toMatch(/red/);

    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(archiveChecklistItem).not.toHaveBeenCalled();
    expect(removeDayPlanEntry).not.toHaveBeenCalled();
    expect(screen.getByText('item P0')).toBeInTheDocument();
    expect(heard).not.toHaveBeenCalled();
  });

  it('should archive on confirm, then take its entries off both plans and announce', async () => {
    onGenerated(entry('e1', { itemId: 'P0' }), entry('e2', { itemId: 'P1' }));
    onCustom(entry('c1', { itemId: 'P0' }));
    await renderList();
    chooseAction('item P0', 'Archive');

    const ask = await dialog("Archive 'item P0'?");
    fireEvent.click(within(ask).getByRole('button', { name: 'Archive' }));

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(archiveChecklistItem).toHaveBeenCalledTimes(1);
    expect(removeDayPlanEntry.mock.calls).toEqual([['e1']]);
    expect(removeCustomDayPlanEntry.mock.calls).toEqual([['c1']]);
    expect(archiveChecklistItem.mock.invocationCallOrder[0]).toBeLessThan(
      removeDayPlanEntry.mock.invocationCallOrder[0],
    );
    expect(screen.queryByText('item P0')).toBeNull();
  });

  it('should remove nothing when the archive fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    onCustom(entry('c1', { itemId: 'P0' }));
    archiveChecklistItem.mockRejectedValue(new Error('nope'));
    await renderList();
    chooseAction('item P0', 'Archive');
    fireEvent.click(within(await dialog("Archive 'item P0'?")).getByRole('button', { name: 'Archive' }));

    expect(await screen.findByText(/failed to archive task/i)).toBeInTheDocument();
    expect(removeCustomDayPlanEntry).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
    expect(screen.getByText('item P0')).toBeInTheDocument();
  });
});

describe("Todo — delete on today's plan (R8, R9, D7)", () => {
  it("should ask about a milestone whose step is on today's plan, and remove the step's entry on confirm", async () => {
    onCustom(entry('c1', { itemId: 'S0', parentItemId: 'M0' }));
    await renderList([item('M0'), item('S0', { parentId: 'M0' })]);
    chooseAction('item M0', /delete/i);

    const ask = await dialog("Delete 'item M0'?");
    expect(within(ask).getByText("This can't be undone, and it also comes off today's plan.")).toBeInTheDocument();
    expect(deleteChecklistItem).not.toHaveBeenCalled();

    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(deleteChecklistItem.mock.calls[0].slice(0, 2)).toEqual(['M0', 'plan-1']);
    expect(removeCustomDayPlanEntry.mock.calls).toEqual([['c1']]);
  });

  it('should count a new step under the item (D7)', async () => {
    onGenerated(entry('n1', { kind: 'new_step', parentItemId: 'P0' }));
    await renderList();
    chooseAction('item P0', /delete/i);

    fireEvent.click(within(await dialog("Delete 'item P0'?")).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(removeDayPlanEntry.mock.calls).toEqual([['n1']]));
  });

  it('should remove nothing when the delete fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    onGenerated(entry('e1', { itemId: 'P0' }));
    deleteChecklistItem.mockRejectedValue(new Error('nope'));
    await renderList();
    chooseAction('item P0', /delete/i);
    fireEvent.click(within(await dialog("Delete 'item P0'?")).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText(/failed to delete task/i)).toBeInTheDocument();
    expect(removeDayPlanEntry).not.toHaveBeenCalled();
  });
});

describe("Todo — the archived list's permanent delete", () => {
  it('should keep its own confirm, then quietly take any entry off today\'s plan', async () => {
    fetchArchivedChecklist.mockResolvedValue([item('A0')]);
    onCustom(entry('c1', { itemId: 'A0' }));
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Archived tasks' }));
    await screen.findByText('item A0');

    fireEvent.click(screen.getByTitle('Delete task permanently'));
    const modal = await dialog('Delete Task');
    expect(within(modal).getByText(/permanently delete "item A0"/)).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(removeCustomDayPlanEntry.mock.calls).toEqual([['c1']]));
    expect(deleteChecklistItem).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
