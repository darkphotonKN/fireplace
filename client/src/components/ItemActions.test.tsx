import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRef } from 'react';
import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import ItemActions, { type ItemActionsHandle } from './ItemActions';
import type { ChecklistItem } from '@/services/api';

/**
 * One panel holding everything you can do to an item, floating beside it.
 * What is pinned here is the behaviour the old icon strip lost: a date RANGE
 * (both ends, inclusive), clearing it, and a menu that closes like a menu.
 */

const item = (extra: Partial<ChecklistItem> = {}) =>
  ({
    id: 'i1',
    description: 'Learn Go',
    done: false,
    scope: 'longterm',
    type: 'task',
    parentId: null,
    ...extra,
  }) as ChecklistItem;

const handlers = () => ({
  onEdit: vi.fn(),
  onToggleType: vi.fn(),
  onArchive: vi.fn(),
  onDelete: vi.fn(),
  onSetDates: vi.fn(),
});

function open(props: Partial<React.ComponentProps<typeof ItemActions>> = {}) {
  const h = handlers();
  render(<ItemActions item={item()} {...h} {...props} />);
  fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
  return h;
}

const day = (label: string) =>
  document.querySelector(`[aria-label^="Choose ${label}"]`) as HTMLElement;

describe('ItemActions', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 2, 1));
  });
  afterEach(() => vi.useRealTimers());

  it('should close on Escape and on a click outside', () => {
    open();
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('should save a single day as both ends of the range', () => {
    const { onSetDates } = open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set dates' }));
    fireEvent.click(day('Monday, March 9th, 2026'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    // One day is a range of one, which is what the plan calendar draws as a
    // chip rather than a bar.
    expect(onSetDates).toHaveBeenCalledWith('2026-03-09', '2026-03-09');
  });

  it('should save both ends when a range is picked', () => {
    const { onSetDates } = open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set dates' }));
    fireEvent.click(day('Monday, March 9th, 2026'));
    fireEvent.click(day('Monday, March 16th, 2026'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onSetDates).toHaveBeenCalledWith('2026-03-09', '2026-03-16');
  });

  it('should clear both ends, so an item can lose its dates', () => {
    const { onSetDates } = open({
      item: item({ startDate: '2026-03-09', dueDate: '2026-03-16' }),
    });
    // The wording says there is already something to change.
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change dates' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onSetDates).toHaveBeenCalledWith(null, null);
  });

  it('should open the picker on the dates the item already has', () => {
    open({ item: item({ startDate: '2026-03-09', dueDate: '2026-03-16' }) });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Change dates' }));
    expect(day('Monday, March 9th, 2026').className).toMatch(/range-start/);
    expect(day('Monday, March 16th, 2026').className).toMatch(/range-end/);
  });

  it('should not save a picker that was opened and left empty', () => {
    const { onSetDates } = open();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Set dates' }));
    const save = screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    // And it stays a dead end: nothing is written by pressing it anyway.
    fireEvent.click(save);
    expect(onSetDates).not.toHaveBeenCalled();
  });

  it('should offer each move only where the set has room for it (R6.2)', () => {
    // The ends of a set, and a set of one: the panel shows a move only when
    // the caller hands it one, so an unmovable item is offered nothing.
    const h = handlers();
    const { rerender } = render(
      <ItemActions item={item()} {...h} onMoveDown={vi.fn()} />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
    expect(screen.queryByRole('menuitem', { name: 'Move up' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'Move down' })).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    rerender(<ItemActions item={item()} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
    expect(screen.queryByRole('menuitem', { name: /^Move (up|down)$/ })).toBeNull();
  });

  it('should offer Open only when it is handed one, first in the menu (FS-043WP R6)', () => {
    open();
    expect(screen.queryByRole('menuitem', { name: 'Open' })).toBeNull();
    cleanup();

    const onOpen = vi.fn();
    open({ onOpen });

    fireEvent.click(screen.getByRole('menuitem', { name: 'Open' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it("should offer only Make a task and Delete on a note's own page (FS-PGG2N R20)", () => {
    const onToggleType = vi.fn();
    const onDelete = vi.fn();
    render(
      <ItemActions
        item={item({ type: 'note' })}
        onToggleType={onToggleType}
        onDelete={onDelete}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
    expect(
      screen.getAllByRole('menuitem').map((r) => r.textContent)
    ).toEqual(['Make a task', 'Delete']);
  });

  it('should cut a drawing to Rename, Move up, Move down, Archive and Delete (FS-KP5R3 R58, G17)', () => {
    // Handed everything a card or a list row can hand: the drawing's own
    // rules decide, not the caller (D12).
    render(
      <ItemActions
        item={item({ type: 'drawing' })}
        {...handlers()}
        onOpen={vi.fn()}
        onDuplicate={vi.fn()}
        onIndent={vi.fn()}
        onOutdent={vi.fn()}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Learn Go' }));
    expect(
      screen.getAllByRole('menuitem').map((r) => r.textContent)
    ).toEqual(['Rename', 'Move up', 'Move down', 'Archive', 'Delete']);
  });

  it('should open its date picker when asked from outside the menu (FS-043WP R19)', () => {
    const h = handlers();
    const ref = createRef<ItemActionsHandle>();
    render(<ItemActions ref={ref} item={item({ dueDate: '2026-03-10' })} {...h} />);
    expect(screen.queryByRole('menu')).toBeNull();

    act(() => ref.current!.openDates());

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(h.onSetDates).toHaveBeenCalledWith(null, null);
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
