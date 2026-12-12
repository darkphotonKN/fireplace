import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect, useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DndContextProps } from '@dnd-kit/core';
import type { PlanLayout } from '@/api/planLayout';

/** The drag context's handlers, so a test drops by firing them, not by pointer motion (jsdom has no layout). */
const dnd = vi.hoisted(() => ({ props: null as DndContextProps | null }));

vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return {
    ...actual,
    DndContext: (props: DndContextProps) => {
      dnd.props = props;
      return <actual.DndContext {...props} />;
    },
  };
});

/**
 * Drawing a layout (FS-QMRB1 R16, R18–R22) over sections that count their
 * mounts and a mocked widget registry with one built widget.
 */

vi.mock('@/components/widgets/registry', () => {
  const ids = ['pomodoro', 'scratchpad', 'today_tally', 'break_reminder'];
  const entries: Record<string, object> = {
    pomodoro: {
      title: 'Pomodoro',
      component: ({ planId }: { planId: string }) => <p>timer for {planId}</p>,
    },
  };
  return {
    WIDGET_IDS: ids,
    isWidgetId: (id: string) => ids.includes(id),
    getWidget: (id: string) => entries[id],
  };
});

import PlanLayoutView from './PlanLayoutView';
import LayoutDragArea from './LayoutDragArea';
import EditBar from './EditBar';
import { DEFAULT_LAYOUT, slotKey, type DropTarget, type SectionId } from '@/lib/planLayout';

const mounts: Record<string, number> = {};

function Section({ id }: { id: string }) {
  useEffect(() => {
    mounts[id] = (mounts[id] ?? 0) + 1;
  }, [id]);
  return <section aria-label={id} />;
}

const sections: Record<SectionId, React.ReactNode> = {
  day_plan: <Section id="day_plan" />,
  items: <Section id="items" />,
  schedule: <Section id="schedule" />,
  videos: <Section id="videos" />,
};

/** Sections by label and widgets by title, in DOM order. */
const drawn = () =>
  screen.queryAllByRole('region').map((el) => el.getAttribute('aria-label') ?? el.querySelector('h2')?.textContent);

beforeEach(() => {
  for (const key of Object.keys(mounts)) delete mounts[key];
});

describe('PlanLayoutView', () => {
  it('should mount no section while the layout loads (R16)', () => {
    render(<PlanLayoutView layout={null} planId="plan-1" sections={sections} />);

    expect(screen.getByRole('status', { name: 'Loading the plan page' })).toBeInTheDocument();
    expect(mounts).toEqual({});
  });

  it('should draw the sections in the layout\'s order and leave a hidden one unmounted (R18, R21)', () => {
    const layout: PlanLayout = {
      rows: [
        { section: 'schedule', widgets: [], side: 'right' },
        { section: 'day_plan', widgets: [], side: 'right' },
        { section: 'items', widgets: [], side: 'right' },
      ],
      hidden: ['videos'],
    };

    render(<PlanLayoutView layout={layout} planId="plan-1" sections={sections} />);

    expect(drawn()).toEqual(['schedule', 'day_plan', 'items']);
    expect(mounts.videos).toBeUndefined();
  });

  it('should draw a widget through the registry beside its section (R19, R22)', () => {
    const layout: PlanLayout = {
      rows: [
        { section: 'day_plan', widgets: [], side: 'right' },
        { section: 'items', widgets: ['pomodoro'], side: 'left' },
        { section: 'schedule', widgets: [], side: 'right' },
      ],
      hidden: ['videos', 'scratchpad', 'today_tally', 'break_reminder'],
    };

    render(<PlanLayoutView layout={layout} planId="plan-1" sections={sections} />);

    // Below md the DOM order holds: the section, then its widget column. At md
    // the column takes the first track, before the section (placeLayout).
    expect(drawn()).toEqual(['day_plan', 'items', 'Pomodoro', 'schedule']);
    expect(screen.getByText('timer for plan-1')).toBeInTheDocument();
    const cell = screen.getByRole('region', { name: 'Pomodoro' }).closest<HTMLElement>('[style]')!;
    expect(cell.style.getPropertyValue('--layout-column')).toBe('1 / 2');
  });

  it('should keep every section mounted once when the layout moves it (R20)', () => {
    const { rerender } = render(<PlanLayoutView layout={DEFAULT_LAYOUT} planId="plan-1" sections={sections} />);

    rerender(
      <PlanLayoutView
        layout={{
          rows: [
            { section: 'videos', widgets: ['pomodoro'], side: 'right' },
            { section: 'items', widgets: [], side: 'right' },
            { section: 'day_plan', widgets: [], side: 'right' },
            { section: 'schedule', widgets: [], side: 'right' },
          ],
          hidden: ['scratchpad', 'today_tally', 'break_reminder'],
        }}
        planId="plan-1"
        sections={sections}
      />
    );

    expect(drawn()).toEqual(['videos', 'Pomodoro', 'items', 'day_plan', 'schedule']);
    expect(mounts).toEqual({ day_plan: 1, items: 1, schedule: 1, videos: 1 });
  });
});

