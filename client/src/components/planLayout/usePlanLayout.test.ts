import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { PlanLayout } from '@/api/planLayout';

/**
 * Reading the layout (FS-QMRB1 R15–R17) and the on-hidden actions on read
 * (R22, FS-7VZMC R4), over a mocked read and a mocked widget registry in which
 * only `pomodoro` and `today_tally` are built.
 */

const getPlanLayout = vi.fn();
const setPlanLayout = vi.fn();
const pausePomodoro = vi.fn();
const stopBreakReminder = vi.fn();

vi.mock('@/api/planLayout', () => ({
  getPlanLayout: () => getPlanLayout(),
  setPlanLayout: (layout: PlanLayout) => setPlanLayout(layout),
}));
vi.mock('@/components/widgets/registry', () => {
  const ids = ['pomodoro', 'scratchpad', 'today_tally', 'break_reminder'];
  const entries: Record<string, object> = {
    pomodoro: { title: 'Pomodoro', component: () => null, onHidden: () => pausePomodoro() },
    today_tally: { title: 'Today tally', component: () => null },
    break_reminder: { title: 'Break reminder', component: () => null, onHidden: () => stopBreakReminder() },
  };
  return {
    WIDGET_IDS: ids,
    isWidgetId: (id: string) => ids.includes(id),
    getWidget: (id: string) => entries[id],
  };
});

import { usePlanLayout, forgetPlanLayout, hiddenBlocks, storeHidden } from './usePlanLayout';
import { DEFAULT_LAYOUT } from '@/lib/planLayout';

const stored: PlanLayout = {
  rows: [
    { section: 'schedule', widgets: ['scratchpad', 'today_tally'], side: 'left' },
    { section: 'day_plan', widgets: [], side: 'right' },
    { section: 'items', widgets: [], side: 'right' },
  ],
  hidden: ['videos', 'pomodoro', 'break_reminder'],
};

beforeEach(() => {
  forgetPlanLayout();
  getPlanLayout.mockReset().mockResolvedValue(stored);
  setPlanLayout.mockReset().mockImplementation(async (layout: PlanLayout) => layout);
  pausePomodoro.mockReset();
  stopBreakReminder.mockReset();
});

describe('usePlanLayout', () => {
  it('should load, then give the stored layout normalised against the registry', async () => {
    const { result } = renderHook(() => usePlanLayout());
    expect(result.current.status).toBe('loading');

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.layout).toEqual({
      rows: [
        { section: 'schedule', widgets: ['today_tally'], side: 'left' },
        { section: 'day_plan', widgets: [], side: 'right' },
        { section: 'items', widgets: [], side: 'right' },
      ],
      hidden: ['scratchpad', 'videos', 'pomodoro', 'break_reminder'],
    });
  });

  it('should read once for every mount, plan and route (R15)', async () => {
    const first = renderHook(() => usePlanLayout());
    const second = renderHook(() => usePlanLayout());
    await waitFor(() => expect(second.result.current.status).toBe('ready'));
    first.unmount();
    second.unmount();

    const later = renderHook(() => usePlanLayout());
    expect(later.result.current.status).toBe('ready');
    expect(getPlanLayout).toHaveBeenCalledTimes(1);
  });

  it('should call each hidden widget\'s on-hidden action once after the read (R22)', async () => {
    const first = renderHook(() => usePlanLayout());
    await waitFor(() => expect(first.result.current.status).toBe('ready'));
    renderHook(() => usePlanLayout());

    expect(pausePomodoro).toHaveBeenCalledTimes(1);
  });

  it('should still call the other on-hidden actions when one throws', async () => {
    pausePomodoro.mockImplementation(() => {
      throw new Error('timer gone');
    });
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => usePlanLayout());

    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(stopBreakReminder).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });

  it('should give the default layout after a failed read, and call no on-hidden action (R17)', async () => {
    getPlanLayout.mockReset().mockRejectedValue(new Error('down'));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => usePlanLayout());

    await waitFor(() => expect(result.current.status).toBe('failed'));
    expect(result.current.layout).toEqual(DEFAULT_LAYOUT);
    expect(pausePomodoro).not.toHaveBeenCalled();
    quiet.mockRestore();
  });

  it('should share a saved layout with every mount', async () => {
    const first = renderHook(() => usePlanLayout());
    const second = renderHook(() => usePlanLayout());
    await waitFor(() => expect(first.result.current.status).toBe('ready'));

    act(() => first.result.current.setCached(DEFAULT_LAYOUT));

    expect(second.result.current.layout).toEqual(DEFAULT_LAYOUT);
    expect(second.result.current.status).toBe('ready');
  });
});

describe('storeHidden', () => {
  it('should store the layout with the block hidden and share it, as after a claim (FS-Y3QMN §Edge States)', async () => {
    getPlanLayout.mockResolvedValue(DEFAULT_LAYOUT);
    const { result } = renderHook(() => usePlanLayout());
    await waitFor(() => expect(result.current.status).toBe('ready'));

    await act(() => storeHidden('videos'));

    const expected = { rows: DEFAULT_LAYOUT.rows.filter((r) => r.section !== 'videos'), hidden: [...DEFAULT_LAYOUT.hidden, 'videos'] };
    expect(setPlanLayout).toHaveBeenCalledExactlyOnceWith(expected);
    expect(result.current.layout).toEqual(expected);
  });

  it('should store nothing when the block is already hidden', async () => {
    await storeHidden('videos');

    expect(setPlanLayout).not.toHaveBeenCalled();
  });
});

describe('hiddenBlocks', () => {
  it('should list Recommended videos as members only when its feature is off (FS-Y3QMN R34)', () => {
    const videosOff = (feature: string) => feature !== 'video_recommendations';

    expect(hiddenBlocks(stored, videosOff)).toEqual([
      { id: 'videos', name: 'Recommended videos', membersOnly: true },
      { id: 'pomodoro', name: 'Pomodoro', membersOnly: false },
      { id: 'break_reminder', name: 'Break reminder', membersOnly: false },
    ]);
    expect(hiddenBlocks(stored, () => true)[0]).toEqual({ id: 'videos', name: 'Recommended videos', membersOnly: false });
  });
});
