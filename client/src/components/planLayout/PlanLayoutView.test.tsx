import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect, useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlanLayout } from '@/api/planLayout';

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
import { DEFAULT_LAYOUT, type SectionId } from '@/lib/planLayout';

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
