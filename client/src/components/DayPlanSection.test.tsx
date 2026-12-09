import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DayPlanSection from './DayPlanSection';
import { toDateOnly } from '@/lib/itemDates';
import { ApiError } from '@/api/client';
import { deferred, settle } from '@/test/async';

/**
 * The Day plan section on the plan page (FS-02JBZ R62–R74). It reads the day
 * plan for the browser-local date (never generating it), resolves it against
 * the plan's live long-term items, and acts on those items through the
 * existing endpoints.
 */

const fetchChecklist = vi.fn();
const createChecklistItem = vi.fn();
const updateChecklistItem = vi.fn();
const getDayPlan = vi.fn();
const planMyDay = vi.fn();
const tickDayPlanEntry = vi.fn();
const untickDayPlanEntry = vi.fn();
const setItemRevisions = vi.fn();
const setDayPlanSettings = vi.fn();
const getCustomDayPlan = vi.fn();
const addCustomDayPlanEntry = vi.fn();
const removeCustomDayPlanEntry = vi.fn();
const listDayPlanCandidates = vi.fn();

vi.mock('@/services/api', () => ({
  fetchChecklist: (...a: unknown[]) => fetchChecklist(...a),
  createChecklistItem: (...a: unknown[]) => createChecklistItem(...a),
  updateChecklistItem: (...a: unknown[]) => updateChecklistItem(...a),
}));

