import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { render, screen } from '@testing-library/react';

/**
 * The plan's surrounding blocks (FS-043WP R2, R3, as amended by FS-QMRB1):
 * the title card on top, then the sections in the account's layout, by
 * default the Day plan, the middle slot, Calendar and videos. The slot swaps
 * between the Items card and a milestone page; nothing around it reloads or
 * remounts. The Day plan section runs for real (FS-02JBZ R62, R63) over
 * mocked reads, so "no daily <Todo>" and the tooltip are checked on the page.
 */

const getPlan = vi.fn();
const getSuggestedVideos = vi.fn();
const getDayPlan = vi.fn();
const planMyDay = vi.fn();
const getCustomDayPlan = vi.fn();
const fetchChecklist = vi.fn();
const getPlanLayout = vi.fn();
const mounts = { todo: 0, calendar: 0 };

vi.mock('next/navigation', () => ({ useParams: () => ({ planId: 'plan-1' }) }));
vi.mock('@/api/plans', () => ({ getPlan: (...a: unknown[]) => getPlan(...a) }));
vi.mock('@/api/insights', () => ({
  getSuggestedVideos: (...a: unknown[]) => getSuggestedVideos(...a),
  getDayPlan: (...a: unknown[]) => getDayPlan(...a),
  planMyDay: (...a: unknown[]) => planMyDay(...a),
  getCustomDayPlan: (...a: unknown[]) => getCustomDayPlan(...a),
}));
vi.mock('@/api/planLayout', () => ({ getPlanLayout: () => getPlanLayout() }));
vi.mock('@/services/api', () => ({
  fetchChecklist: (...a: unknown[]) => fetchChecklist(...a),
  createChecklistItem: vi.fn(),
}));
// The layout mounts no <Todo> at all now; this catches one coming back.
vi.mock('@/components/Todo', () => ({
  default: function MockTodo({ fixedTaskType }: { fixedTaskType?: string }) {
    useEffect(() => {
      mounts.todo += 1;
    }, []);
    return <div data-testid={`todo-${fixedTaskType ?? 'longterm'}`} />;
  },
}));
vi.mock('@/components/calendar/CalendarCard', () => ({
  CalendarCard: function MockCalendarCard({ planId }: { planId: string }) {
    useEffect(() => {
      mounts.calendar += 1;
    }, []);
    return <div data-testid="calendar">{planId}</div>;
  },
}));

import PlanLayout from './layout';
import { ApiError } from '@/api/client';
import { forgetPlanLayout } from '@/components/planLayout/usePlanLayout';
import { DEFAULT_LAYOUT } from '@/lib/planLayout';

const section = (id: string) => ({ section: id, widgets: [], side: 'right' as const });

