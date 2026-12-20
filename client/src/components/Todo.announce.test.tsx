import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { api, chooseAction, item, renderTodo, rowOf } from '@/test/todoHarness';
import { onPlanItemsChanged } from '@/lib/planItemsChanged';

/**
 * The plan's list tells the Day plan card when a write lands (FS-9UZD3 R1),
 * and the rename field saves on Enter and cancels on Escape (R3).
 *
 * The card listens with `onPlanItemsChanged`; here a spy listens in its place.
 * A failed write announces nothing, and the list never re-reads its own write.
 */

const { fetchArchivedChecklist, fetchChecklist, updateChecklistItem, archiveChecklistItem, deleteChecklistItem } = api;
const ITEMS = [item('P0'), item('P1')];

let heard: ReturnType<typeof vi.fn>;
let off: () => void;
beforeEach(() => {
  heard = vi.fn();
  off = onPlanItemsChanged('plan-1', heard);
});
afterEach(() => off());

const renderList = async () => {
  await renderTodo(ITEMS, { view: 'list' });
};

const renameField = () => screen.getByDisplayValue('item P0') as HTMLInputElement;

const startRename = () => {
  chooseAction('item P0', 'Rename');
  const field = renameField();
  fireEvent.change(field, { target: { value: 'Renamed P0' } });
  return field;
};

describe('Todo — announcing a write to the Day plan card (FS-9UZD3 R1)', () => {
  it('should announce once a rename lands', async () => {
    await renderList();
    startRename();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(updateChecklistItem).toHaveBeenCalledWith(
      'P0',
      { description: 'Renamed P0' },
      'plan-1',
      'longterm'
    );
  });

  it('should announce once a done lands, and again on the undone', async () => {
    await renderList();
    fireEvent.click(screen.getByText('item P0'));
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText('item P0'));
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(2));
    expect(updateChecklistItem.mock.calls.map((c) => c[1])).toEqual([
      { done: true },
      { done: false },
    ]);
  });

  it('should announce once an archive lands', async () => {
    await renderList();
    chooseAction('item P0', 'Archive');

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(archiveChecklistItem).toHaveBeenCalledTimes(1);
  });

  it('should announce once a delete lands', async () => {
    await renderList();
    chooseAction('item P0', /delete/i);

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(deleteChecklistItem).toHaveBeenCalledTimes(1);
  });

  it("should announce once the archived list's permanent delete lands", async () => {
    fetchArchivedChecklist.mockResolvedValue([item('A0')]);
    await renderList();
    fireEvent.click(screen.getByRole('button', { name: 'Archived tasks' }));
    await screen.findByText('item A0');

    fireEvent.click(screen.getByTitle('Delete task permanently'));
    const modal = within(screen.getByText(/permanently delete/i).closest('div') as HTMLElement);
    fireEvent.click(modal.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
  });

  it('should not re-read its own announcement', async () => {
    await renderList();
    const reads = fetchChecklist.mock.calls.length;
    chooseAction('item P0', 'Archive');

    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(fetchChecklist.mock.calls.length).toBe(reads);
  });

  describe('a failed write announces nothing', () => {
    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('should not announce a failed rename', async () => {
      updateChecklistItem.mockRejectedValue(new Error('nope'));
      await renderList();
      startRename();
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));

      expect(await screen.findByText(/failed to update task/i)).toBeInTheDocument();
      expect(heard).not.toHaveBeenCalled();
    });

    it('should not announce a failed done', async () => {
      updateChecklistItem.mockRejectedValue(new Error('nope'));
      await renderList();
      fireEvent.click(screen.getByText('item P0'));

      expect(await screen.findByText(/failed to update task status/i)).toBeInTheDocument();
      expect(heard).not.toHaveBeenCalled();
    });

    it('should not announce a failed archive', async () => {
      archiveChecklistItem.mockRejectedValue(new Error('nope'));
      await renderList();
      chooseAction('item P0', 'Archive');

      expect(await screen.findByText(/failed to archive task/i)).toBeInTheDocument();
      expect(heard).not.toHaveBeenCalled();
    });

    it('should not announce a failed delete', async () => {
      deleteChecklistItem.mockRejectedValue(new Error('nope'));
      await renderList();
      chooseAction('item P0', /delete/i);

      expect(await screen.findByText(/failed to delete task/i)).toBeInTheDocument();
      expect(heard).not.toHaveBeenCalled();
    });
  });
});

describe('Todo — the rename field keys (FS-9UZD3 R3)', () => {
  it('should save on Enter, as Save does', async () => {
    await renderList();
    const field = startRename();
    fireEvent.keyDown(field, { key: 'Enter' });

    await waitFor(() =>
      expect(updateChecklistItem).toHaveBeenCalledWith(
        'P0',
        { description: 'Renamed P0' },
        'plan-1',
        'longterm'
      )
    );
    expect(await screen.findByText('Renamed P0')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });

  it('should cancel on Escape, as Cancel does', async () => {
    await renderList();
    const field = startRename();
    fireEvent.keyDown(field, { key: 'Escape' });

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText('item P0')).toBeInTheDocument();
    expect(updateChecklistItem).not.toHaveBeenCalled();
    expect(heard).not.toHaveBeenCalled();
  });

  it('should still nest the row on Tab', async () => {
    await renderList();
    chooseAction('item P1', 'Rename');
    fireEvent.keyDown(screen.getByDisplayValue('item P1'), { key: 'Tab' });

    await waitFor(() =>
      expect(updateChecklistItem).toHaveBeenCalledWith('P1', { parentId: 'P0' }, 'plan-1', 'longterm')
    );
  });

  // Regression: the field's Tab also bubbled to the row's own Tab handler,
  // so one press nested the row twice.
  it('should nest the row once for one Tab', async () => {
    await renderList();
    chooseAction('item P1', 'Rename');
    fireEvent.keyDown(screen.getByDisplayValue('item P1'), { key: 'Tab' });

    await waitFor(() => expect(updateChecklistItem).toHaveBeenCalled());
    const nests = updateChecklistItem.mock.calls.filter((c) => 'parentId' in (c[1] as object));
    expect(nests).toHaveLength(1);
  });
});

// Regression: the checkbox's change and its click bubbling to the row both
// toggled, so one click marked the item done and straight back.
describe('Todo — the list checkbox', () => {
  it('should toggle once for one click', async () => {
    await renderList();
    fireEvent.click(within(rowOf('P0')).getByRole('checkbox'));

    await waitFor(() => expect(heard).toHaveBeenCalled());
    expect(updateChecklistItem).toHaveBeenCalledTimes(1);
    expect(updateChecklistItem).toHaveBeenCalledWith('P0', { done: true }, 'plan-1', 'longterm');
  });
});