vi.mock('@/api/insights', () => ({
  getDayPlan: (...a: unknown[]) => getDayPlan(...a),
  planMyDay: (...a: unknown[]) => planMyDay(...a),
  tickDayPlanEntry: (...a: unknown[]) => tickDayPlanEntry(...a),
  untickDayPlanEntry: (...a: unknown[]) => untickDayPlanEntry(...a),
  setItemRevisions: (...a: unknown[]) => setItemRevisions(...a),
  setDayPlanSettings: (...a: unknown[]) => setDayPlanSettings(...a),
  getCustomDayPlan: (...a: unknown[]) => getCustomDayPlan(...a),
  addCustomDayPlanEntry: (...a: unknown[]) => addCustomDayPlanEntry(...a),
  removeCustomDayPlanEntry: (...a: unknown[]) => removeCustomDayPlanEntry(...a),
  listDayPlanCandidates: (...a: unknown[]) => listDayPlanCandidates(...a),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const item = (id: string, extra: Partial<Record<string, unknown>> = {}) => ({
  id,
  description: `item ${id}`,
  done: false,
  archived: false,
  scope: 'longterm',
  type: 'task',
  planId: 'plan-1',
  ...extra,
});

const ITEMS = [
  item('M1', { description: 'Ship the beta' }),
  item('S1', { parentId: 'M1', description: 'Write the release notes' }),
  item('S2', { parentId: 'M1', description: 'Fix the login bug', done: true }),
  item('S3', { parentId: 'M1', description: 'Old idea', archived: true }),
];

const DRAWN_AT = '2026-10-25T07:00:00Z';
const today = () => toDateOnly(new Date());

const STEP = {
  id: 'e-step',
  kind: 'existing_item',
  itemId: 'S1',
  parentItemId: 'M1',
  text: 'Write the release notes',
  reason: 'The beta needs notes before it ships',
  minutes: 25,
  ticked: false,
};
const NEW = {
  id: 'e-new',
  kind: 'new_step',
  parentItemId: 'M1',
  text: 'Book a demo slot',
  reason: 'Nothing is scheduled yet',
  ticked: false,
};
const DONE = {
  id: 'e-done',
  kind: 'existing_item',
  itemId: 'S2',
  parentItemId: 'M1',
  text: 'Fix the login bug',
  reason: 'It blocks sign-ups',
  ticked: false,
};

const planned = (
  groups: { label: string; entries: unknown[] }[],
  extra: Record<string, unknown> = {}
) => ({
  planId: 'plan-1',
  date: today(),
  status: 'planned',
  source: 'ai',
  generatedAt: DRAWN_AT,
  refreshesRemaining: 3,
  groups,
  settings: { asked: true },
  ...extra,
});

const notPlanned = (extra: Record<string, unknown> = {}) => ({
  planId: 'plan-1',
  date: today(),
  status: 'not_planned',
  refreshesRemaining: 3,
  groups: [],
  // Asked already, so the card is the plain one; the first ask overrides it.
  settings: { asked: true },
  ...extra,
});

/** My day (FS-QVWTD R14): `not_planned` until its first add. */
const myDay = (entries: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  planId: 'plan-1',
  date: today(),
  status: entries.length ? 'planned' : 'not_planned',
  entries,
  ...extra,
});

const PLAN = planned([
  { label: 'Release', entries: [STEP, NEW] },
  { label: 'Bugs', entries: [DONE] },
]);

/** PLAN, sized to `dailyMinutes` a day, or to a typical day when omitted. */
const withMinutes = (dailyMinutes?: number) =>
  planned(PLAN.groups, {
    settings: dailyMinutes ? { asked: true, dailyMinutes } : { asked: true },
  });

/** A failure the section must read by its code; `detail` is prose it ignores. */
const apiError = (code: string, status: number, detail?: string) =>
  new ApiError({ code, status, ...(detail ? { detail } : {}) } as never, status);
const unavailable = (detail?: string) => apiError('SERVICE_UNAVAILABLE', 503, detail);
const notFound = (detail?: string) => apiError('NOT_FOUND', 404, detail);
const limitReached = () =>
  apiError('BRIEF_REFRESH_LIMIT_REACHED', 429, 'prose that may change');

/** Add on the demo-slot new step creates S9 under M1. */
const createsDemoSlot = () =>
  createChecklistItem.mockResolvedValue(
    item('S9', { parentId: 'M1', description: 'Book a demo slot' })
  );

// ---------------------------------------------------------------------------
// Rendering and queries
// ---------------------------------------------------------------------------

const mount = () => render(<DayPlanSection planId="plan-1" />);

/** Mounts the section and waits until the day plan shows `ready`. */
const renderSection = async (ready = 'Write the release notes') => {
  const view = mount();
  await screen.findByText(ready);
  return view;
};

const section = () => screen.getByRole('region', { name: 'Day plan' });
const planAgain = () => screen.getByRole('button', { name: /^(Plan again|Planning)/ });
const tip = () => screen.getByRole('tooltip');
const cog = () => screen.queryByRole('button', { name: 'Day plan settings' });
const QUESTION = 'How much time do you have for this plan each day?';
/** The unplanned card's FireIntelligence action (FS-QVWTD R27, A4): Plan my day renamed. */
const COOK = /^Cook up my day/;
const cookUp = () => screen.findByRole('button', { name: COOK });

/** The tab regains focus, which is when the section re-reads. */
const refocus = () =>
  act(async () => {
    window.dispatchEvent(new Event('focus'));
  });

/** Fakes only the date, so the clock reads `now` while timers stay real. */
const freezeDate = (now: Date) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
};

beforeEach(() => {
  window.localStorage.clear();
  fetchChecklist.mockReset().mockResolvedValue(ITEMS);
  getDayPlan.mockReset().mockResolvedValue(PLAN);
  getCustomDayPlan.mockReset().mockResolvedValue(myDay());
  addCustomDayPlanEntry.mockReset();
  removeCustomDayPlanEntry.mockReset().mockResolvedValue(undefined);
  listDayPlanCandidates.mockReset().mockResolvedValue([]);
  planMyDay.mockReset();
  setDayPlanSettings.mockReset();
  createChecklistItem.mockReset();
  updateChecklistItem.mockReset();
  // The server echoes the entry back, ticked (R25).
  tickDayPlanEntry
    .mockReset()
    .mockImplementation(async (id: string, itemId?: string) => ({
      ...[STEP, NEW, DONE].find((e) => e.id === id),
      ...(itemId ? { kind: 'existing_item', itemId } : {}),
      ticked: true,
    }));
  untickDayPlanEntry.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('DayPlanSection', () => {
  it('should read the day plan for the browser-local date and the long-term items, never planning on mount', async () => {
    await renderSection();
    expect(getDayPlan).toHaveBeenCalledWith('plan-1', today());
    expect(fetchChecklist).toHaveBeenCalledWith('plan-1', 'longterm');
    expect(planMyDay).not.toHaveBeenCalled();
  });

  describe('My day (FS-QVWTD R26–R32)', () => {
    /** My day's entry for S1, the same item as FireIntelligence's STEP. */
    const MINE = {
      id: 'c-1',
      kind: 'existing_item',
      itemId: 'S1',
      parentItemId: 'M1',
      text: 'Write the release notes',
      reason: '',
      ticked: false,
    };
    /** My day's entries for the milestone itself and for the done S2. */
    const MILESTONE = { ...MINE, id: 'c-2', itemId: 'M1', parentItemId: undefined, text: 'Ship the beta' };
    const MINE_DONE = { ...MINE, id: 'c-3', itemId: 'S2', text: 'Fix the login bug' };
    const switchTo = (name: string) =>
      userEvent.click(
        within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name })
      );
    const myDayList = () => screen.getByRole('list', { name: 'My day' });
    /** My day's rows by their to-do's text, in order. */
    const rowTexts = () =>
      within(myDayList())
        .getAllByRole('button', { name: /^Remove / })
        .map((b) => b.getAttribute('aria-label')!.replace(/^Remove /, ''));

    it('should show My day and the switch after the first add, never planning', async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      listDayPlanCandidates.mockResolvedValue([
        { itemId: 'S1', text: 'Write the release notes', parentItemId: 'M1', parentText: 'Ship the beta' },
      ]);
      addCustomDayPlanEntry.mockResolvedValue(myDay([MINE]));
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Build it myself' }));
      await userEvent.click(
        await screen.findByRole('button', { name: /^Write the release notes/ })
      );

      expect(addCustomDayPlanEntry).toHaveBeenCalledWith('plan-1', today(), 'S1');
      expect(await within(myDayList()).findByText('Write the release notes')).toBeTruthy();
      const plans = screen.getByRole('group', { name: 'Plan' });
      expect(within(plans).getByRole('button', { name: 'My day' })).toHaveAttribute('aria-pressed', 'true');
      // The AI's name with its mark, read without it (D1, R23).
      const fire = within(plans).getByRole('button', { name: 'FireIntelligence' });
      expect(fire).toHaveTextContent('FireIntelligence™');
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
      expect(planMyDay).not.toHaveBeenCalled();
    });

    describe('a snapshot with its own state (FS-QVWTD §Change: My day keeps its own state)', () => {
      it("should tick a done to-do's row for today without offering to mark it done again", async () => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(myDay([MINE_DONE]));
        tickDayPlanEntry.mockResolvedValue({ ...MINE_DONE, ticked: true });
        mount();
        await screen.findByRole('list', { name: 'My day' });

        await userEvent.click(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Fix the login bug' })
        );

        expect(tickDayPlanEntry).toHaveBeenCalledWith('c-3', undefined);
        expect(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Fix the login bug' })
        ).toBeChecked();
        expect(screen.queryByText(/Also mark/)).toBeNull();
      });
    });

    it('should default to FireIntelligence when both exist, remember a switch, and keep the cog to FireIntelligence', async () => {
      getCustomDayPlan.mockResolvedValue(myDay([MINE]));
      const first = await renderSection();
      expect(screen.getByRole('button', { name: 'FireIntelligence' })).toHaveAttribute('aria-pressed', 'true');
      expect(cog()).toBeTruthy();

      await switchTo('My day');

      expect(within(myDayList()).getByText('Write the release notes')).toBeTruthy();
      expect(cog()).toBeNull();
      first.unmount();

      mount();
      await screen.findByRole('list', { name: 'My day' });
      expect(screen.getByRole('button', { name: 'My day' })).toHaveAttribute('aria-pressed', 'true');
    });

    describe('Remove (R31)', () => {
      beforeEach(() => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(myDay([{ ...MINE, ticked: true }]));
      });
      const removeIt = async () => {
        mount();
        await screen.findByRole('list', { name: 'My day' });
        await userEvent.click(screen.getByRole('button', { name: 'Remove Write the release notes' }));
      };

      it('should take the row out at once and leave its tick alone', async () => {
        const call = deferred<void>();
        removeCustomDayPlanEntry.mockReturnValue(call.promise);
        await removeIt();

        expect(screen.queryByText('Write the release notes')).toBeNull();
        expect(removeCustomDayPlanEntry).toHaveBeenCalledWith('c-1');
        await act(async () => call.resolve());
        expect(screen.getByText('Nothing in My day yet.')).toBeTruthy();
        // The emptied plan still exists, so the switch stays (S3).
        expect(screen.getByRole('group', { name: 'Plan' })).toBeTruthy();
        expect(untickDayPlanEntry).not.toHaveBeenCalled();
      });

      it('should bring the row back with a quiet note when the call fails', async () => {
        removeCustomDayPlanEntry.mockRejectedValue(unavailable('not found, prose that may change'));
        await removeIt();

        expect(await screen.findByText(/Couldn.t remove it/)).toBeTruthy();
        expect(within(myDayList()).getByText('Write the release notes')).toBeTruthy();
      });

      it('should not bring a removed row back from a re-read taken before the Remove (R79)', async () => {
        const reread = deferred<unknown>();
        getCustomDayPlan
          .mockResolvedValueOnce(myDay([MINE, MILESTONE]))
          .mockReturnValueOnce(reread.promise);
        // A refused tick re-reads both plans quietly.
        tickDayPlanEntry.mockRejectedValue(
          apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change')
        );
        mount();
        await screen.findByRole('list', { name: 'My day' });

        fireEvent.click(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Ship the beta' })
        );
        await waitFor(() => expect(getCustomDayPlan).toHaveBeenCalledTimes(2));
        await userEvent.click(screen.getByRole('button', { name: 'Remove Write the release notes' }));
        await act(async () => reread.resolve(myDay([MINE, MILESTONE])));

        expect(rowTexts()).toEqual(['Ship the beta']);
      });
    });

    describe('an add that lands late (R35)', () => {
      /** Opens the picker on My day and starts adding the milestone, held. */
      const startAdding = async () => {
        const call = deferred<unknown>();
        addCustomDayPlanEntry.mockReturnValue(call.promise);
        listDayPlanCandidates.mockResolvedValue([{ itemId: 'M1', text: 'Ship the beta' }]);
        await screen.findByRole('list', { name: 'My day' });
        await userEvent.click(screen.getByRole('button', { name: 'Add to-dos' }));
        await userEvent.click(await screen.findByRole('button', { name: /^Ship the beta/ }));
        expect(addCustomDayPlanEntry).toHaveBeenCalledWith('plan-1', today(), 'M1');
        return call;
      };

      beforeEach(() => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
      });

      it('should not bring back a row removed while the add was in flight', async () => {
        mount();
        const call = await startAdding();

        await userEvent.click(screen.getByRole('button', { name: 'Remove Write the release notes' }));
        // The server read My day before the remove reached it.
        await act(async () => call.resolve(myDay([MINE, MILESTONE])));

        expect(rowTexts()).toEqual(['Ship the beta']);
      });

      it("should drop yesterday's add when it lands after local midnight", async () => {
        freezeDate(new Date(2026, 9, 25, 23, 59));
        getCustomDayPlan.mockResolvedValue(myDay([MINE], { date: '2026-10-25' }));
        mount();
        const call = await startAdding();

        getDayPlan.mockResolvedValue(notPlanned({ date: '2026-10-26' }));
        getCustomDayPlan.mockResolvedValue(myDay([], { date: '2026-10-26' }));
        vi.setSystemTime(new Date(2026, 9, 26, 0, 1));
        await refocus();
        expect(await cookUp()).toBeTruthy();
        await act(async () =>
          call.resolve(myDay([MINE, MILESTONE], { date: '2026-10-25' }))
        );
        await settle();

        expect(await cookUp()).toBeTruthy();
        expect(screen.queryByRole('list', { name: 'My day' })).toBeNull();
      });
    });

    describe('one item, two rows (R32, D8)', () => {
      const tickIn = (list: HTMLElement) =>
        within(list).getByRole('checkbox', { name: 'Done for today: Write the release notes' });
      const fireTick = () =>
        screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' });

      it('should lock both rows of an item while its tick is in flight', async () => {
        const land = deferred<unknown>();
        tickDayPlanEntry.mockReturnValue(land.promise);
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        await renderSection();
        await switchTo('My day');

        await userEvent.click(tickIn(myDayList()));
        await switchTo('FireIntelligence');

        expect(fireTick()).toBeChecked();
        expect(fireTick()).toBeDisabled();
        await act(async () => land.resolve({ ...MINE, ticked: true }));
        expect(fireTick()).not.toBeDisabled();
        expect(tickDayPlanEntry).toHaveBeenCalledTimes(1);
      });
    });

    it('should show a tick made in one plan on the same item in the other, without a re-read (R32)', async () => {
      getCustomDayPlan.mockResolvedValue(myDay([MINE]));
      tickDayPlanEntry.mockResolvedValue({ ...MINE, ticked: true });
      await renderSection();
      await switchTo('My day');

      await userEvent.click(
        within(myDayList()).getByRole('checkbox', { name: 'Done for today: Write the release notes' })
      );
      expect(tickDayPlanEntry).toHaveBeenCalledWith('c-1', undefined);
      await switchTo('FireIntelligence');

      expect(
        screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' })
      ).toBeChecked();
      expect(getDayPlan).toHaveBeenCalledTimes(1);
      expect(getCustomDayPlan).toHaveBeenCalledTimes(1);
    });

    it('should fail the whole card quietly when My day cannot be read (S10)', async () => {
      getCustomDayPlan.mockRejectedValue(unavailable());
      mount();

      expect(await screen.findByText(/Couldn.t load the day plan/)).toBeTruthy();
      expect(screen.queryByText('Write the release notes')).toBeNull();
    });
  });

  describe('not planned (R65)', () => {
    beforeEach(() => {
      getDayPlan.mockResolvedValue(notPlanned());
    });

    it('should offer Cook up my day and plan only when it is pressed', async () => {
      planMyDay.mockResolvedValue(PLAN);
      mount();
      const button = await cookUp();
      expect(planMyDay).not.toHaveBeenCalled();

      await userEvent.click(button);

      expect(planMyDay).toHaveBeenCalledTimes(1);
      expect(planMyDay).toHaveBeenCalledWith('plan-1', today());
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByRole('button', { name: COOK })).toBeNull();
    });
  });

  describe('the first ask, hours a day (R108–R112)', () => {
    const neverAsked = (extra: Record<string, unknown> = {}) =>
      notPlanned({ settings: { asked: false }, ...extra });
    const chips = () => within(screen.getByRole('group', { name: QUESTION }));

    /** Mounts and presses Cook up my day, which asks first (FS-QVWTD S4). */
    const mountAsking = async () => {
      const view = mount();
      await userEvent.click(await cookUp());
      return view;
    };

    /** Mounts on the first ask and answers it with the chip named `label`. */
    const answer = async (label: string) => {
      const view = await mountAsking();
      await screen.findByRole('group', { name: QUESTION });
      await userEvent.click(chips().getByRole('button', { name: label }));
      return view;
    };

    beforeEach(() => {
      getDayPlan.mockResolvedValue(neverAsked());
    });

    it('should ask only once Cook up my day is pressed, with five chips, a quiet skip and Build it myself', async () => {
      mount();
      await cookUp();
      expect(screen.queryByText(QUESTION)).toBeNull();
      await userEvent.click(await cookUp());
      const group = await screen.findByRole('group', { name: QUESTION });
      expect(within(group).getAllByRole('button')).toHaveLength(5);
      expect(screen.getByRole('button', { name: 'Skip, plan anyway' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Build it myself' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: COOK })).toBeNull();
      expect(screen.queryByText(/haven.t planned today/i)).toBeNull();
      expect(setDayPlanSettings).not.toHaveBeenCalled();
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it('should save the chip then plan, once each and in that order, in one click', async () => {
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 60 });
      planMyDay.mockResolvedValue(withMinutes(60));
      await answer('1 hour');

      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
      expect(setDayPlanSettings).toHaveBeenCalledWith('plan-1', 60);
      expect(planMyDay).toHaveBeenCalledTimes(1);
      expect(planMyDay).toHaveBeenCalledWith('plan-1', today());
      expect(setDayPlanSettings.mock.invocationCallOrder[0]).toBeLessThan(
        planMyDay.mock.invocationCallOrder[0]
      );
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByText(QUESTION)).toBeNull();
    });
    it('should not ask once asked, so a later not-planned read shows the plain card', async () => {
      freezeDate(new Date(2026, 9, 25, 23, 0));
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 120 });
      planMyDay.mockResolvedValue(PLAN);
      await answer('2 hours');
      await screen.findByText('Write the release notes');

      // The next day's read: the server recorded the answer (R94).
      getDayPlan.mockResolvedValue(
        notPlanned({
          date: '2026-10-26',
          settings: { asked: true, dailyMinutes: 120 },
        })
      );
      vi.setSystemTime(new Date(2026, 9, 26, 8, 0));
      await refocus();

      expect(await cookUp()).toBeTruthy();
      expect(screen.queryByText(QUESTION)).toBeNull();
    });

    it('should still plan when the save fails, say so quietly, and match the code not the detail (R110)', async () => {
      setDayPlanSettings.mockRejectedValue(unavailable('not found, prose that may change'));
      planMyDay.mockResolvedValue(PLAN);
      await answer('3 hours');

      expect(planMyDay).toHaveBeenCalledTimes(1);
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(
        screen.getByText(
          "Couldn't save your hours, so this plan uses a typical day."
        )
      ).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('should ask again when both the save and the draw fail, and send the chosen answer again on retry (R110)', async () => {
      setDayPlanSettings
        .mockRejectedValueOnce(unavailable())
        .mockResolvedValueOnce({ asked: true, dailyMinutes: 60 });
      planMyDay.mockRejectedValueOnce(unavailable()).mockResolvedValueOnce(withMinutes(60));
      await answer('1 hour');
      await screen.findByText(/Couldn.t plan your day/);
      expect(screen.getByRole('group', { name: QUESTION })).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));

      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(setDayPlanSettings.mock.calls).toEqual([
        ['plan-1', 60],
        ['plan-1', 60],
      ]);
      expect(planMyDay).toHaveBeenCalledTimes(2);
      expect(setDayPlanSettings.mock.invocationCallOrder[1]).toBeLessThan(
        planMyDay.mock.invocationCallOrder[1]
      );
      expect(screen.queryByText(/Couldn.t save your hours/)).toBeNull();
    });
  });

  describe('the tooltip and the cog, hours a day (R114–R118)', () => {
    const openSettings = async () => {
      await userEvent.click(
        await screen.findByRole('button', { name: 'Day plan settings' })
      );
    };
    /** Mounts on PLAN sized to `dailyMinutes` (unset when omitted) and opens the cog. */
    const openCogOn = async (dailyMinutes?: number) => {
      getDayPlan.mockResolvedValue(withMinutes(dailyMinutes));
      const view = mount();
      await openSettings();
      return view;
    };
    const more = () => screen.getByRole('button', { name: 'More time' });
    const less = () => screen.getByRole('button', { name: 'Less time' });
    const readout = () => screen.getByRole('status', { name: 'Hours a day' });

    /** Every save lands at once, echoing what it was sent. */
    const echo = () =>
      setDayPlanSettings.mockImplementation(
        async (_: string, dailyMinutes: number | null) =>
          dailyMinutes === null ? { asked: true } : { asked: true, dailyMinutes }
      );
    /** Saves held open until the test settles each one, in order. */
    const heldSaves = () => {
      const pending: { ok: () => void; fail: (err: unknown) => void }[] = [];
      setDayPlanSettings.mockImplementation(
        (_: string, dailyMinutes: number) =>
          new Promise((resolve, reject) =>
            pending.push({
              ok: () => resolve({ asked: true, dailyMinutes }),
              fail: reject,
            })
          )
      );
      return pending;
    };

    it('should show the cog beside Hide only once the day plan has loaded, and swap the body for the settings view', async () => {
      const read = deferred<unknown>();
      getDayPlan.mockReturnValue(read.promise);
      mount();
      expect(cog()).toBeNull();

      await act(async () => read.resolve(PLAN));
      await screen.findByText('Write the release notes');
      // In the header's control cluster, next to Hide.
      expect(cog()!.parentElement).toBe(
        screen.getByRole('button', { name: 'Hide' }).parentElement
      );

      await userEvent.click(cog()!);
      expect(screen.queryByText('Write the release notes')).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Back to day plan' }));
      expect(screen.getByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByText('Hours a day')).toBeNull();
    });

    it.each([
      ['+', more],
    ])('should set 2 hours on a first %s from unset, save 120, and update the tooltip without planning', async (_key, press) => {
      echo();
      await openCogOn();
      expect(readout()).toHaveTextContent('Typical day');

      await userEvent.click(press());

      expect(readout()).toHaveTextContent('2 hours');
      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
      expect(setDayPlanSettings).toHaveBeenCalledWith('plan-1', 120);
      await waitFor(() =>
        expect(tip()).toHaveTextContent(
          'Sized for 2 hours a day. Change it with the cog.'
        )
      );
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it.each([
      { bound: '30 minutes', to: 30, from: 60, fromLabel: '1 hour', press: less, back: more },
    ])(
      'should step by 30 minutes and stop at $bound',
      async ({ bound, to, from, fromLabel, press, back }) => {
        echo();
        await openCogOn(from);
        expect(readout()).toHaveTextContent(fromLabel);

        await userEvent.click(press());
        expect(readout()).toHaveTextContent(bound);
        expect(setDayPlanSettings).toHaveBeenLastCalledWith('plan-1', to);
        expect(press()).toBeDisabled();
        expect(back()).toBeEnabled();

        await userEvent.click(back());
        expect(readout()).toHaveTextContent(fromLabel);
        expect(setDayPlanSettings).toHaveBeenLastCalledWith('plan-1', from);
      }
    );
    it('should send fast presses one after another, the last value pressed winning', async () => {
      const pending = heldSaves();
      await openCogOn(120);

      await userEvent.click(more());
      await userEvent.click(more());
      await userEvent.click(more());
      expect(readout()).toHaveTextContent('3½ hours');
      // One request at a time: the next waits for the one before.
      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);

      for (let i = 0; i < 3; i++) {
        await waitFor(() => expect(pending.length).toBe(i + 1));
        await act(async () => pending[i].ok());
      }

      expect(setDayPlanSettings.mock.calls.map((c) => c[1])).toEqual([
        150, 180, 210,
      ]);
      expect(readout()).toHaveTextContent('3½ hours');
      expect(tip()).toHaveTextContent('Sized for 3½ hours a day.');
    });

    it('should revert to the last saved value and say so quietly when a save fails, by code', async () => {
      setDayPlanSettings.mockRejectedValue(unavailable('not found, prose that may change'));
      await openCogOn(120);
      await userEvent.click(more());

      expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
      expect(readout()).toHaveTextContent('2 hours');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(tip()).toHaveTextContent('Sized for 2 hours a day.');

      // The next press clears it.
      echo();
      await userEvent.click(more());
      await waitFor(() =>
        expect(screen.queryByText("Couldn't save. Try again.")).toBeNull()
      );
      expect(readout()).toHaveTextContent('2½ hours');
    });
    it('should render nothing and drop the presses still queued once a save says the plan is not reachable (R70)', async () => {
      const pending = heldSaves();
      const { container } = await openCogOn(120);
      await userEvent.click(more());
      await userEvent.click(more());
      await userEvent.click(more());

      await act(async () => pending[0].fail(notFound()));
      await waitFor(() => expect(container).toBeEmptyDOMElement());
      // Let anything still queued run, were it going to.
      await settle(0);
      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
    });

    it('should count a cog save as asked, so Cook up my day asks nothing after (R118)', async () => {
      echo();
      getDayPlan.mockResolvedValue(notPlanned({ settings: { asked: false } }));
      planMyDay.mockResolvedValue(PLAN);
      mount();
      await cookUp();
      await openSettings();
      await userEvent.click(more());
      await waitFor(() => expect(setDayPlanSettings).toHaveBeenCalledTimes(1));
      await userEvent.click(screen.getByRole('button', { name: 'Back to day plan' }));
      expect(planMyDay).not.toHaveBeenCalled();

      await userEvent.click(await cookUp());

      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByText(QUESTION)).toBeNull();
      expect(planMyDay).toHaveBeenCalledTimes(1);
    });
  });

  describe('planned (R66, R67)', () => {
    it('should render groups in order with labels, milestone names, text, reasons and minutes', async () => {
      mount();
      expect(screen.getByTestId('day-plan-skeleton')).toBeTruthy();
      await screen.findByText('Write the release notes');
      expect(screen.queryByTestId('day-plan-skeleton')).toBeNull();

      const labels = within(section()).getAllByRole('heading', { level: 3 });
      expect(labels.map((h) => h.textContent)).toEqual(['Release', 'Bugs']);

      expect(screen.getAllByText('Ship the beta')).toHaveLength(3);
      expect(screen.getByText('The beta needs notes before it ships')).toBeTruthy();
      expect(screen.getByText('Book a demo slot')).toBeTruthy();
      expect(screen.getByText('Nothing is scheduled yet')).toBeTruthy();
    });

    it('should hide entries whose item is archived or deleted, and new steps under a gone or closed parent', async () => {
      getDayPlan.mockResolvedValue(
        planned([
          {
            label: 'Mixed',
            entries: [
              STEP,
              { ...STEP, id: 'arch', itemId: 'S3', text: 'Old idea' },
              { ...STEP, id: 'del', itemId: 'nope', text: 'Deleted thing' },
              { ...NEW, id: 'orphan', parentItemId: 'nope', text: 'Orphan step' },
              { ...NEW, id: 'closed', parentItemId: 'S2', text: 'Under a done parent' },
            ],
          },
          { label: 'All stale', entries: [{ ...NEW, id: 'x', parentItemId: 'nope' }] },
        ])
      );
      await renderSection();
      for (const gone of ['Old idea', 'Deleted thing', 'Orphan step', 'Under a done parent']) {
        expect(screen.queryByText(gone)).toBeNull();
      }
      expect(screen.queryByText('All stale')).toBeNull();
      expect(within(section()).getAllByRole('listitem')).toHaveLength(1);
    });
    it('should read the new date after local midnight and show not planned (R64)', async () => {
      freezeDate(new Date(2026, 9, 25, 23, 59));
      await renderSection();
      expect(getDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-25');

      getDayPlan.mockResolvedValue(notPlanned({ date: '2026-10-26' }));
      vi.setSystemTime(new Date(2026, 9, 26, 0, 1));
      await refocus();
      await waitFor(() =>
        expect(getDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-26')
      );
      expect(await cookUp()).toBeTruthy();
      expect(planMyDay).not.toHaveBeenCalled();
    });
  });

  describe('Plan again (R68)', () => {
    it('should retire the action and keep the plan on a 429 by code', async () => {
      getDayPlan.mockResolvedValue({ ...PLAN, refreshesRemaining: 1 });
      planMyDay.mockRejectedValue(limitReached());
      await renderSection();

      await userEvent.click(planAgain());

      await waitFor(() => expect(planAgain()).toBeDisabled());
      expect(planAgain()).toHaveTextContent('0 left');
      expect(screen.getByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    });

    it('should replace the plan after a counted redraw and forget what was done to the old entries', async () => {
      createsDemoSlot();
      planMyDay
        .mockResolvedValueOnce(
          planned(
            [{ label: 'Comms', entries: [{ ...NEW, id: 'e-draft', text: 'Draft the announcement' }] }],
            { generatedAt: '2026-10-25T09:00:00Z', refreshesRemaining: 2 }
          )
        )
        .mockResolvedValueOnce(
          planned([{ label: 'Release', entries: [NEW] }], {
            generatedAt: '2026-10-25T10:00:00Z',
            refreshesRemaining: 1,
          })
        );
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Add Book a demo slot' }));
      expect(await screen.findByText('Added')).toBeTruthy();

      await userEvent.click(planAgain());
      expect(await screen.findByText('Draft the announcement')).toBeTruthy();
      expect(screen.queryByText('Write the release notes')).toBeNull();
      expect(planAgain()).toHaveTextContent('2 left');
      expect(screen.queryByText(/Nothing has changed/)).toBeNull();

      await userEvent.click(planAgain());
      expect(await screen.findByRole('button', { name: 'Add Book a demo slot' })).toBeTruthy();
      expect(screen.queryByText('Added')).toBeNull();
    });
  });
  it('should render nothing when the plan is not reachable (R70)', async () => {
    getDayPlan.mockRejectedValue(notFound());
    const { container } = mount();
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('should offer a quiet retry when the read fails, never an alert, and no cog until it succeeds (R71, R116)', async () => {
    getDayPlan.mockRejectedValueOnce(apiError('BRIEF_DATE_OUT_OF_RANGE', 400));
    mount();
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText(/Couldn.t load the day plan/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(cog()).toBeNull();

    await userEvent.click(retry);
    expect(await screen.findByText('Write the release notes')).toBeTruthy();
    expect(cog()).toBeTruthy();
  });

  describe('show / hide (R72)', () => {
    it('should hide and remember the preference under the existing key', async () => {
      await renderSection();
      await userEvent.click(screen.getByRole('button', { name: 'Hide' }));
      expect(screen.queryByText('Write the release notes')).toBeNull();
      expect(window.localStorage.getItem('showDailyInsights')).toBe('false');
    });
  });

  describe('Add (R73, R84)', () => {
    it('should add a new step as a long-term child of its parent, never a daily item', async () => {
      createsDemoSlot();
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Add Book a demo slot' }));

      expect(createChecklistItem).toHaveBeenCalledTimes(1);
      expect(createChecklistItem).toHaveBeenCalledWith(
        'Book a demo slot',
        'plan-1',
        'longterm',
        { type: 'task', parentId: 'M1' }
      );
      expect(await screen.findByText('Added')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Add Book a demo slot' })).toBeNull();
    });
  });

  it('should hide a dismissed entry for the session and record nothing (R74)', async () => {
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss Book a demo slot' }));
    expect(screen.queryByText('Book a demo slot')).toBeNull();
    expect(screen.getByText('Write the release notes')).toBeTruthy();
    expect(planMyDay).not.toHaveBeenCalled();
    expect(createChecklistItem).not.toHaveBeenCalled();
  });

  describe('day ticks (R75–R79, R82, R83)', () => {
    const dayTick = (text: string) =>
      screen.getByRole('checkbox', { name: `Done for today: ${text}` });
    const alsoAsk = () => screen.queryByText(/^Also mark '.*' done\?$/);
    const notTickable = () =>
      apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change');

    it.each([
      { kind: 'an AI', source: 'ai' },
    ])('should tick $kind plan at once, call the day tick and never touch the item', async ({ source }) => {
      const land = deferred<unknown>();
      tickDayPlanEntry.mockImplementationOnce(() => land.promise);
      getDayPlan.mockResolvedValue({ ...PLAN, source });
      await renderSection();

      fireEvent.click(dayTick('Write the release notes'));

      expect(dayTick('Write the release notes')).toBeChecked();
      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-step', undefined);
      await act(async () => land.resolve({ ...STEP, ticked: true }));
      expect(dayTick('Write the release notes')).toBeChecked();
      expect(updateChecklistItem).not.toHaveBeenCalled();
    });

    it('should revert a tick that fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      tickDayPlanEntry.mockRejectedValueOnce(new Error('down'));
      await renderSection();

      fireEvent.click(dayTick('Write the release notes'));

      await waitFor(() =>
        expect(dayTick('Write the release notes')).not.toBeChecked()
      );
      expect(alsoAsk()).toBeNull();
      expect(getDayPlan).toHaveBeenCalledTimes(1);
    });

    it('should revert quietly and re-read the day plan when the entry is not tickable, by code', async () => {
      tickDayPlanEntry.mockRejectedValueOnce(notTickable());
      await renderSection();
      // The fresh read says the item is gone: the entry hides.
      getDayPlan.mockResolvedValue(PLAN);
      fetchChecklist.mockResolvedValue(ITEMS.filter((i) => i.id !== 'S1'));

      fireEvent.click(dayTick('Write the release notes'));

      await waitFor(() => expect(getDayPlan).toHaveBeenCalledTimes(2));
      await waitFor(() =>
        expect(screen.queryByText('Write the release notes')).toBeNull()
      );
      expect(screen.queryByTestId('day-plan-skeleton')).toBeNull();
      expect(screen.queryByText(/Couldn.t/)).toBeNull();
    });

    it('should not tick while Plan again is drawing, so a redraw cannot drop a tick', async () => {
      const draw = deferred<unknown>();
      planMyDay.mockReturnValue(draw.promise);
      getDayPlan.mockResolvedValue(
        planned([
          { label: 'Release', entries: [STEP, { ...DONE, ticked: true }] },
        ])
      );
      await renderSection();

      await userEvent.click(planAgain());

      expect(planAgain()).toBeDisabled();
      expect(dayTick('Write the release notes')).toBeDisabled();
      expect(dayTick('Fix the login bug')).toBeDisabled();
      fireEvent.click(dayTick('Write the release notes'));
      fireEvent.click(dayTick('Fix the login bug'));
      expect(tickDayPlanEntry).not.toHaveBeenCalled();
      expect(untickDayPlanEntry).not.toHaveBeenCalled();

      await act(async () => draw.resolve(PLAN));
      await waitFor(() =>
        expect(dayTick('Write the release notes')).not.toBeDisabled()
      );
    });

    it('should set the item done on Yes, and tell the rest of the page', async () => {
      const { onPlanItemsChanged } = await import('@/lib/planItemsChanged');
      const heard = vi.fn();
      const off = onPlanItemsChanged('plan-1', heard);
      updateChecklistItem.mockResolvedValue({ ...ITEMS[1], done: true });
      await renderSection();

      fireEvent.click(dayTick('Write the release notes'));
      await userEvent.click(await screen.findByRole('button', { name: 'Yes' }));

      expect(updateChecklistItem).toHaveBeenCalledWith(
        'S1',
        { done: true },
        'plan-1'
      );
      expect(screen.getByText('Write the release notes').className).toMatch(
        /line-through/
      );
      expect(alsoAsk()).toBeNull();
      // Done never changes the day tick (R28).
      expect(dayTick('Write the release notes')).toBeChecked();
      await waitFor(() => expect(heard).toHaveBeenCalled());
      off();
    });

    it('should revert Yes when the update fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      updateChecklistItem.mockRejectedValue(new Error('down'));
      await renderSection();

      fireEvent.click(dayTick('Write the release notes'));
      await userEvent.click(await screen.findByRole('button', { name: 'Yes' }));

      await waitFor(() =>
        expect(
          screen.getByText('Write the release notes').className
        ).not.toMatch(/line-through/)
      );
      expect(dayTick('Write the release notes')).toBeChecked();
    });
    it('should offer no day tick on a new step until it is added, then tick it with the created id', async () => {
      createsDemoSlot();
      await renderSection('Book a demo slot');
      expect(
        screen.queryByRole('checkbox', { name: 'Done for today: Book a demo slot' })
      ).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Add Book a demo slot' }));
      fireEvent.click(dayTick('Book a demo slot'));

      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-new', 'S9');
      expect(await screen.findByText("Also mark 'Book a demo slot' done?")).toBeTruthy();
      await waitFor(() => expect(dayTick('Book a demo slot')).toBeChecked());
    });
  });

  describe('revisions (R66, R80, R81)', () => {
    // A learning plan: existing items carry the switch, one entry is stamped.
    const REVISION = { ...STEP, revision: 2, revisionsEnabled: true };
    const FRESH = { ...DONE, revisionsEnabled: true };
    const LEARNING = planned([
      { label: 'Review', entries: [REVISION, FRESH, NEW] },
    ]);
    const dontRevise = (text: string) =>
      screen.getByRole('switch', { name: `Don't revise: ${text}` });
    const revisionLabels = () => screen.queryAllByText(/^Revision \d+$/);

    beforeEach(() => {
      getDayPlan.mockResolvedValue(LEARNING);
      setItemRevisions.mockReset().mockResolvedValue(undefined);
    });

    it('should switch revisions off at once, then call the server', async () => {
      const land = deferred<void>();
      setItemRevisions.mockImplementationOnce(() => land.promise);
      await renderSection();

      fireEvent.click(dontRevise('Write the release notes'));

      expect(dontRevise('Write the release notes')).toBeChecked();
      expect(revisionLabels()).toHaveLength(0);
      expect(setItemRevisions).toHaveBeenCalledWith('S1', 'plan-1', false);
      await act(async () => land.resolve());
      expect(dontRevise('Write the release notes')).toBeChecked();
      // Nothing about the day tick or the item moves.
      expect(tickDayPlanEntry).not.toHaveBeenCalled();
      expect(updateChecklistItem).not.toHaveBeenCalled();
    });

    it('should revert the switch, and bring the label back, when the call fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      setItemRevisions.mockRejectedValueOnce(new Error('down'));
      await renderSection();

      fireEvent.click(dontRevise('Write the release notes'));

      await waitFor(() =>
        expect(dontRevise('Write the release notes')).not.toBeChecked()
      );
      expect(revisionLabels().map((l) => l.textContent)).toEqual(['Revision 2']);
    });
  });
});