describe('PlanLayout', () => {
  beforeEach(() => {
    getPlan.mockReset().mockResolvedValue({
      id: 'plan-1',
      name: 'Ship the thing',
      description: 'get it out',
      focus: 'momentum',
    });
    getSuggestedVideos.mockReset().mockResolvedValue([]);
    getDayPlan.mockReset().mockResolvedValue({
      planId: 'plan-1',
      date: '2026-10-25',
      status: 'not_planned',
      refreshesRemaining: 3,
      groups: [],
      // Asked already (R108).
      settings: { asked: true, resetEnabled: true, resetHour: 0, resetKeepTodos: false },
    });
    planMyDay.mockReset();
    // No My day either: the unplanned card (FS-QVWTD R25).
    getCustomDayPlan.mockReset().mockResolvedValue({
      planId: 'plan-1',
      date: '2026-10-25',
      status: 'not_planned',
      entries: [],
    });
    fetchChecklist.mockReset().mockResolvedValue([]);
    forgetPlanLayout();
    getPlanLayout.mockReset().mockResolvedValue(DEFAULT_LAYOUT);
    mounts.todo = 0;
    mounts.calendar = 0;
  });

  it('should never plan the day on load (R63, D7)', async () => {
    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(
      await screen.findByRole('button', { name: /^Cook up my day/ })
    ).toBeInTheDocument();
    expect(planMyDay).not.toHaveBeenCalled();
  });

  it('should swap only the slot: plan, Day plan, Calendar and videos load once (R3; FS-PGG2N R16)', async () => {
    const { rerender } = render(
      <PlanLayout>
        <div data-testid="items" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: 'Ship the thing' });
    await screen.findByTestId('calendar');

    rerender(
      <PlanLayout>
        <div data-testid="milestone" />
      </PlanLayout>
    );
    rerender(
      <PlanLayout>
        <div data-testid="items" />
      </PlanLayout>
    );
    // Plan → note → milestone → note → plan (FS-PGG2N R16).
    for (const slot of ['note', 'milestone', 'note', 'items']) {
      rerender(
        <PlanLayout>
          <div data-testid={slot} />
        </PlanLayout>
      );
    }

    expect(screen.getByTestId('items')).toBeInTheDocument();
    expect(getPlan).toHaveBeenCalledTimes(1);
    expect(getPlan).toHaveBeenCalledWith('plan-1');
    expect(getSuggestedVideos).toHaveBeenCalledTimes(1);
    expect(getDayPlan).toHaveBeenCalledTimes(1);
    expect(getCustomDayPlan).toHaveBeenCalledTimes(1);
    expect(mounts).toEqual({ todo: 0, calendar: 1 });
    expect(getPlanLayout).toHaveBeenCalledTimes(1);
  });

  it('should draw the default layout in today\'s order (FS-QMRB1 R5)', async () => {
    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    const videos = await screen.findByRole('heading', { name: 'Recommended Videos' });
    const order = [
      screen.getByRole('region', { name: 'Day plan' }),
      screen.getByTestId('slot'),
      screen.getByTestId('calendar'),
      videos,
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('should draw the sections in the stored order (FS-QMRB1 R18)', async () => {
    getPlanLayout.mockResolvedValue({
      rows: [section('schedule'), section('day_plan'), section('items'), section('videos')],
      hidden: [],
    });

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    const calendar = await screen.findByTestId('calendar');
    const dayPlan = screen.getByRole('region', { name: 'Day plan' });
    expect(calendar.compareDocumentPosition(dayPlan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should mount no section and fetch no videos until the layout read settles (FS-QMRB1 R16)', async () => {
    getPlanLayout.mockReturnValue(new Promise(() => {}));

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    await screen.findByRole('heading', { name: 'Ship the thing' });
    expect(screen.getByRole('status', { name: 'Loading the plan page' })).toBeInTheDocument();
    expect(screen.queryByTestId('slot')).toBeNull();
    expect(mounts.calendar).toBe(0);
    expect(getDayPlan).not.toHaveBeenCalled();
    expect(getSuggestedVideos).not.toHaveBeenCalled();
  });

  it('should never fetch videos while they are hidden (FS-QMRB1 R21)', async () => {
    getPlanLayout.mockResolvedValue({
      rows: [section('day_plan'), section('items'), section('schedule')],
      hidden: ['videos'],
    });

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    await screen.findByTestId('calendar');
    expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
    expect(getSuggestedVideos).not.toHaveBeenCalled();
  });

  it('should draw the default layout when the read fails (FS-QMRB1 R17)', async () => {
    getPlanLayout.mockRejectedValue(new ApiError(undefined, 500));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(await screen.findByRole('heading', { name: 'Recommended Videos' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Day plan' })).toBeInTheDocument();
    expect(screen.getByTestId('calendar')).toBeInTheDocument();
    expect(screen.getByTestId('slot')).toBeInTheDocument();
    quiet.mockRestore();
  });

  // FS-12ZMF R32: a stranger, a removed member and a deleted plan all load as
  // 404, and the whole plan view gives way to one plain "not here".
  it('should replace the plan view with "This plan isn\'t here" on a 404', async () => {
    getPlan.mockReset().mockRejectedValue(new ApiError(undefined, 404));

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(
      await screen.findByRole('heading', { name: "This plan isn't here" })
    ).toBeInTheDocument();
    expect(screen.queryByTestId('slot')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Day plan' })).toBeNull();
    expect(screen.queryByTestId('calendar')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
  });

  it('should keep the plan view on any other failure', async () => {
    getPlan.mockReset().mockRejectedValue(new ApiError(undefined, 500));

    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(await screen.findByRole('heading', { name: 'Plan Details' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: "This plan isn't here" })).toBeNull();
    expect(screen.getByTestId('slot')).toBeInTheDocument();
  });
});