/** The view in edit mode over its own layout state, as the plan page holds it. */
function Editable({ initial }: { initial: PlanLayout }) {
  const [layout, setLayout] = useState(initial);
  return <PlanLayoutView layout={layout} planId="plan-1" sections={sections} editing onChange={setLayout} />;
}

const withPomodoro: PlanLayout = {
  rows: [
    { section: 'day_plan', widgets: ['pomodoro'], side: 'right' },
    { section: 'items', widgets: [], side: 'right' },
    { section: 'schedule', widgets: [], side: 'right' },
  ],
  hidden: ['videos', 'scratchpad', 'today_tally', 'break_reminder'],
};

describe('PlanLayoutView in edit mode', () => {
  it('should give each visible section and widget arrows named for it, disabled where they would do nothing (R25)', () => {
    render(<Editable initial={withPomodoro} />);

    const arrow = (name: string) => screen.getByRole('button', { name });
    expect(arrow('Move Day plan up')).toBeDisabled();
    expect(arrow('Move Day plan down')).toBeEnabled();
    expect(arrow('Move Day plan left')).toBeDisabled();
    expect(arrow('Move Day plan right')).toBeEnabled();
    expect(arrow('Move Pomodoro left')).toBeEnabled();
    expect(arrow('Move Pomodoro right')).toBeDisabled();
    expect(arrow('Move Schedule down')).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Move Recommended videos/ })).toBeNull();
  });

  it('should draw no arrows outside edit mode', () => {
    render(<PlanLayoutView layout={withPomodoro} planId="plan-1" sections={sections} />);

    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
  });

  it('should move a section by its arrow without remounting it, focus staying on the arrow (R20, R25)', async () => {
    const user = userEvent.setup();
    render(<Editable initial={withPomodoro} />);

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));

    expect(drawn()).toEqual(['day_plan', 'Pomodoro', 'schedule', 'items']);
    expect(mounts).toEqual({ day_plan: 1, items: 1, schedule: 1 });
    expect(screen.getByRole('button', { name: 'Move Schedule up' })).toHaveFocus();
  });

  it('should keep focus in the handle when the arrow pressed becomes disabled', async () => {
    const user = userEvent.setup();
    render(<Editable initial={withPomodoro} />);

    await user.click(screen.getByRole('button', { name: 'Move Pomodoro left' }));

    expect(screen.getByRole('button', { name: 'Move Pomodoro left' })).toBeDisabled();
    expect(screen.getByRole('group', { name: 'Arrange Pomodoro' })).toHaveFocus();
  });

  it("should send focus to the next block's handle on Hide when no hidden list is drawn (R28)", async () => {
    const user = userEvent.setup();
    render(<Editable initial={withPomodoro} />);

    await user.click(screen.getByRole('button', { name: 'Hide Pomodoro' }));

    expect(screen.queryByRole('region', { name: 'Pomodoro' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Arrange Items' })).toHaveFocus();
  });
});

/**
 * The plan page's composition in edit mode: the edit bar (its hidden list a
 * drag source) and the view, in one drag area over one layout state.
 */
function Arranged({ initial, onChange }: { initial: PlanLayout; onChange: (layout: PlanLayout) => void }) {
  const [layout, setLayout] = useState(initial);
  const change = (next: PlanLayout) => {
    onChange(next);
    setLayout(next);
  };
  const hidden = layout.hidden.filter((id) => id === 'pomodoro').map((id) => ({ id, name: 'Pomodoro', membersOnly: false }));
  return (
    <LayoutDragArea layout={layout} onChange={change}>
      <EditBar state="idle" onReset={() => {}} onDone={() => {}} onRetry={() => {}} hidden={hidden} onShow={() => {}} />
      <PlanLayoutView layout={layout} planId="plan-1" sections={sections} editing onChange={change} />
    </LayoutDragArea>
  );
}

const slots = () => Array.from(document.querySelectorAll<HTMLElement>('[data-slot]'), (el) => el.dataset.slot);

function drag(id: string) {
  act(() => dnd.props!.onDragStart!({ active: { id, data: { current: {} } } } as never));
}

function drop(id: string, target: DropTarget | null) {
  const over = target && { id: slotKey(target), data: { current: { target } } };
  act(() => dnd.props!.onDragEnd!({ active: { id, data: { current: {} } }, over } as never));
}

/**
 * A real pointer drag through dnd-kit's sensor, for what only a live drag
 * draws. jsdom has no PointerEvent, so these are mouse events under pointer
 * names, the press marked primary as the sensor requires.
 */
const pointer = (type: string, clientY: number) =>
  Object.assign(new MouseEvent(type, { bubbles: true, button: 0, clientX: 0, clientY }), { isPrimary: true });

function pointerDrag(id: string) {
  fireEvent(document.querySelector(`[data-grip="${id}"]`)!, pointer('pointerdown', 0));
  fireEvent(document, pointer('pointermove', 20));
}

const pointerUp = () => fireEvent(document, pointer('pointerup', 20));

describe('PlanLayoutView drag and drop (R33)', () => {
  it('should offer a dragged section only slots between rows, and drop it into a row of its own, its widgets staying, without a remount (R20)', () => {
    const onChange = vi.fn();
    render(<Arranged initial={withPomodoro} onChange={onChange} />);
    expect(slots()).toEqual([]);

    drag('day_plan');
    expect(slots()).toEqual(['slot:between:0', 'slot:between:1', 'slot:between:2', 'slot:between:3']);

    drop('day_plan', { kind: 'between', index: 3 });

    expect(drawn()).toEqual(['Pomodoro', 'items', 'schedule', 'day_plan']);
    expect(slots()).toEqual([]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(mounts).toEqual({ day_plan: 1, items: 1, schedule: 1 });
  });

  it('should show a hidden-list entry where it is dropped', () => {
    const onChange = vi.fn();
    render(<Arranged initial={DEFAULT_LAYOUT} onChange={onChange} />);
    const list = screen.getByRole('list', { name: 'Hidden' });
    expect(list.querySelector('[data-grip="pomodoro"]')).not.toBeNull();

    drag('pomodoro');
    expect(slots()).toContain('slot:beside:1:left');
    drop('pomodoro', { kind: 'beside', row: 1, side: 'left' });

    expect(drawn()).toEqual(['day_plan', 'items', 'Pomodoro', 'schedule', 'videos']);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hidden: ['scratchpad', 'today_tally', 'break_reminder'] }));
  });

  it('should change nothing on a drop outside a slot or where the block already is', () => {
    const onChange = vi.fn();
    render(<Arranged initial={withPomodoro} onChange={onChange} />);

    drag('schedule');
    drop('schedule', null);
    drag('schedule');
    drop('schedule', { kind: 'between', index: 2 });

    expect(slots()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("should draw the dragged block's chip outside the page, so the page's spacing can't push it off the pointer", () => {
    const { container } = render(<Arranged initial={DEFAULT_LAYOUT} onChange={vi.fn()} />);

    pointerDrag('pomodoro');

    const outside = screen.getAllByText('Pomodoro').filter((el) => !container.contains(el));
    expect(outside).toHaveLength(1);
    pointerUp();
  });

  it('should tell assistive tech nothing about a drag: the grips are hidden from it and the arrows are its path (R25)', () => {
    render(<Arranged initial={DEFAULT_LAYOUT} onChange={vi.fn()} />);
    // dnd-kit's own instructions and announcements, which name raw ids.
    const dndSpeech = /draggable|droppable|pick up|picked up|moved over|dropped/i;
    const said = () => document.body.textContent ?? '';
    expect(said()).not.toMatch(dndSpeech);

    pointerDrag('pomodoro');
    expect(said()).not.toMatch(dndSpeech);
    pointerUp();
    expect(said()).not.toMatch(dndSpeech);
  });
});
