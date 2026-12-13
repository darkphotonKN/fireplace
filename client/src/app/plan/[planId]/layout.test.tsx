import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useEffect } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DndContextProps } from '@dnd-kit/core';

/**
 * The plan's surrounding blocks (FS-043WP R2, R3, as amended by FS-QMRB1):
 * the title card on top, then the sections in the account's layout, by
 * default the Day plan, the middle slot, Calendar and videos. The slot swaps
 * between the Items card and a milestone page; nothing around it reloads or
 * remounts. The Day plan section runs for real (FS-02JBZ R62, R63) over
 * mocked reads, so "no daily <Todo>" and the tooltip are checked on the page.
 */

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

// The caller's entitlements (FS-Y3QMN R31, R42): a member, read, unless a test
// turns a feature off or sets the read's `status` (`pending` or `failed`, every
// feature on, as the context answers until a read succeeds).
const entitlements = vi.hoisted(() => {
  const off = new Set<string>();
  const value = {
    role: 'member',
    status: 'loaded' as 'pending' | 'loaded' | 'failed',
    loaded: true,
    day: '2026-12-13' as string | null,
    can: (feature: string) => value.status !== 'loaded' || !off.has(feature),
    limit: () => null,
    used: () => 0,
    refresh: async () => {},
  };
  const setStatus = (status: typeof value.status) => {
    value.status = status;
    value.loaded = status === 'loaded';
    value.day = status === 'loaded' ? '2026-12-13' : null;
  };
  return { off, value, setStatus };
});
vi.mock('@/context/EntitlementsContext', () => ({ useEntitlements: () => entitlements.value }));

const getPlan = vi.fn();
const getSuggestedVideos = vi.fn();
const refreshSuggestedVideos = vi.fn();
const getDayPlan = vi.fn();
const planMyDay = vi.fn();
const getCustomDayPlan = vi.fn();
const fetchChecklist = vi.fn();
const getPlanLayout = vi.fn();
const setPlanLayout = vi.fn();
const pausePomodoro = vi.fn();
const toast = vi.fn();
const mounts = { todo: 0, calendar: 0 };
const params = { planId: 'plan-1' };
// The route under the plan; null is the plan itself.
const route = { path: null as string | null };

// The URL's query, stable between renders as Next's is; `replace` is spied.
const url = { search: new URLSearchParams() };
const router = { replace: vi.fn() };

vi.mock('next/navigation', () => ({
  useParams: () => params,
  usePathname: () => route.path ?? `/plan/${params.planId}`,
  useSearchParams: () => url.search,
  useRouter: () => router,
}));
vi.mock('@/api/plans', () => ({ getPlan: (...a: unknown[]) => getPlan(...a) }));
vi.mock('@/api/insights', () => ({
  getSuggestedVideos: (...a: unknown[]) => getSuggestedVideos(...a),
  refreshSuggestedVideos: (...a: unknown[]) => refreshSuggestedVideos(...a),
  getDayPlan: (...a: unknown[]) => getDayPlan(...a),
  planMyDay: (...a: unknown[]) => planMyDay(...a),
  getCustomDayPlan: (...a: unknown[]) => getCustomDayPlan(...a),
}));
vi.mock('@/api/planLayout', () => ({
  getPlanLayout: () => getPlanLayout(),
  setPlanLayout: (body: unknown) => setPlanLayout(body),
}));
// The real registry, with the Pomodoro's on-hidden action counted.
vi.mock('@/components/widgets/registry', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/components/widgets/registry')>();
  return {
    ...real,
    getWidget: (id: Parameters<typeof real.getWidget>[0]) => {
      const widget = real.getWidget(id);
      return id === 'pomodoro' && widget ? { ...widget, onHidden: () => pausePomodoro() } : widget;
    },
  };
});
vi.mock('@/components/ui/use-toast', () => ({
  toast: (t: unknown) => toast(t),
  useToast: () => ({ toasts: [], toast: (t: unknown) => toast(t), dismiss: vi.fn() }),
}));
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
import { DEFAULT_LAYOUT, moveSection, slotKey, type DropTarget } from '@/lib/planLayout';

