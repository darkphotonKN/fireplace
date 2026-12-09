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
const setDayPlanReset = vi.fn();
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
  setDayPlanReset: (...a: unknown[]) => setDayPlanReset(...a),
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
  settings: { asked: true, resetEnabled: true, resetHour: 0 },
  ...extra,
});

const notPlanned = (extra: Record<string, unknown> = {}) => ({
  planId: 'plan-1',
  date: today(),
  status: 'not_planned',
  refreshesRemaining: 3,
  groups: [],
  // Asked already, so the card is the plain one; the first ask overrides it.
  settings: { asked: true, resetEnabled: true, resetHour: 0 },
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
    settings: dailyMinutes
      ? { asked: true, dailyMinutes, resetEnabled: true, resetHour: 0 }
      : { asked: true, resetEnabled: true, resetHour: 0 },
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
  setDayPlanReset.mockReset();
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

  describe('the unplanned card (FS-QVWTD R25)', () => {
    beforeEach(() => {
      getDayPlan.mockResolvedValue(notPlanned());
    });

    it('should read both plans and offer Cook up my day and Build it myself, with no switch', async () => {
      mount();
      const cook = await screen.findByRole('button', {
        name: 'Cook up my day with FireIntelligence',
      });
      // The name comes with its mark, from the shared component (D1, R23).
      expect(cook).toHaveTextContent('Cook up my day with FireIntelligence™');
      expect(screen.getByRole('button', { name: 'Build it myself' })).toBeTruthy();
      expect(screen.queryByRole('group', { name: 'Plan' })).toBeNull();
      expect(getCustomDayPlan).toHaveBeenCalledWith('plan-1', today());
      expect(planMyDay).not.toHaveBeenCalled();
    });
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

    it('should open My day with the picker on Build it myself, write nothing, and go Back', async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Build it myself' }));

      expect(await screen.findByRole('group', { name: 'Pick to-dos for My day' })).toBeTruthy();
      expect(screen.getByRole('searchbox', { name: 'Search to-dos' })).toHaveFocus();
      expect(screen.queryByRole('group', { name: 'Plan' })).toBeNull();
      expect(listDayPlanCandidates).toHaveBeenCalledTimes(1);

      await userEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(await cookUp()).toBeTruthy();
      expect(addCustomDayPlanEntry).not.toHaveBeenCalled();
      expect(planMyDay).not.toHaveBeenCalled();
    });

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
      it("should not cross out a row whose to-do is done in the plan: only My day's tick marks it", async () => {
        getCustomDayPlan.mockResolvedValue(myDay([MINE_DONE]));
        getDayPlan.mockResolvedValue(notPlanned());
        mount();
        await screen.findByRole('list', { name: 'My day' });

        const text = within(myDayList()).getByText('Fix the login bug');
        expect(text.className).not.toMatch(/line-through/);
        expect(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Fix the login bug' })
        ).not.toBeChecked();
      });

      it('should show the text the entry was added with, not a later edit of the to-do', async () => {
        getCustomDayPlan.mockResolvedValue(myDay([{ ...MINE, text: 'Write the notes' }]));
        getDayPlan.mockResolvedValue(notPlanned());
        mount();
        await screen.findByRole('list', { name: 'My day' });

        expect(within(myDayList()).getByText('Write the notes')).toBeTruthy();
        expect(within(myDayList()).queryByText('Write the release notes')).toBeNull();
      });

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

      it('should still hide a row whose to-do no longer exists', async () => {
        getCustomDayPlan.mockResolvedValue(
          myDay([MINE, { ...MINE, id: 'c-9', itemId: 'GONE', text: 'Deleted one' }])
        );
        getDayPlan.mockResolvedValue(notPlanned());
        mount();
        await screen.findByRole('list', { name: 'My day' });

        expect(rowTexts()).toEqual(['Write the release notes']);
      });
    });

    it('should default to FireIntelligence when both exist, and remember a switch', async () => {
      getCustomDayPlan.mockResolvedValue(myDay([MINE]));
      const first = await renderSection();
      expect(screen.getByRole('button', { name: 'FireIntelligence' })).toHaveAttribute('aria-pressed', 'true');

      await switchTo('My day');

      expect(within(myDayList()).getByText('Write the release notes')).toBeTruthy();
      first.unmount();

      mount();
      await screen.findByRole('list', { name: 'My day' });
      expect(screen.getByRole('button', { name: 'My day' })).toHaveAttribute('aria-pressed', 'true');
    });

    it("should give My day's rows a tick, Don't revise, Revision N and Remove, with no reason, minutes, Add or dismiss", async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      getCustomDayPlan.mockResolvedValue(
        myDay([
          { ...MINE, revision: 2, revisionsEnabled: true },
          { id: 'c-2', kind: 'existing_item', itemId: 'M1', text: 'Ship the beta', reason: '', ticked: false, revisionsEnabled: true },
        ])
      );
      mount();
      const list = await screen.findByRole('list', { name: 'My day' });

      expect(within(list).getByText('Revision 2')).toBeTruthy();
      expect(within(list).getByRole('checkbox', { name: 'Done for today: Write the release notes' })).toBeTruthy();
      expect(within(list).getByRole('switch', { name: "Don't revise: Write the release notes" })).toBeTruthy();
      expect(within(list).getByRole('button', { name: 'Remove Write the release notes' })).toBeTruthy();
      expect(within(list).queryByRole('button', { name: /^(Add|Dismiss) / })).toBeNull();
      expect(within(list).queryByText(/min$/)).toBeNull();
      expect(screen.getByText(/0 of 2 done today/)).toBeTruthy();
    });

    it("should offer only Cook up my day on FireIntelligence's side once My day exists", async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      getCustomDayPlan.mockResolvedValue(myDay([MINE]));
      mount();
      await screen.findByRole('list', { name: 'My day' });

      await switchTo('FireIntelligence');

      expect(await cookUp()).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Build it myself' })).toBeNull();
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

      it('should count a 404 as removed, by code', async () => {
        removeCustomDayPlanEntry.mockRejectedValue(notFound());
        await removeIt();
        await settle();

        expect(screen.queryByText('Write the release notes')).toBeNull();
        expect(screen.queryByText(/Couldn.t remove it/)).toBeNull();
      });

      it('should bring a failed row back in its own place, even after another Remove', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const failing = deferred<void>();
        getCustomDayPlan.mockResolvedValue(myDay([MINE, MILESTONE, MINE_DONE]));
        removeCustomDayPlanEntry.mockImplementation((id: string) =>
          id === 'c-2' ? failing.promise : Promise.resolve()
        );
        mount();
        await screen.findByRole('list', { name: 'My day' });

        await userEvent.click(screen.getByRole('button', { name: 'Remove Ship the beta' }));
        await userEvent.click(screen.getByRole('button', { name: 'Remove Write the release notes' }));
        await act(async () => failing.reject(unavailable()));

        expect(rowTexts()).toEqual(['Ship the beta', 'Fix the login bug']);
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

      it('should not untick a tick confirmed while the add was in flight', async () => {
        tickDayPlanEntry.mockResolvedValue({ ...MINE, ticked: true });
        mount();
        const call = await startAdding();

        await userEvent.click(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Write the release notes' })
        );
        await act(async () => call.resolve(myDay([MINE, MILESTONE])));

        expect(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Write the release notes' })
        ).toBeChecked();
        expect(rowTexts()).toEqual(['Write the release notes', 'Ship the beta']);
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

      it('should read the items again when the added to-do is new to the card, so its row shows', async () => {
        const call = deferred<unknown>();
        addCustomDayPlanEntry.mockReturnValue(call.promise);
        listDayPlanCandidates.mockResolvedValue([
          { itemId: 'S8', text: 'Call the printer', parentItemId: 'M1', parentText: 'Ship the beta' },
        ]);
        mount();
        await screen.findByRole('list', { name: 'My day' });
        await userEvent.click(screen.getByRole('button', { name: 'Add to-dos' }));
        await userEvent.click(await screen.findByRole('button', { name: /^Call the printer/ }));
        // Made in the middle card since the card read the items.
        fetchChecklist.mockResolvedValue([
          ...ITEMS,
          item('S8', { parentId: 'M1', description: 'Call the printer' }),
        ]);

        await act(async () =>
          call.resolve(
            myDay([MINE, { ...MINE, id: 'c-8', itemId: 'S8', text: 'Call the printer' }])
          )
        );

        await waitFor(() =>
          expect(rowTexts()).toEqual(['Write the release notes', 'Call the printer'])
        );
        expect(fetchChecklist).toHaveBeenCalledTimes(2);
        expect(getCustomDayPlan).toHaveBeenCalledTimes(1);
      });
    });

    describe('the picker and the keyboard (R38)', () => {
      it.each([
        ['Done', () => userEvent.click(screen.getByRole('button', { name: 'Done' }))],
        ['Escape', () => userEvent.keyboard('{Escape}')],
      ])('should hand focus back to Add to-dos when %s closes the picker', async (_, close) => {
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        getDayPlan.mockResolvedValue(notPlanned());
        mount();
        await screen.findByRole('list', { name: 'My day' });
        await userEvent.click(screen.getByRole('button', { name: 'Add to-dos' }));
        await screen.findByRole('group', { name: 'Pick to-dos for My day' });

        await close();

        expect(screen.getByRole('button', { name: 'Add to-dos' })).toHaveFocus();
      });
    });

    describe('one item, two rows (R32, D8)', () => {
      const tickIn = (list: HTMLElement) =>
        within(list).getByRole('checkbox', { name: 'Done for today: Write the release notes' });
      const fireTick = () =>
        screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' });
      const fireSwitch = () =>
        screen.getByRole('switch', { name: "Don't revise: Write the release notes" });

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

      it('should untick the same item in the other plan', async () => {
        getDayPlan.mockResolvedValue(
          planned([{ label: 'Release', entries: [{ ...STEP, ticked: true }] }])
        );
        getCustomDayPlan.mockResolvedValue(myDay([{ ...MINE, ticked: true }]));
        await renderSection();
        await switchTo('My day');

        await userEvent.click(tickIn(myDayList()));
        await switchTo('FireIntelligence');

        expect(untickDayPlanEntry).toHaveBeenCalledWith('c-1');
        expect(fireTick()).not.toBeChecked();
      });

      it('should take a failed tick back in the other plan too', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        tickDayPlanEntry.mockRejectedValue(unavailable());
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        await renderSection();
        await switchTo('My day');

        await userEvent.click(tickIn(myDayList()));
        await waitFor(() => expect(tickIn(myDayList())).not.toBeChecked());
        await switchTo('FireIntelligence');

        expect(fireTick()).not.toBeChecked();
      });

      it("should switch Don't revise on both rows and lock both while it is in flight", async () => {
        const land = deferred<void>();
        setItemRevisions.mockReset().mockReturnValue(land.promise);
        getDayPlan.mockResolvedValue(
          planned([{ label: 'Review', entries: [{ ...STEP, revisionsEnabled: true }] }])
        );
        getCustomDayPlan.mockResolvedValue(myDay([{ ...MINE, revisionsEnabled: true }]));
        await renderSection();
        await switchTo('My day');

        await userEvent.click(
          within(myDayList()).getByRole('switch', { name: "Don't revise: Write the release notes" })
        );
        await switchTo('FireIntelligence');

        expect(fireSwitch()).toBeChecked();
        expect(fireSwitch()).toBeDisabled();
        await act(async () => land.resolve());
        expect(fireSwitch()).not.toBeDisabled();
        expect(setItemRevisions).toHaveBeenCalledTimes(1);
      });

      it("should keep a Don't revise switched while a tick was in flight", async () => {
        const land = deferred<unknown>();
        tickDayPlanEntry.mockReturnValue(land.promise);
        setItemRevisions.mockReset().mockResolvedValue(undefined);
        getDayPlan.mockResolvedValue(
          planned([{ label: 'Review', entries: [{ ...STEP, revisionsEnabled: true }] }])
        );
        await renderSection();

        fireEvent.click(fireTick());
        fireEvent.click(fireSwitch());
        // The tick's echo was read before the switch reached the server.
        await act(async () =>
          land.resolve({ ...STEP, ticked: true, revisionsEnabled: true })
        );

        expect(fireSwitch()).toBeChecked();
        expect(fireTick()).toBeChecked();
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

  it('should carry the "i" tooltip explaining daily progression', async () => {
    mount();
    expect(
      screen.getByRole('button', { name: 'Information about the day plan' })
    ).toBeTruthy();
    expect(tip()).toHaveTextContent(/daily progression/i);
    expect(tip()).toHaveTextContent(/plan your day/i);
    expect(tip()).toHaveTextContent(/tick what you did today/i);
    expect(tip()).toHaveTextContent(/revision/i);
    await screen.findByText('Write the release notes');
  });

  describe('not planned (R65)', () => {
    beforeEach(() => {
      getDayPlan.mockResolvedValue(notPlanned());
    });

    it('should offer Cook up my day and plan only when it is pressed', async () => {
      planMyDay.mockResolvedValue(PLAN);
      mount();
      const button = await cookUp();
      expect(screen.getByText(/haven.t planned today/i)).toBeTruthy();
      expect(planMyDay).not.toHaveBeenCalled();

      await userEvent.click(button);

      expect(planMyDay).toHaveBeenCalledTimes(1);
      expect(planMyDay).toHaveBeenCalledWith('plan-1', today());
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByRole('button', { name: COOK })).toBeNull();
    });

    it('should show a loading state inside the section while planning', async () => {
      const draw = deferred<unknown>();
      planMyDay.mockReturnValue(draw.promise);
      mount();
      await userEvent.click(await cookUp());

      expect(
        within(section()).getByRole('list', { name: 'Planning your day' })
      ).toBeTruthy();

      await act(async () => draw.resolve(PLAN));
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
    });

    it('should keep the button and offer a quiet retry when planning fails', async () => {
      planMyDay.mockRejectedValueOnce(unavailable()).mockResolvedValueOnce(PLAN);
      mount();
      await userEvent.click(await cookUp());

      expect(await screen.findByText(/Couldn.t plan your day/)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
    });
  });

  describe('the first ask, hours a day (R108–R112)', () => {
    const neverAsked = (extra: Record<string, unknown> = {}) =>
      notPlanned({ settings: { asked: false, resetEnabled: true, resetHour: 0 }, ...extra });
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
      expect(
        within(group)
          .getAllByRole('button')
          .map((b) => b.textContent)
      ).toEqual(['30m', '1h', '2h', '3h', '4h']);
      // Named in words for a screen reader (R115), shown compact (R108).
      expect(
        within(group)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label'))
      ).toEqual(['30 minutes', '1 hour', '2 hours', '3 hours', '4 hours']);
      expect(screen.getByRole('button', { name: 'Skip, plan anyway' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Build it myself' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: COOK })).toBeNull();
      expect(screen.queryByText(/haven.t planned today/i)).toBeNull();
      expect(setDayPlanSettings).not.toHaveBeenCalled();
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it('should save the chip then plan, once each and in that order, in one click', async () => {
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 60, resetEnabled: true, resetHour: 0 });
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

    it('should show the planning skeleton from the save through the draw', async () => {
      const save = deferred<unknown>();
      setDayPlanSettings.mockReturnValue(save.promise);
      const draw = deferred<unknown>();
      planMyDay.mockReturnValue(draw.promise);
      await answer('2 hours');

      expect(setDayPlanSettings).toHaveBeenCalledWith('plan-1', 120);
      expect(
        within(section()).getByRole('list', { name: 'Planning your day' })
      ).toBeTruthy();

      await act(async () => save.resolve({ asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0 }));
      expect(
        within(section()).getByRole('list', { name: 'Planning your day' })
      ).toBeTruthy();
      expect(planMyDay).toHaveBeenCalledTimes(1);

      await act(async () => draw.resolve(PLAN));
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
    });

    it('should save no budget on Skip, then plan', async () => {
      setDayPlanSettings.mockResolvedValue({ asked: true, resetEnabled: true, resetHour: 0 });
      planMyDay.mockResolvedValue(PLAN);
      await mountAsking();
      await userEvent.click(
        await screen.findByRole('button', { name: 'Skip, plan anyway' })
      );

      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
      expect(setDayPlanSettings).toHaveBeenCalledWith('plan-1', null);
      expect(planMyDay).toHaveBeenCalledTimes(1);
      expect(setDayPlanSettings.mock.invocationCallOrder[0]).toBeLessThan(
        planMyDay.mock.invocationCallOrder[0]
      );
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
    });

    it('should not ask once asked, so a later not-planned read shows the plain card', async () => {
      freezeDate(new Date(2026, 9, 25, 23, 0));
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0 });
      planMyDay.mockResolvedValue(PLAN);
      await answer('2 hours');
      await screen.findByText('Write the release notes');

      // The next day's read: the server recorded the answer (R94).
      getDayPlan.mockResolvedValue(
        notPlanned({
          date: '2026-10-26',
          settings: { asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0 },
        })
      );
      vi.setSystemTime(new Date(2026, 9, 26, 8, 0));
      await refocus();

      expect(await cookUp()).toBeTruthy();
      expect(screen.queryByText(QUESTION)).toBeNull();
    });

    it('should not ask when Cook up my day is retired (R112), and still offer Build it myself', async () => {
      getDayPlan.mockResolvedValue(neverAsked({ refreshesRemaining: 0 }));
      mount();
      const button = await cookUp();
      expect(button).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Build it myself' })).toBeEnabled();
      expect(screen.queryByText(QUESTION)).toBeNull();
      expect(screen.queryByRole('button', { name: 'Skip, plan anyway' })).toBeNull();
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

    it('should drop the hours notice on the next Plan again', async () => {
      setDayPlanSettings.mockRejectedValue(unavailable());
      planMyDay
        .mockResolvedValueOnce(PLAN)
        .mockResolvedValueOnce(planned(PLAN.groups, { generatedAt: '2026-10-25T09:00:00Z' }));
      await answer('1 hour');
      await screen.findByText(/Couldn.t save your hours/);

      await userEvent.click(planAgain());

      await waitFor(() => expect(planMyDay).toHaveBeenCalledTimes(2));
      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
      await waitFor(() =>
        expect(screen.queryByText(/Couldn.t save your hours/)).toBeNull()
      );
    });

    it('should ask again when both the save and the draw fail, and send the chosen answer again on retry (R110)', async () => {
      setDayPlanSettings
        .mockRejectedValueOnce(unavailable())
        .mockResolvedValueOnce({ asked: true, dailyMinutes: 60, resetEnabled: true, resetHour: 0 });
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

    it('should render nothing when the save says the plan is not reachable (R70)', async () => {
      setDayPlanSettings.mockRejectedValue(notFound());
      const { container } = await answer('1 hour');

      await waitFor(() => expect(container).toBeEmptyDOMElement());
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it('should show the quiet retry and not ask again when the save works but the draw fails (R111)', async () => {
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 60, resetEnabled: true, resetHour: 0 });
      planMyDay.mockRejectedValueOnce(unavailable()).mockResolvedValueOnce(PLAN);
      await answer('1 hour');

      expect(await screen.findByText(/Couldn.t plan your day/)).toBeTruthy();
      expect(screen.queryByText(QUESTION)).toBeNull();
      expect(screen.getByRole('button', { name: COOK })).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      // The retry plans; it doesn't save the answer again.
      expect(setDayPlanSettings).toHaveBeenCalledTimes(1);
      expect(planMyDay).toHaveBeenCalledTimes(2);
    });
  });

  describe('the tooltip and the cog, hours a day (R114–R118)', () => {
    const UNSET_LINE = 'Sized for a typical day. Set your hours with the cog.';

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
          dailyMinutes === null
            ? { asked: true, resetEnabled: true, resetHour: 0 }
            : { asked: true, dailyMinutes, resetEnabled: true, resetHour: 0 }
      );
    /** Saves held open until the test settles each one, in order. */
    const heldSaves = () => {
      const pending: { ok: () => void; fail: (err: unknown) => void }[] = [];
      setDayPlanSettings.mockImplementation(
        (_: string, dailyMinutes: number) =>
          new Promise((resolve, reject) =>
            pending.push({
              ok: () => resolve({ asked: true, dailyMinutes, resetEnabled: true, resetHour: 0 }),
              fail: reject,
            })
          )
      );
      return pending;
    };

    it.each<[string, number | undefined, string]>([
      ['name the hours when set', 150, 'Sized for 2½ hours a day. Change it with the cog.'],
      ['say a typical day when unset', undefined, UNSET_LINE],
    ])('should %s in the tooltip', async (_when, dailyMinutes, line) => {
      getDayPlan.mockResolvedValue(withMinutes(dailyMinutes));
      await renderSection();
      expect(tip()).toHaveTextContent(line);
    });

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
      expect(screen.getByText('Hours a day')).toBeTruthy();
      expect(screen.getByText('Typical day')).toBeTruthy();
      expect(
        screen.getByText('Applies the next time you plan your day.')
      ).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Use the default' })).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Back to day plan' }));
      expect(screen.getByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByText('Hours a day')).toBeNull();
    });

    it.each([
      ['+', more],
      ['−', less],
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
      { bound: '12 hours', to: 720, from: 690, fromLabel: '11½ hours', press: more, back: less },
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

    it('should clear to the default with "Use the default", saving null', async () => {
      echo();
      await openCogOn(150);
      expect(readout()).toHaveTextContent('2½ hours');

      await userEvent.click(screen.getByRole('button', { name: 'Use the default' }));

      expect(setDayPlanSettings).toHaveBeenCalledWith('plan-1', null);
      expect(readout()).toHaveTextContent('Typical day');
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: 'Use the default' })).toBeNull()
      );
      expect(tip()).toHaveTextContent(UNSET_LINE);
    });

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

    it('should settle on the last press when an earlier save in the queue fails', async () => {
      const pending = heldSaves();
      await openCogOn(120);
      await userEvent.click(more());
      await userEvent.click(more());

      await act(async () => pending[0].fail(unavailable()));
      // A later press is queued, so the failure isn't the last word.
      expect(screen.queryByText("Couldn't save. Try again.")).toBeNull();
      expect(readout()).toHaveTextContent('3 hours');

      await waitFor(() => expect(pending.length).toBe(2));
      await act(async () => pending[1].ok());

      expect(setDayPlanSettings.mock.calls.map((c) => c[1])).toEqual([150, 180]);
      expect(readout()).toHaveTextContent('3 hours');
      expect(screen.queryByText("Couldn't save. Try again.")).toBeNull();
      expect(tip()).toHaveTextContent('Sized for 3 hours a day.');
    });

    it('should revert to the last value saved in the queue when the last press fails', async () => {
      const pending = heldSaves();
      await openCogOn(120);
      await userEvent.click(more());
      await userEvent.click(more());

      await act(async () => pending[0].ok());
      await waitFor(() => expect(pending.length).toBe(2));
      await act(async () => pending[1].fail(unavailable()));

      expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
      expect(readout()).toHaveTextContent('2½ hours');
      expect(tip()).toHaveTextContent('Sized for 2½ hours a day.');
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

    it('should keep a cog save made while Plan again is drawing over the settings the draw brings back (R114)', async () => {
      echo();
      getDayPlan.mockResolvedValue(withMinutes(120));
      const draw = deferred<unknown>();
      planMyDay.mockReturnValue(draw.promise);
      await renderSection();

      await userEvent.click(planAgain());
      await openSettings();
      await userEvent.click(more());
      await waitFor(() =>
        expect(tip()).toHaveTextContent('Sized for 2½ hours a day.')
      );

      // The draw read the settings before the save landed.
      await act(async () =>
        draw.resolve(
          planned(PLAN.groups, {
            generatedAt: '2026-10-25T09:00:00Z',
            settings: { asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0 },
          })
        )
      );

      expect(tip()).toHaveTextContent('Sized for 2½ hours a day.');
      expect(readout()).toHaveTextContent('2½ hours');
    });

    it('should count a cog save as asked, so Cook up my day asks nothing after (R118)', async () => {
      echo();
      getDayPlan.mockResolvedValue(notPlanned({ settings: { asked: false, resetEnabled: true, resetHour: 0 } }));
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
      expect(screen.getByText('~25 min')).toBeTruthy();
      expect(screen.getByText('Book a demo slot')).toBeTruthy();
      expect(screen.getByText('Nothing is scheduled yet')).toBeTruthy();
      // An AI plan wears no basic label (R69).
      expect(within(section()).queryByText('Basic plan')).toBeNull();
    });

    it('should show a done item as completed and keep its row', async () => {
      mount();
      const text = await screen.findByText('Fix the login bug');
      expect(text.className).toMatch(/line-through/);
      expect(screen.getByText('It blocks sign-ups')).toBeTruthy();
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

    it.each([
      { when: 'and invite a first milestone when there is none', items: [], line: /Start a milestone in your plan/ },
      { when: 'when milestones exist but the plan is empty', items: ITEMS, line: 'Nothing to plan for today.' },
    ])('should say there is nothing to plan $when', async ({ items, line }) => {
      getDayPlan.mockResolvedValue(planned([]));
      fetchChecklist.mockResolvedValue(items);
      mount();
      expect(await screen.findByText(line)).toBeTruthy();
    });

    it('should re-read the items on return so an item finished elsewhere renders done', async () => {
      mount();
      const text = await screen.findByText('Write the release notes');
      expect(text.className).not.toMatch(/line-through/);

      fetchChecklist.mockResolvedValue([ITEMS[0], { ...ITEMS[1], done: true }, ITEMS[2]]);
      await refocus();
      await waitFor(() =>
        expect(screen.getByText('Write the release notes').className).toMatch(/line-through/)
      );
      expect(getDayPlan).toHaveBeenCalledTimes(1);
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
    it('should show the count and say nothing has changed when the redraw is the plan on screen', async () => {
      planMyDay.mockResolvedValue(PLAN);
      await renderSection();
      expect(planAgain()).toHaveTextContent('3 left');

      await userEvent.click(planAgain());

      expect(planMyDay).toHaveBeenCalledWith('plan-1', today());
      expect(await screen.findByText(/Nothing has changed since this plan was made/)).toBeTruthy();
      expect(screen.getByText('Write the release notes')).toBeTruthy();
    });

    it('should retire the action at zero without asking the server', async () => {
      getDayPlan.mockResolvedValue({ ...PLAN, refreshesRemaining: 0 });
      await renderSection();
      expect(planAgain()).toHaveTextContent('0 left');
      expect(planAgain()).toBeDisabled();
      await userEvent.click(planAgain());
      expect(planMyDay).not.toHaveBeenCalled();
    });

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

    it('should keep the plan and offer a quiet retry for any other failure, whatever its detail says', async () => {
      planMyDay
        .mockRejectedValueOnce(unavailable('refresh limit reached'))
        .mockResolvedValueOnce(PLAN);
      await renderSection();

      await userEvent.click(planAgain());

      const retry = await screen.findByRole('button', { name: 'Try again' });
      expect(planAgain()).not.toBeDisabled();
      expect(screen.queryByRole('alert')).toBeNull();
      await userEvent.click(retry);
      expect(planMyDay).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(/Nothing has changed/)).toBeTruthy();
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

    it('should read the new day instead of redrawing yesterday after local midnight', async () => {
      freezeDate(new Date(2026, 9, 25, 23, 59));
      await renderSection();

      vi.setSystemTime(new Date(2026, 9, 26, 0, 1));
      await userEvent.click(planAgain());

      await waitFor(() =>
        expect(getDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-26')
      );
      expect(planMyDay).not.toHaveBeenCalled();
    });
  });

  it('should label a rules plan as basic, explain it, and still offer Plan my day (R69)', async () => {
    getDayPlan.mockResolvedValue({ ...PLAN, source: 'rules' });
    planMyDay.mockResolvedValue({ ...PLAN, generatedAt: '2026-10-25T09:00:00Z' });
    await renderSection();

    expect(within(section()).getByText('Basic plan')).toBeTruthy();
    expect(within(section()).getByText(/AI wasn.t available/)).toBeTruthy();
    const button = screen.getByRole('button', { name: /^Plan my day/ });
    await userEvent.click(button);
    expect(planMyDay).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(within(section()).queryByText('Basic plan')).toBeNull());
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

    it('should start hidden when the preference says so, offering no cog (R116)', async () => {
      window.localStorage.setItem('showDailyInsights', 'false');
      mount();
      expect(await screen.findByRole('button', { name: 'Show' })).toBeTruthy();
      expect(screen.queryByText('Write the release notes')).toBeNull();
      // Still no cog once the hidden section has read the day plan.
      await waitFor(() => expect(getDayPlan).toHaveBeenCalled());
      expect(cog()).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Show' }));
      expect(await screen.findByText('Write the release notes')).toBeTruthy();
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

    it('should keep the entry when the create fails and show the existing error', async () => {
      createChecklistItem.mockRejectedValue(new Error('boom'));
      mount();
      await userEvent.click(await screen.findByRole('button', { name: 'Add Book a demo slot' }));

      expect(
        await screen.findByText('Failed to add suggested task. Please try again.')
      ).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add Book a demo slot' })).toBeTruthy();
      expect(screen.queryByText('Added')).toBeNull();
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

  it('should keep what was dismissed through an unchanged redraw', async () => {
    planMyDay.mockResolvedValue(PLAN);
    mount();
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss Book a demo slot' }));
    await userEvent.click(planAgain());
    await screen.findByText(/Nothing has changed/);
    expect(screen.queryByText('Book a demo slot')).toBeNull();
  });

  describe('day ticks (R75–R79, R82, R83)', () => {
    const dayTick = (text: string) =>
      screen.getByRole('checkbox', { name: `Done for today: ${text}` });
    const alsoAsk = () => screen.queryByText(/^Also mark '.*' done\?$/);
    const notTickable = () =>
      apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change');

    it.each([
      { kind: 'an AI', source: 'ai' },
      { kind: 'a basic', source: 'rules' },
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

    it('should show a ticked entry ticked, untick it, and revert an untick that fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      getDayPlan.mockResolvedValue(
        planned([{ label: 'Release', entries: [{ ...STEP, ticked: true }] }])
      );
      untickDayPlanEntry
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new Error('down'));
      tickDayPlanEntry.mockResolvedValueOnce({ ...STEP, ticked: true });
      await renderSection();
      expect(dayTick('Write the release notes')).toBeChecked();

      fireEvent.click(dayTick('Write the release notes'));
      expect(dayTick('Write the release notes')).not.toBeChecked();
      expect(untickDayPlanEntry).toHaveBeenCalledWith('e-step');
      await waitFor(() =>
        expect(dayTick('Write the release notes')).not.toBeDisabled()
      );

      fireEvent.click(dayTick('Write the release notes'));
      await waitFor(() =>
        expect(dayTick('Write the release notes')).not.toBeDisabled()
      );
      fireEvent.click(dayTick('Write the release notes'));
      await waitFor(() =>
        expect(dayTick('Write the release notes')).toBeChecked()
      );
      expect(untickDayPlanEntry).toHaveBeenCalledTimes(2);
      expect(updateChecklistItem).not.toHaveBeenCalled();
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

    it('should revert quietly and re-read when another tab replaced the draw (404 NOT_FOUND), by code', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
      tickDayPlanEntry.mockRejectedValueOnce(notFound('prose that may change'));
      await renderSection();
      // The fresh read is the draw the other tab made.
      getDayPlan.mockResolvedValue(
        planned([{ label: 'Elsewhere', entries: [DONE] }], {
          generatedAt: '2026-10-25T09:00:00Z',
          refreshesRemaining: 2,
        })
      );

      fireEvent.click(dayTick('Write the release notes'));

      await waitFor(() => expect(getDayPlan).toHaveBeenCalledTimes(2));
      expect(await screen.findByText('Elsewhere')).toBeTruthy();
      expect(screen.queryByText('Write the release notes')).toBeNull();
      expect(alsoAsk()).toBeNull();
      expect(screen.queryByText(/Couldn.t/)).toBeNull();
      expect(logged).not.toHaveBeenCalledWith(
        'Failed to tick the day plan entry:',
        expect.anything()
      );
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

    it('should ask inline to mark the item done after a tick, and drop the ask after 8 seconds', async () => {
      await renderSection();
      vi.useFakeTimers();

      await act(async () => {
        fireEvent.click(dayTick('Write the release notes'));
      });

      expect(alsoAsk()).toHaveTextContent(
        "Also mark 'Write the release notes' done?"
      );
      expect(screen.queryByRole('dialog')).toBeNull();
      act(() => vi.advanceTimersByTime(7_900));
      expect(alsoAsk()).not.toBeNull();
      act(() => vi.advanceTimersByTime(200));
      expect(alsoAsk()).toBeNull();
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

    it('should not ask when the item is already done, and the done item stays tickable', async () => {
      await renderSection('Fix the login bug');

      fireEvent.click(dayTick('Fix the login bug'));

      await waitFor(() => expect(tickDayPlanEntry).toHaveBeenCalledWith('e-done', undefined));
      expect(dayTick('Fix the login bug')).toBeChecked();
      expect(alsoAsk()).toBeNull();
    });

    it('should drop the ask on untick and on any other action', async () => {
      await renderSection();

      fireEvent.click(dayTick('Write the release notes'));
      expect(await screen.findByText(/^Also mark/)).toBeTruthy();
      fireEvent.click(dayTick('Write the release notes'));
      expect(alsoAsk()).toBeNull();
      await waitFor(() =>
        expect(dayTick('Write the release notes')).not.toBeDisabled()
      );

      fireEvent.click(dayTick('Write the release notes'));
      expect(await screen.findByText(/^Also mark/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Dismiss Fix the login bug' }));
      expect(alsoAsk()).toBeNull();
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

    it("should offer Don't revise on a learning plan's new step once its tick binds it", async () => {
      createsDemoSlot();
      // The bound step's echo carries the item's switch (learning plans only).
      tickDayPlanEntry.mockImplementation(async (id: string, itemId?: string) => ({
        ...NEW,
        id,
        kind: 'existing_item',
        itemId,
        ticked: true,
        revisionsEnabled: true,
      }));
      await renderSection('Book a demo slot');

      await userEvent.click(screen.getByRole('button', { name: 'Add Book a demo slot' }));
      fireEvent.click(dayTick('Book a demo slot'));

      expect(
        await screen.findByRole('switch', { name: "Don't revise: Book a demo slot" })
      ).not.toBeChecked();
    });

    it('should recognise an added step after a reload and tick it with that child', async () => {
      fetchChecklist.mockResolvedValue([
        ...ITEMS,
        item('S7', { parentId: 'M1', description: '  book a DEMO   slot' }),
      ]);
      await renderSection('Book a demo slot');

      expect(screen.queryByRole('button', { name: 'Add Book a demo slot' })).toBeNull();
      fireEvent.click(dayTick('Book a demo slot'));

      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-new', 'S7');
    });

    it('should keep ticked entries ticked through Plan again', async () => {
      planMyDay.mockResolvedValue(
        planned(
          [{ label: 'Again', entries: [{ ...STEP, ticked: true }, DONE] }],
          { generatedAt: '2026-10-25T09:00:00Z', refreshesRemaining: 2 }
        )
      );
      await renderSection();
      fireEvent.click(dayTick('Write the release notes'));
      await waitFor(() => expect(tickDayPlanEntry).toHaveBeenCalled());

      await userEvent.click(planAgain());

      await screen.findByText('Again');
      expect(dayTick('Write the release notes')).toBeChecked();
      expect(alsoAsk()).toBeNull();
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

    it('should label a stamped entry "Revision N" and no other', async () => {
      await renderSection();

      const labels = revisionLabels();
      expect(labels.map((l) => l.textContent)).toEqual(['Revision 2']);
      expect(
        within(screen.getAllByRole('listitem')[0]).getByText('Revision 2')
      ).toBeInTheDocument();
    });

    it('should offer the switch only on learning entries for existing items', async () => {
      await renderSection();

      // On (revising) by default reads as "Don't revise" off.
      expect(dontRevise('Write the release notes')).not.toBeChecked();
      expect(dontRevise('Fix the login bug')).not.toBeChecked();
      expect(
        screen.queryByRole('switch', { name: "Don't revise: Book a demo slot" })
      ).toBeNull();
    });

    it('should offer no switch and no label on a project plan', async () => {
      getDayPlan.mockResolvedValue(PLAN);
      await renderSection();

      expect(screen.queryAllByRole('switch')).toHaveLength(0);
      expect(revisionLabels()).toHaveLength(0);
    });

    it('should reflect revisions already switched off, and hide the stale label', async () => {
      getDayPlan.mockResolvedValue(
        planned([
          {
            label: 'Review',
            entries: [{ ...REVISION, revisionsEnabled: false }],
          },
        ])
      );
      await renderSection();

      expect(dontRevise('Write the release notes')).toBeChecked();
      expect(revisionLabels()).toHaveLength(0);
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

    it('should switch revisions back on', async () => {
      getDayPlan.mockResolvedValue(
        planned([{ label: 'Review', entries: [{ ...FRESH, revisionsEnabled: false }] }])
      );
      await renderSection('Fix the login bug');

      fireEvent.click(dontRevise('Fix the login bug'));

      expect(dontRevise('Fix the login bug')).not.toBeChecked();
      expect(setItemRevisions).toHaveBeenCalledWith('S2', 'plan-1', true);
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

    it('should send one switch request per entry at a time', async () => {
      setItemRevisions.mockImplementationOnce(() => new Promise<void>(() => {}));
      await renderSection();

      fireEvent.click(dontRevise('Write the release notes'));
      fireEvent.click(dontRevise('Write the release notes'));

      expect(setItemRevisions).toHaveBeenCalledTimes(1);
    });
  });
  describe('the daily reset (FS-KK5FT R33–R43)', () => {
    /** The settings a read or a save brings back. */
    type Settings = {
      asked: boolean;
      dailyMinutes?: number;
      resetEnabled: boolean;
      resetHour: number;
    };
    /** The settings a read or a save brings back, with the reset given. */
    const withReset = (resetEnabled: boolean, resetHour: number): Settings => ({
      asked: true,
      resetEnabled,
      resetHour,
    });
    const cache = (enabled: boolean, hour: number) =>
      window.localStorage.setItem(
        'dayPlanReset:plan-1',
        JSON.stringify({ enabled, hour })
      );
    const cached = () =>
      JSON.parse(window.localStorage.getItem('dayPlanReset:plan-1') ?? 'null');
    /** What the server holds for the reset; a save echoed by `echo` updates it. */
    let server = withReset(true, 0);
    /** Both plans read for any date, the generated one carrying the server's settings. */
    const serve = (settings = withReset(true, 0)) => {
      server = settings;
      getDayPlan.mockImplementation(async (_: string, date: string) =>
        planned(PLAN.groups, { date, settings: server })
      );
      getCustomDayPlan.mockImplementation(async (_: string, date: string) =>
        myDay([], { date })
      );
    };
    const readDates = () => getDayPlan.mock.calls.map((c) => c[1]);

    describe('the plan date and the cache (R33–R35)', () => {
      it('should read yesterday before the cached reset hour and today from it', async () => {
        cache(true, 4);
        serve(withReset(true, 4));
        freezeDate(new Date(2026, 9, 25, 2, 0));
        const first = await renderSection();
        expect(getDayPlan).toHaveBeenCalledWith('plan-1', '2026-10-24');
        expect(getCustomDayPlan).toHaveBeenCalledWith('plan-1', '2026-10-24');
        first.unmount();

        vi.setSystemTime(new Date(2026, 9, 25, 4, 0));
        await renderSection();
        expect(getDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-25');
      });

      it("should read both plans again at once when the read's setting moves the date, and cache it", async () => {
        // No cache: on at 12am. The server says on at 4am, and it is 2am.
        serve(withReset(true, 4));
        freezeDate(new Date(2026, 9, 25, 2, 0));
        await renderSection();

        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-24'])
        );
        expect(getCustomDayPlan.mock.calls.map((c) => c[1])).toEqual([
          '2026-10-25',
          '2026-10-24',
        ]);
        expect(cached()).toEqual({ enabled: true, hour: 4 });
        await settle();
        expect(getDayPlan).toHaveBeenCalledTimes(2);
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it("should only cache a read's setting that leaves the date where it is", async () => {
        serve(withReset(false, 4));
        freezeDate(new Date(2026, 9, 25, 5, 0));
        await renderSection();
        await settle();

        expect(readDates()).toEqual(['2026-10-25']);
        expect(cached()).toEqual({ enabled: false, hour: 4 });
      });

      it.each<[string, () => Promise<void>]>([
        [
          'a draw',
          async () => {
            planMyDay.mockResolvedValue(
              planned(PLAN.groups, {
                generatedAt: '2026-10-25T09:00:00Z',
                settings: withReset(true, 4),
              })
            );
            await userEvent.click(planAgain());
          },
        ],
        [
          'an hours save',
          async () => {
            setDayPlanSettings.mockResolvedValue({ ...withReset(true, 4), dailyMinutes: 120 });
            await userEvent.click(
              await screen.findByRole('button', { name: 'Day plan settings' })
            );
            await userEvent.click(screen.getByRole('button', { name: 'More time' }));
          },
        ],
      ])("should take the reset %s brings back as the card's, and cache it", async (_what, bringBack) => {
        serve(withReset(true, 0));
        freezeDate(new Date(2026, 9, 25, 13, 0));
        await renderSection();

        await bringBack();

        await waitFor(() => expect(cached()).toEqual({ enabled: true, hour: 4 }));
      });

      it("should take a newly shown plan's day from that plan's cache", async () => {
        window.localStorage.setItem(
          'dayPlanReset:plan-2',
          JSON.stringify({ enabled: true, hour: 4 })
        );
        serve(withReset(true, 0));
        freezeDate(new Date(2026, 9, 25, 2, 0));
        const view = await renderSection();
        getDayPlan.mockImplementation(async (_: string, date: string) =>
          planned(PLAN.groups, { planId: 'plan-2', date, settings: withReset(true, 4) })
        );

        view.rerender(<DayPlanSection planId="plan-2" />);

        await waitFor(() => expect(getDayPlan).toHaveBeenLastCalledWith('plan-2', '2026-10-24'));
        await settle();
        expect(getDayPlan.mock.calls.filter((c) => c[0] === 'plan-2')).toHaveLength(1);
      });

      it("should read the new date when a stale-entry re-read's setting moves it (R35, R79)", async () => {
        serve(withReset(true, 0));
        tickDayPlanEntry.mockRejectedValueOnce(
          apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change')
        );
        freezeDate(new Date(2026, 9, 25, 2, 0));
        await renderSection();
        // Another device moved the reset to 4am since the card read it.
        server = withReset(true, 4);

        fireEvent.click(
          screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' })
        );

        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-25', '2026-10-24'])
        );
        expect(getCustomDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-24');
        expect(cached()).toEqual({ enabled: true, hour: 4 });
        expect(planMyDay).not.toHaveBeenCalled();
      });
    });

    describe('the rollover (R36)', () => {
      beforeEach(() => {
        cache(true, 4);
        serve(withReset(true, 4));
      });

      /** Fakes the clock and timers; the timers still run on real time too. */
      const fakeClock = (now: Date) => {
        vi.useFakeTimers({
          shouldAdvanceTime: true,
          toFake: ['Date', 'setTimeout', 'clearTimeout'],
        });
        vi.setSystemTime(now);
      };
      const advance = (ms: number) =>
        act(async () => {
          vi.advanceTimersByTime(ms);
        });
      const setHidden = (hidden: boolean) =>
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => (hidden ? 'hidden' : 'visible'),
        });
      afterEach(() => setHidden(false));

      it('should keep the day on focus before the reset hour, and read the new day instead of drawing after it', async () => {
        freezeDate(new Date(2026, 9, 25, 3, 0));
        await renderSection();
        expect(readDates()).toEqual(['2026-10-24']);

        // 3:30am is still yesterday's plan: only the items are read again.
        vi.setSystemTime(new Date(2026, 9, 25, 3, 30));
        await refocus();
        await settle();
        expect(readDates()).toEqual(['2026-10-24']);

        vi.setSystemTime(new Date(2026, 9, 25, 4, 1));
        await userEvent.click(planAgain());
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-24', '2026-10-25'])
        );
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should start the new day when the timer reaches the reset hour, and arm it again for the next', async () => {
        fakeClock(new Date(2026, 9, 25, 3, 59));
        await renderSection();
        expect(readDates()).toEqual(['2026-10-24']);

        await advance(59_000);
        expect(readDates()).toEqual(['2026-10-24']);
        await advance(1_000);
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-24', '2026-10-25'])
        );

        await advance(24 * 3_600_000);
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-24', '2026-10-25', '2026-10-26'])
        );
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should arm the timer again for the hour a save moves the reset to', async () => {
        cache(true, 0);
        serve(withReset(true, 0));
        setDayPlanReset.mockImplementation(
          async (_: string, enabled: boolean, hour: number) =>
            (server = withReset(enabled, hour))
        );
        fakeClock(new Date(2026, 9, 25, 3, 0));
        await renderSection();
        await userEvent.click(
          await screen.findByRole('button', { name: 'Day plan settings' })
        );

        fireEvent.change(screen.getByRole('combobox', { name: 'New day starts at' }), {
          target: { value: '4' },
        });
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-24'])
        );

        // 4am, not the next midnight, starts the new day.
        await advance(3_600_000);
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-24', '2026-10-25'])
        );
      });

      it('should leave a timer that fires on a hidden page to the visibility check', async () => {
        fakeClock(new Date(2026, 9, 25, 3, 59));
        await renderSection();

        setHidden(true);
        await advance(60_000);
        await settle();
        expect(readDates()).toEqual(['2026-10-24']);

        setHidden(false);
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-24', '2026-10-25'])
        );
      });
    });

    describe('the cogs (R38, R39)', () => {
      const MINE = {
        id: 'c-1',
        kind: 'existing_item',
        itemId: 'S1',
        parentItemId: 'M1',
        text: 'Write the release notes',
        reason: '',
        ticked: false,
      };
      const startFresh = () =>
        screen.queryByRole('switch', { name: 'Start fresh each day' });
      const openCog = async () =>
        userEvent.click(
          await screen.findByRole('button', { name: 'Day plan settings' })
        );
      const back = () =>
        userEvent.click(screen.getByRole('button', { name: 'Back to day plan' }));

      it("should open only the Daily reset block from My day's view, and Hours a day then the block from FireIntelligence's", async () => {
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        await renderSection();
        await userEvent.click(
          within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'My day' })
        );
        await screen.findByRole('list', { name: 'My day' });

        await openCog();
        expect(startFresh()).toBeTruthy();
        expect(screen.getByRole('combobox', { name: 'New day starts at' })).toBeTruthy();
        expect(screen.queryByText('Hours a day')).toBeNull();
        await back();
        expect(screen.getByRole('list', { name: 'My day' })).toBeTruthy();

        await userEvent.click(
          within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'FireIntelligence' })
        );
        await openCog();
        const hours = screen.getByText('Hours a day');
        expect(
          hours.compareDocumentPosition(startFresh()!) & Node.DOCUMENT_POSITION_FOLLOWING
        ).toBeTruthy();
      });

      it('should open Hours a day and the Daily reset block from the unplanned card', async () => {
        getDayPlan.mockResolvedValue(notPlanned());
        mount();
        await cookUp();

        await openCog();

        expect(screen.getByText('Hours a day')).toBeTruthy();
        expect(startFresh()).toBeTruthy();
      });
    });

    describe('saving (R40–R43)', () => {
      const startFresh = () =>
        screen.getByRole('switch', { name: 'Start fresh each day' });
      const hourSelect = () =>
        screen.getByRole('combobox', { name: 'New day starts at' }) as HTMLSelectElement;
      /** Mounts on a read carrying the reset given and opens the cog. */
      const openOn = async (enabled: boolean, hour: number) => {
        serve(withReset(enabled, hour));
        const view = mount();
        await userEvent.click(
          await screen.findByRole('button', { name: 'Day plan settings' })
        );
        return view;
      };
      /** The server stores a save and echoes its settings, hours and all. */
      const store = (enabled: boolean, hour: number) =>
        (server = { ...server, resetEnabled: enabled, resetHour: hour });
      /** Every save lands at once. */
      const echo = () =>
        setDayPlanReset.mockImplementation(
          async (_: string, enabled: boolean, hour: number) => store(enabled, hour)
        );
      /** Saves held open until the test settles each one, in order. */
      const heldSaves = () => {
        const pending: { ok: () => void; fail: (err: unknown) => void }[] = [];
        setDayPlanReset.mockImplementation(
          (_: string, enabled: boolean, hour: number) =>
            new Promise((resolve, reject) =>
              pending.push({ ok: () => resolve(store(enabled, hour)), fail: reject })
            )
        );
        return pending;
      };

      it('should show the saved setting, disable the select while off, and keep its value', async () => {
        await openOn(false, 4);

        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(hourSelect()).toBeDisabled();
        expect(hourSelect().value).toBe('4');
        expect(
          Array.from(hourSelect().options).map((o) => o.textContent)
        ).toHaveLength(13);
        expect(screen.getByText('Your day plans carry over to the next day.')).toBeTruthy();
      });

      it('should save every change, one after another, the last change stored, never planning or adding', async () => {
        freezeDate(new Date(2026, 9, 25, 13, 0));
        const pending = heldSaves();
        await openOn(true, 0);

        await userEvent.selectOptions(hourSelect(), '4');
        expect(screen.getByText('Your day plans start fresh at 4am.')).toBeTruthy();
        await userEvent.click(startFresh());
        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(hourSelect()).toBeDisabled();
        expect(hourSelect().value).toBe('4');
        // One request at a time: the next waits for the one before.
        expect(setDayPlanReset).toHaveBeenCalledTimes(1);

        await act(async () => pending[0].ok());
        await waitFor(() => expect(pending.length).toBe(2));
        await act(async () => pending[1].ok());

        expect(setDayPlanReset.mock.calls).toEqual([
          ['plan-1', true, 4],
          ['plan-1', false, 4],
        ]);
        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(cached()).toEqual({ enabled: false, hour: 4 });
        expect(planMyDay).not.toHaveBeenCalled();
        expect(addCustomDayPlanEntry).not.toHaveBeenCalled();
      });

      it('should revert to the last saved setting and say so quietly when a save fails, by code', async () => {
        setDayPlanReset.mockRejectedValue(unavailable('not found, prose that may change'));
        await openOn(true, 0);

        await userEvent.selectOptions(hourSelect(), '6');

        expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
        expect(hourSelect().value).toBe('0');
        expect(screen.getByText('Your day plans start fresh at 12am.')).toBeTruthy();
        expect(screen.queryByRole('alert')).toBeNull();
      });

      it('should render nothing once a save says the plan is not reachable (R70)', async () => {
        setDayPlanReset.mockRejectedValue(notFound());
        const { container } = await openOn(true, 0);

        await userEvent.click(startFresh());

        await waitFor(() => expect(container).toBeEmptyDOMElement());
      });

      it('should read both plans again for the new date when a save moves it', async () => {
        echo();
        freezeDate(new Date(2026, 9, 25, 2, 0));
        await openOn(true, 0);
        expect(readDates()).toEqual(['2026-10-25']);

        await userEvent.selectOptions(hourSelect(), '4');

        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-24'])
        );
        expect(getCustomDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-24');
        // The settings view stays open through the re-read.
        expect(startFresh()).toBeTruthy();
        expect(cached()).toEqual({ enabled: true, hour: 4 });
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should read the same date again when a save turns the reset off while a plan is not planned', async () => {
        echo();
        freezeDate(new Date(2026, 9, 25, 13, 0));
        await openOn(true, 0);

        await userEvent.click(startFresh());

        await waitFor(() =>
          expect(readDates()).toEqual(['2026-10-25', '2026-10-25'])
        );
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should keep the plans on screen when a save leaves the date and both plans are planned', async () => {
        echo();
        freezeDate(new Date(2026, 9, 25, 13, 0));
        serve(withReset(true, 0));
        getCustomDayPlan.mockResolvedValue(
          myDay([{ id: 'c-1', kind: 'existing_item', itemId: 'S1', text: 'x', reason: '' }])
        );
        mount();
        await userEvent.click(
          await screen.findByRole('button', { name: 'Day plan settings' })
        );

        await userEvent.selectOptions(hourSelect(), '4');
        await userEvent.click(startFresh());
        await waitFor(() => expect(setDayPlanReset).toHaveBeenCalledTimes(2));
        await settle();

        expect(readDates()).toEqual(['2026-10-25']);
      });

      describe('a save that lands while a read is in flight (R35, R42)', () => {
        /** The next day plan read, held until the test lands it. */
        const holdNextRead = () => {
          const read = deferred<unknown>();
          getDayPlan.mockImplementationOnce(() => read.promise);
          return read;
        };

        it("should keep the reset saved during a save's re-read over the older one the read brings back", async () => {
          freezeDate(new Date(2026, 9, 25, 2, 0));
          const pending = heldSaves();
          await openOn(true, 0);
          const read = holdNextRead();

          // The keyboard steps the select: 3am moves the date, 4am keeps it.
          await userEvent.selectOptions(hourSelect(), '3');
          await userEvent.selectOptions(hourSelect(), '4');
          await act(async () => pending[0].ok());
          await waitFor(() => expect(readDates()).toEqual(['2026-10-25', '2026-10-24']));
          await waitFor(() => expect(pending.length).toBe(2));
          // 4am is stored before the re-read, which read 3am, lands.
          await act(async () => pending[1].ok());
          await act(async () =>
            read.resolve(
              planned(PLAN.groups, { date: '2026-10-24', settings: withReset(true, 3) })
            )
          );

          expect(hourSelect().value).toBe('4');
          expect(screen.getByText('Your day plans start fresh at 4am.')).toBeTruthy();
          expect(cached()).toEqual({ enabled: true, hour: 4 });
        });

        it("should keep the reset switched back on over the off a turn-off's re-read brings back", async () => {
          echo();
          freezeDate(new Date(2026, 9, 25, 13, 0));
          await openOn(true, 0);
          const read = holdNextRead();

          // My day is empty (not planned), so turning off reads the date again.
          await userEvent.click(startFresh());
          await waitFor(() => expect(readDates()).toEqual(['2026-10-25', '2026-10-25']));
          await userEvent.click(startFresh());
          await waitFor(() => expect(setDayPlanReset).toHaveBeenCalledTimes(2));
          await settle();
          await act(async () =>
            read.resolve(planned(PLAN.groups, { settings: withReset(false, 0) }))
          );

          expect(startFresh()).toHaveAttribute('aria-checked', 'true');
          expect(cached()).toEqual({ enabled: true, hour: 0 });
        });

        it("should keep hours saved during a turn-off's re-read over the older hours it brings back", async () => {
          echo();
          setDayPlanSettings.mockImplementation(async (_: string, dailyMinutes: number) => ({
            ...server,
            dailyMinutes,
          }));
          freezeDate(new Date(2026, 9, 25, 13, 0));
          serve({ ...withReset(true, 0), dailyMinutes: 120 });
          mount();
          await userEvent.click(
            await screen.findByRole('button', { name: 'Day plan settings' })
          );
          const read = holdNextRead();

          await userEvent.click(startFresh());
          await waitFor(() => expect(readDates()).toEqual(['2026-10-25', '2026-10-25']));
          await userEvent.click(screen.getByRole('button', { name: 'More time' }));
          await waitFor(() => expect(setDayPlanSettings).toHaveBeenCalledTimes(1));
          await settle();
          await act(async () =>
            read.resolve(
              planned(PLAN.groups, {
                settings: { ...withReset(false, 0), dailyMinutes: 120 },
              })
            )
          );

          expect(screen.getByRole('status', { name: 'Hours a day' })).toHaveTextContent(
            '2½ hours'
          );
        });
      });
    });
  });
});