const section = (id: string) => ({ section: id, widgets: [], side: 'right' as const });

beforeEach(() => {
  getPlan.mockReset().mockResolvedValue({
    id: 'plan-1',
    name: 'Ship the thing',
    description: 'get it out',
    focus: 'momentum',
  });
  getSuggestedVideos.mockReset().mockResolvedValue([]);
  refreshSuggestedVideos.mockReset();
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
  setPlanLayout.mockReset().mockImplementation((body: unknown) => Promise.resolve(body));
  pausePomodoro.mockReset();
  toast.mockReset();
  params.planId = 'plan-1';
  route.path = null;
  url.search = new URLSearchParams();
  router.replace.mockReset();
  window.localStorage.clear();
  mounts.todo = 0;
  mounts.calendar = 0;
  dnd.props = null;
  entitlements.off.clear();
  entitlements.setStatus('loaded');
});

describe('PlanLayout', () => {
  it('should never plan the day on load (R63, D7)', async () => {
    // A plan with a task: one with none has nothing to plan from, and no Cook up.
    fetchChecklist.mockResolvedValue([
      { id: 'M1', description: 'A milestone', done: false, archived: false, scope: 'longterm', type: 'task', planId: 'plan-1' },
    ]);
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

  it('should read the stored videos on load and never refresh them (ADR-0019)', async () => {
    render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(await screen.findByRole('button', { name: 'Refresh videos' })).toBeInTheDocument();
    expect(getSuggestedVideos).toHaveBeenCalledWith('plan-1');
    expect(refreshSuggestedVideos).not.toHaveBeenCalled();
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

  it('should record a plan that loads as the last-opened plan, and not one that 404s (FS-QMRB1 R35)', async () => {
    const { rerender } = render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: 'Ship the thing' });
    expect(window.localStorage.getItem('lastOpenedPlanId')).toBe('plan-1');

    getPlan.mockReset().mockRejectedValue(new ApiError(undefined, 404));
    params.planId = 'gone';
    rerender(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: "This plan isn't here" });
    expect(window.localStorage.getItem('lastOpenedPlanId')).toBe('plan-1');
  });

  it('should drop a plan answer that lands after the user moved to another plan (FS-QMRB1 R35)', async () => {
    let answerA!: (plan: unknown) => void;
    getPlan.mockReset().mockImplementation((id: string) =>
      id === 'plan-1'
        ? new Promise((resolve) => (answerA = resolve))
        : Promise.resolve({ id: 'plan-2', name: 'Plan two', description: '', focus: '' }),
    );
    const { rerender } = render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    params.planId = 'plan-2';
    rerender(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: 'Plan two' });
    await act(async () => answerA({ id: 'plan-1', name: 'Ship the thing', description: '', focus: '' }));

    expect(screen.getByRole('heading', { name: 'Plan two' })).toBeInTheDocument();
    expect(window.localStorage.getItem('lastOpenedPlanId')).toBe('plan-2');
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

  it("should not show the last plan's name when the next plan fails to load", async () => {
    const { rerender } = render(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: 'Ship the thing' });

    getPlan.mockReset().mockRejectedValue(new ApiError(undefined, 500));
    params.planId = 'plan-2';
    rerender(
      <PlanLayout>
        <div data-testid="slot" />
      </PlanLayout>
    );

    expect(await screen.findByRole('heading', { name: 'Plan Details' })).toBeInTheDocument();
    expect(screen.queryByText('get it out')).toBeNull();
  });
});

/**
 * The title card (FS-QMRB1 §Change: Plan settings cog, as amended): the
 * plan's name beside its focus, no description, and an "i" that says what
 * FireIntelligence reads from the plan.
 */
describe('PlanLayout title card', () => {
  it('should show the focus beside the name, and not the description', async () => {
    render(<PlanLayout><div /></PlanLayout>);

    expect(await screen.findByRole('heading', { level: 1, name: 'Ship the thing' })).toBeInTheDocument();
    expect(screen.getByText('Focus')).toBeInTheDocument();
    expect(screen.getByText('momentum')).toBeInTheDocument();
    expect(screen.queryByText('get it out')).toBeNull();
  });

  it('should show no focus block for a plan without one', async () => {
    getPlan.mockResolvedValue({ id: 'plan-1', name: 'Ship the thing', description: 'get it out', focus: '' });
    render(<PlanLayout><div /></PlanLayout>);

    await screen.findByRole('heading', { level: 1, name: 'Ship the thing' });
    expect(screen.queryByText('Focus')).toBeNull();
  });

  it('should say what FireIntelligence looks at in the "i"\'s tooltip, described by it', async () => {
    render(<PlanLayout><div /></PlanLayout>);
    await screen.findByRole('heading', { level: 1, name: 'Ship the thing' });

    const info = screen.getByRole('button', { name: 'What FireIntelligence looks at' });
    // The Day plan card has its own "i": find this one's by what it describes.
    const tip = document.getElementById(info.getAttribute('aria-describedby')!)!;
    expect(tip).toHaveAttribute('role', 'tooltip');
    expect(tip).toHaveTextContent('What FireIntelligence looks at');
    expect(tip).toHaveTextContent('Your focus, and what kind of plan this is');
    expect(tip).toHaveTextContent('Only when you ask');
    expect(tip).toHaveTextContent("The plan's name, description and drawings, and your other plans, stay out of it.");
    // A hover note now, not a click dialog.
    expect(screen.queryByRole('dialog', { name: /What FireIntelligence/ })).toBeNull();
  });

  it('should show the "i" as the cog is: on the title card\'s hover, on focus, and always without hover', async () => {
    render(<PlanLayout><div /></PlanLayout>);
    await screen.findByRole('heading', { level: 1, name: 'Ship the thing' });

    const wrapper = screen.getByRole('button', { name: 'What FireIntelligence looks at' }).parentElement!;
    expect(wrapper.className).toContain('opacity-0');
    expect(wrapper.className).toContain('group-hover/title:opacity-100');
    expect(wrapper.className).toContain('focus-within:opacity-100');
    expect(wrapper.className).toContain('[@media(hover:none)]:opacity-100');
    expect(wrapper.closest('.group\\/title')).not.toBeNull();
  });
});

describe('PlanLayout — a plan drawing, full screen (FS-KP5R3 R51)', () => {
  const drawingPath = '/plan/plan-1/d/item-1';

  it('should render only the drawing on its address, fetching none of the plan\'s blocks', async () => {
    route.path = drawingPath;
    render(
      <PlanLayout>
        <div data-testid="drawing" />
      </PlanLayout>
    );
    await act(async () => {});

    expect(screen.getByTestId('drawing')).toBeInTheDocument();
    expect(getPlan).not.toHaveBeenCalled();
    expect(getPlanLayout).not.toHaveBeenCalled();
    expect(getDayPlan).not.toHaveBeenCalled();
    expect(mounts.calendar).toBe(0);
  });

  it('should keep the blocks it showed, hidden, so plan → drawing → plan fetches them once', async () => {
    const { rerender } = render(
      <PlanLayout>
        <div data-testid="items" />
      </PlanLayout>
    );
    await screen.findByRole('heading', { name: 'Ship the thing' });
    await screen.findByTestId('calendar');

    route.path = drawingPath;
    rerender(
      <PlanLayout>
        <div data-testid="drawing" />
      </PlanLayout>
    );
    expect(screen.getByTestId('drawing')).toBeVisible();
    expect(screen.getByTestId('calendar')).not.toBeVisible();

    route.path = null;
    rerender(
      <PlanLayout>
        <div data-testid="items" />
      </PlanLayout>
    );
    expect(await screen.findByTestId('calendar')).toBeVisible();
    expect(screen.queryByTestId('drawing')).toBeNull();
    expect(getPlan).toHaveBeenCalledTimes(1);
    expect(getDayPlan).toHaveBeenCalledTimes(1);
    expect(getPlanLayout).toHaveBeenCalledTimes(1);
    expect(mounts.calendar).toBe(1);
  });
});

describe('PlanLayout edit mode (FS-QMRB1 R23–R32)', () => {
  const scheduleUp = moveSection(DEFAULT_LAYOUT, 'schedule', 'up');

  const page = (slot = 'items') => (
    <PlanLayout>
      <div data-testid={slot} />
    </PlanLayout>
  );

  /** Whether the Schedule now sits above the middle card. */
  const scheduleFirst = () =>
    Boolean(
      screen.getByTestId('calendar').compareDocumentPosition(screen.getByTestId('items')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    );

  /**
   * The title card's Customize layout, which lives behind its cog (FS-QMRB1
   * §Change: Plan settings cog): opens the cog's panel if it is shut.
   */
  const customize = () => {
    if (!screen.queryByRole('dialog', { name: 'Plan settings' })) {
      fireEvent.click(screen.getByRole('button', { name: 'Plan settings' }));
    }
    return screen.getByRole('button', { name: 'Customize layout' });
  };

  /** Renders the page and opens edit mode once the layout has loaded. */
  async function openEditor() {
    const user = userEvent.setup();
    const view = render(page());
    await waitFor(() => expect(customize()).toBeEnabled());
    await user.click(customize());
    return { user, ...view };
  }

  it('should disable Customize layout while the layout loads and after a failed read (R17, R23)', async () => {
    getPlanLayout.mockReturnValue(new Promise(() => {}));
    const loading = render(page());
    expect(customize()).toBeDisabled();
    loading.unmount();

    forgetPlanLayout();
    getPlanLayout.mockRejectedValue(new ApiError(undefined, 500));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(page());
    await screen.findByTestId('calendar');
    const button = customize();
    expect(button).toBeDisabled();
    expect(button.closest('[title]')).toHaveAttribute('title', "Your layout couldn't load.");
    quiet.mockRestore();
  });

  it("should open edit mode with arrows and the edit bar, and keep it across the plan's routes (R23–R25, R32)", async () => {
    const { rerender } = await openEditor();

    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();
    expect(customize()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Schedule up' })).toBeEnabled();

    rerender(page('milestone'));

    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Schedule up' })).toBeInTheDocument();
  });

  it('should show a move at once, then on Done send it straight away and leave edit mode (R29, R30)', async () => {
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));
    expect(scheduleFirst()).toBe(true);
    expect(setPlanLayout).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Done' }));

    expect(setPlanLayout).toHaveBeenCalledTimes(1);
    expect(setPlanLayout).toHaveBeenCalledWith(scheduleUp);
    expect(screen.queryByRole('button', { name: /^Move / })).toBeNull();
    expect(customize()).toBeInTheDocument();
  });

  it('should reset to the default with one PUT, stopping a widget it hides, and stay in edit mode (R22, R29)', async () => {
    getPlanLayout.mockResolvedValue({
      rows: [
        { section: 'day_plan', widgets: ['pomodoro'], side: 'right' },
        { section: 'items', widgets: [], side: 'right' },
        { section: 'schedule', widgets: [], side: 'right' },
        { section: 'videos', widgets: [], side: 'right' },
      ],
      hidden: ['scratchpad', 'today_tally', 'break_reminder'],
    });
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Reset to default' }));

    expect(pausePomodoro).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: 'Pomodoro' })).toBeNull();
    await waitFor(() => expect(setPlanLayout).toHaveBeenCalledWith(DEFAULT_LAYOUT), { timeout: 2000 });
    expect(setPlanLayout).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument();
  });

  it('should keep the arrangement when a save fails and send it again on Retry (R31)', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    setPlanLayout.mockRejectedValueOnce(new ApiError(undefined, 500));
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));
    expect(await screen.findByText("Couldn't save your layout.", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(scheduleFirst()).toBe(true);

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(setPlanLayout).toHaveBeenCalledTimes(2);
    expect(setPlanLayout).toHaveBeenLastCalledWith(scheduleUp);
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    quiet.mockRestore();
  });

  it("should say a refused layout couldn't be saved, offering Reset rather than Retry (R31)", async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    setPlanLayout.mockRejectedValueOnce(new ApiError({ code: 'VALIDATION_FAILED' } as never, 400));
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));

    expect(await screen.findByText("This layout couldn't be saved.", {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Reset to default' })).toBeInTheDocument();
    quiet.mockRestore();
  });

  it('should say so in a toast when the save sent on Done fails (R31)', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    setPlanLayout.mockRejectedValueOnce(new ApiError(undefined, 500));
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));

    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Couldn't save your layout." })),
    );
    quiet.mockRestore();
  });

  it('should end edit mode when the user leaves for another plan (R32)', async () => {
    const { rerender } = await openEditor();

    params.planId = 'plan-2';
    rerender(page());

    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    expect(customize()).toBeInTheDocument();
  });

  it('should open edit mode from ?edit=1 once the layout is ready, then drop the param without a history entry (R36)', async () => {
    let answer: (layout: unknown) => void = () => {};
    getPlanLayout.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    url.search = new URLSearchParams('edit=1&tab=items');
    render(page());

    await screen.findByRole('heading', { name: 'Ship the thing' });
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    expect(router.replace).not.toHaveBeenCalled();

    await act(async () => answer(DEFAULT_LAYOUT));

    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith('/plan/plan-1?tab=items', { scroll: false });
  });

  it('should open edit mode from ?edit=1 on arrival from another plan, past the reset on leaving (R32, R36)', async () => {
    const { rerender } = render(page());
    await waitFor(() => expect(customize()).toBeEnabled());

    params.planId = 'plan-2';
    url.search = new URLSearchParams('edit=1');
    rerender(page());

    expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith('/plan/plan-2', { scroll: false });
  });

  it('should open nothing from ?edit=1 after a failed read, and still drop the param (R17, R36)', async () => {
    getPlanLayout.mockRejectedValue(new ApiError(undefined, 500));
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    url.search = new URLSearchParams('edit=1');
    render(page());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/plan/plan-1', { scroll: false }));
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    expect(customize()).toBeDisabled();
    quiet.mockRestore();
  });

  it('should show "This plan isn\'t here" for ?edit=1 on a plan that 404s', async () => {
    getPlan.mockReset().mockRejectedValue(new ApiError(undefined, 404));
    url.search = new URLSearchParams('edit=1');
    render(page());

    expect(await screen.findByRole('heading', { name: "This plan isn't here" })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
  });

  it('should offer Reset to default in the toast when the save sent on Done is refused (R31)', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    setPlanLayout.mockRejectedValueOnce(new ApiError({ code: 'VALIDATION_FAILED' } as never, 400));
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));
    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "This layout couldn't be saved." })),
    );
    render(toast.mock.calls.at(-1)![0].action);
    await user.click(screen.getByRole('button', { name: 'Reset to default' }));

    await waitFor(() => expect(setPlanLayout).toHaveBeenLastCalledWith(DEFAULT_LAYOUT), { timeout: 2000 });
    expect(scheduleFirst()).toBe(false);
    quiet.mockRestore();
  });

  it('should hide Recommended videos, unmounting it, and fetch them once when shown again, saving once (R21, R28)', async () => {
    const { user } = await openEditor();
    await screen.findByRole('heading', { name: 'Recommended Videos' });
    getSuggestedVideos.mockClear();

    for (const name of ['Day plan', 'Items', 'Schedule']) {
      expect(screen.queryByRole('button', { name: `Hide ${name}` })).toBeNull();
    }
    await user.click(screen.getByRole('button', { name: 'Hide Recommended videos' }));

    expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
    expect(getSuggestedVideos).not.toHaveBeenCalled();
    const dayPlan = screen.getByRole('region', { name: 'Day plan' });

    await user.click(screen.getByRole('button', { name: 'Show Recommended videos' }));

    expect(await screen.findByRole('heading', { name: 'Recommended Videos' })).toBeInTheDocument();
    expect(getSuggestedVideos).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Show Recommended videos' })).toBeNull();
    // The other blocks stayed put across the hide and the show (R20).
    expect(mounts).toEqual({ todo: 0, calendar: 1 });
    expect(screen.getByRole('region', { name: 'Day plan' })).toBe(dayPlan);
    // Both changes inside the debounce window: one PUT of where they ended.
    await waitFor(() => expect(setPlanLayout).toHaveBeenCalledWith(DEFAULT_LAYOUT), { timeout: 2000 });
    expect(setPlanLayout).toHaveBeenCalledTimes(1);
  });

  it("should send focus to Show after a hide, and to the shown block's handle after Show (R25, R28)", async () => {
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Hide Recommended videos' }));
    expect(screen.getByRole('button', { name: 'Show Recommended videos' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Show Recommended videos' }));
    expect(screen.getByRole('group', { name: 'Arrange Recommended videos' })).toHaveFocus();
  });

  it('should render nothing from a videos answer that lands after they were hidden (R21, R28)', async () => {
    let answer!: (videos: unknown[]) => void;
    getSuggestedVideos.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { user } = await openEditor();
    await screen.findByText('Loading video suggestions...');

    await user.click(screen.getByRole('button', { name: 'Hide Recommended videos' }));
    await act(async () => answer([{ title: 'Late video', url: 'https://youtu.be/aaaaaaaaaaa' }]));

    expect(screen.queryByAltText('Late video')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
  });

  it("should call a hidden widget's on-hidden action once, and nothing for a widget without one (R22, R28)", async () => {
    getPlanLayout.mockResolvedValue({
      rows: [
        { section: 'day_plan', widgets: ['pomodoro'], side: 'right' },
        { section: 'items', widgets: [], side: 'right' },
        { section: 'schedule', widgets: [], side: 'right' },
        { widgets: ['today_tally'], side: 'right' },
      ],
      hidden: ['videos', 'scratchpad', 'break_reminder'],
    });
    const { user } = await openEditor();

    await user.click(screen.getByRole('button', { name: 'Hide Today' }));
    expect(pausePomodoro).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Hide Pomodoro' }));
    expect(pausePomodoro).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: 'Pomodoro' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Show Pomodoro' }));
    expect(screen.getByRole('region', { name: 'Pomodoro' })).toBeInTheDocument();
    expect(pausePomodoro).toHaveBeenCalledTimes(1);
  });
  // A drag (R33) goes through the same change and save path as an arrow (R30).
  it('should move a dragged section into the slot it is dropped on and save it like an arrow move (R30, R33)', async () => {
    const { user } = await openEditor();
    const target: DropTarget = { kind: 'between', index: 1 };

    act(() => dnd.props!.onDragStart!({ active: { id: 'schedule', data: { current: {} } } } as never));
    expect(document.querySelector(`[data-slot="${slotKey(target)}"]`)).not.toBeNull();
    act(() =>
      dnd.props!.onDragEnd!({
        active: { id: 'schedule', data: { current: {} } },
        over: { id: slotKey(target), data: { current: { target } } },
      } as never),
    );

    expect(scheduleFirst()).toBe(true);
    expect(document.querySelector('[data-slot]')).toBeNull();
    expect(setPlanLayout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Done' }));
    expect(setPlanLayout).toHaveBeenCalledTimes(1);
    expect(setPlanLayout).toHaveBeenCalledWith(scheduleUp);
    expect(mounts).toEqual({ todo: 0, calendar: 1 });
  });

  describe('without video_recommendations, as a guest (FS-Y3QMN R34)', () => {
    beforeEach(() => entitlements.off.add('video_recommendations'));

    it('should render no Recommended videos and fetch none, though the stored layout shows them, saving nothing', async () => {
      render(page());

      await screen.findByTestId('calendar');
      expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
      expect(getSuggestedVideos).not.toHaveBeenCalled();
      expect(setPlanLayout).not.toHaveBeenCalled();
    });

    it('should list Recommended videos as members only, with no Show or grip, and save a reset with it hidden', async () => {
      const { user } = await openEditor();

      const entry = within(screen.getByRole('list', { name: 'Hidden' })).getByText('Recommended videos').closest('li')!;
      expect(entry).toHaveTextContent('Members only · sign up free');
      expect(within(entry).getByRole('link', { name: 'sign up free' })).toHaveAttribute('href', '/auth?tab=signup');
      expect(screen.queryByRole('button', { name: 'Show Recommended videos' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Hide Recommended videos' })).toBeNull();
      expect(document.querySelector('[data-grip="videos"]')).toBeNull();

      await user.click(screen.getByRole('button', { name: 'Reset to default' }));

      await waitFor(() => expect(setPlanLayout).toHaveBeenCalledTimes(1), { timeout: 2000 });
      const saved = setPlanLayout.mock.calls[0][0] as typeof DEFAULT_LAYOUT;
      expect(saved.rows).toEqual([section('day_plan'), section('items'), section('schedule')]);
      expect(saved.hidden).toContain('videos');
      expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
      expect(getSuggestedVideos).not.toHaveBeenCalled();
    });

    it('should save a move with Recommended videos still hidden, though the stored layout shows them', async () => {
      const { user } = await openEditor();

      await user.click(screen.getByRole('button', { name: 'Move Schedule up' }));
      await user.click(screen.getByRole('button', { name: 'Done' }));

      expect(setPlanLayout).toHaveBeenCalledTimes(1);
      const saved = setPlanLayout.mock.calls[0][0] as typeof DEFAULT_LAYOUT;
      expect(saved.rows).toEqual([section('day_plan'), section('schedule'), section('items')]);
      expect(saved.hidden).toContain('videos');
      expect(getSuggestedVideos).not.toHaveBeenCalled();
    });
  });

  // Before the read lands the context answers as a member, every feature on,
  // so a guest would see Recommended videos and could save them showing. The
  // page waits for the read instead (FS-Y3QMN R34, R42, R45).
  describe('before the entitlements read lands (FS-Y3QMN R42, R45)', () => {
    beforeEach(() => entitlements.setStatus('pending'));

    it('should mount no Recommended videos, fetch none, save nothing and offer no Customize layout', async () => {
      render(page());

      await screen.findByRole('heading', { name: 'Ship the thing' });
      await screen.findByTestId('calendar');
      expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
      expect(getSuggestedVideos).not.toHaveBeenCalled();
      expect(customize()).toBeDisabled();
      expect(setPlanLayout).not.toHaveBeenCalled();
    });

    it('should hold ?edit=1 until the read lands, then open edit mode and drop the param', async () => {
      url.search = new URLSearchParams('edit=1');
      const { rerender } = render(page());

      await screen.findByTestId('calendar');
      expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
      expect(router.replace).not.toHaveBeenCalled();

      entitlements.setStatus('loaded');
      rerender(page());

      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(router.replace).toHaveBeenCalledWith('/plan/plan-1', { scroll: false });
    });
  });

  // A failed read leaves the member state (FS-Y3QMN R42, §Edge States): Customize
  // layout isn't locked and the server still refuses what the role lacks. Only
  // Recommended videos waits for a read that succeeds (R45).
  describe('after the entitlements read fails (FS-Y3QMN R42, R45)', () => {
    beforeEach(() => entitlements.setStatus('failed'));

    it('should offer Customize layout, and mount no Recommended videos and fetch none', async () => {
      render(page());

      await screen.findByTestId('calendar');
      await waitFor(() => expect(customize()).toBeEnabled());
      expect(screen.queryByRole('heading', { name: 'Recommended Videos' })).toBeNull();
      expect(getSuggestedVideos).not.toHaveBeenCalled();
    });

    it('should open edit mode from ?edit=1 and drop the param', async () => {
      url.search = new URLSearchParams('edit=1');
      render(page());

      expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
      expect(router.replace).toHaveBeenCalledWith('/plan/plan-1', { scroll: false });
    });
  });

  it('should offer nothing to drag outside edit mode (R33)', async () => {
    getPlanLayout.mockResolvedValue({
      rows: [{ section: 'day_plan', widgets: ['pomodoro'], side: 'right' }, ...DEFAULT_LAYOUT.rows.slice(1)],
      hidden: ['videos', 'scratchpad', 'today_tally', 'break_reminder'],
    });
    render(page());
    await screen.findByRole('region', { name: 'Pomodoro' });

    expect(document.querySelector('[data-grip]')).toBeNull();
    expect(document.querySelector('[data-slot]')).toBeNull();
  });
});
