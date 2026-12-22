import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import DayPlanSection from './DayPlanSection';
import WidgetFrame from './widgets/WidgetFrame';
import { toDateOnly } from '@/lib/itemDates';
import { ApiError } from '@/api/client';
import { deferred, settle } from '@/test/async';
import { EntitlementsProvider } from '@/context/EntitlementsContext';
import { announcePlanItemsChanged } from '@/lib/planItemsChanged';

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
const removeDayPlanEntry = vi.fn();
const listDayPlanCandidates = vi.fn();
const skipDayPlanEntry = vi.fn();
const orderCustomDayPlan = vi.fn();
const setFocusStyle = vi.fn();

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
  removeDayPlanEntry: (...a: unknown[]) => removeDayPlanEntry(...a),
  listDayPlanCandidates: (...a: unknown[]) => listDayPlanCandidates(...a),
  skipDayPlanEntry: (...a: unknown[]) => skipDayPlanEntry(...a),
  orderCustomDayPlan: (...a: unknown[]) => orderCustomDayPlan(...a),
  setFocusStyle: (...a: unknown[]) => setFocusStyle(...a),
}));

// The allowances suite mounts the card under the real entitlements provider;
// everywhere else there is no provider, so the caller reads as a member.
const getEntitlements = vi.fn();
vi.mock('@/api/entitlements', () => ({
  getEntitlements: (...a: unknown[]) => getEntitlements(...a),
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'guest-1' }, isAuthenticated: true }),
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
/** Done for good's dialog about an entry (FS-9UZD3 R15); STEP's by default. */
const removeDialog = (text = 'Write the release notes') => ({ name: `'${text}' is done for good` });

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
  // These suites drive the queue through Path; the default style (Up next) has its own test.
  settings: { asked: true, resetEnabled: true, resetHour: 0, resetKeepTodos: false, focusStyle: 'path' },
  ...extra,
});

const notPlanned = (extra: Record<string, unknown> = {}) => ({
  planId: 'plan-1',
  date: today(),
  status: 'not_planned',
  refreshesRemaining: 3,
  groups: [],
  // Asked already, so the card is the plain one; the first ask overrides it.
  settings: { asked: true, resetEnabled: true, resetHour: 0, resetKeepTodos: false, focusStyle: 'path' },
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
      ? { asked: true, dailyMinutes, resetEnabled: true, resetHour: 0, resetKeepTodos: false }
      : { asked: true, resetEnabled: true, resetHour: 0, resetKeepTodos: false },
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
  // The card opens in Focus (FS-BQ6GA R40); every test outside 'Focus mode'
  // is about List, the card as it was, so it starts there.
  window.localStorage.setItem('dayPlanMode', 'list');
  fetchChecklist.mockReset().mockResolvedValue(ITEMS);
  getDayPlan.mockReset().mockResolvedValue(PLAN);
  getCustomDayPlan.mockReset().mockResolvedValue(myDay());
  addCustomDayPlanEntry.mockReset();
  removeCustomDayPlanEntry.mockReset().mockResolvedValue(undefined);
  removeDayPlanEntry.mockReset().mockResolvedValue(undefined);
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
  orderCustomDayPlan.mockReset();
  // The account stores the style and answers it alone (FS-BQ6GA R69).
  setFocusStyle.mockReset().mockImplementation(async (style: string) => style);
  skipDayPlanEntry
    .mockReset()
    .mockImplementation(async (id: string) => ({
      ...[STEP, NEW, DONE].find((e) => e.id === id),
      skippedAt: new Date().toISOString(),
    }));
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

  describe('Focus mode (FS-BQ6GA R40–R52)', () => {
    beforeEach(() => window.localStorage.removeItem('dayPlanMode'));

    const focus = () => screen.getByRole('region', { name: 'Focus' });
    /** The current to-do: the step Path opens in place (R42, R61). */
    const current = () => within(focus()).getByRole('listitem', { current: 'step' });
    const press = (name: string) =>
      userEvent.click(within(current()).getByRole('button', { name }));
    const mode = (name: 'List' | 'Focus') =>
      within(screen.getByRole('group', { name: 'Mode' })).getByRole('button', { name });
    const renderFocus = async () => {
      mount();
      await screen.findByRole('region', { name: 'Focus' });
    };

    it('should open in Focus beside the plan switch, and remember List on this device', async () => {
      await renderFocus();
      expect(mode('Focus')).toHaveAttribute('aria-pressed', 'true');
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      expect(within(current()).getByText('1 of 3')).toBeTruthy();
      expect(within(current()).getByText('Start here')).toBeTruthy();

      await userEvent.click(mode('List'));

      expect(screen.queryByRole('region', { name: 'Focus' })).toBeNull();
      expect(screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' })).toBeTruthy();
      expect(window.localStorage.getItem('dayPlanMode')).toBe('list');
      cleanup();
      mount();
      await screen.findByRole('checkbox', { name: 'Done for today: Write the release notes' });
      expect(mode('List')).toHaveAttribute('aria-pressed', 'true');
    });

    it('should show no switch while the plan has no entries (R40, R64)', async () => {
      getDayPlan.mockResolvedValue(planned([]));
      mount();
      expect(await screen.findByText('Nothing to plan for today.')).toBeTruthy();
      expect(screen.queryByRole('group', { name: 'Mode' })).toBeNull();
    });

    it('should tick the current to-do on Done for today without the ask, and serve the next (R47)', async () => {
      await renderFocus();

      await press('Done for today');

      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-step', undefined);
      expect(within(current()).getByText('Book a demo slot')).toBeTruthy();
      expect(within(current()).getByText('2 of 3')).toBeTruthy();
      expect(within(current()).getByText('Now')).toBeTruthy();
      expect(screen.queryByText(/Also mark/)).toBeNull();
      expect(updateChecklistItem).not.toHaveBeenCalled();
    });

    it('should tick and then mark the item done on Done for good (R48)', async () => {
      updateChecklistItem.mockImplementation(async (id: string) => ({
        ...ITEMS.find((i) => i.id === id),
        done: true,
      }));
      await renderFocus();

      await press('Done for good');

      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-step', undefined);
      await waitFor(() =>
        expect(updateChecklistItem).toHaveBeenCalledWith('S1', { done: true }, 'plan-1')
      );
      expect(within(focus()).getByText('done for good')).toBeTruthy();
      // Then it asks about the plan (FS-9UZD3 R5).
      const dialog = await screen.findByRole('dialog', removeDialog());
      expect(within(dialog).getByText("It's checked off in your plan. Remove it from your day plan too?")).toBeTruthy();
    });

    it('should only tick on Done for good when the item is already done (R48), then ask (FS-9UZD3 R5)', async () => {
      getDayPlan.mockResolvedValue(planned([{ label: 'Bugs', entries: [DONE] }]));
      await renderFocus();

      await press('Done for good');

      expect(tickDayPlanEntry).toHaveBeenCalledWith('e-done', undefined);
      expect(await screen.findByRole('dialog', removeDialog('Fix the login bug'))).toBeTruthy();
      expect(updateChecklistItem).not.toHaveBeenCalled();
    });

    describe("Done for good's ask (FS-9UZD3 R6, R15, R16)", () => {
      const asked = () => screen.queryByRole('dialog', removeDialog());
      const answer = (name: 'Remove' | 'Keep') =>
        userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));
      const marksDone = () =>
        updateChecklistItem.mockImplementation(async (id: string) => ({
          ...ITEMS.find((i) => i.id === id),
          done: true,
        }));
      const doneForGood = async () => {
        await renderFocus();
        await press('Done for good');
        await screen.findByRole('dialog', removeDialog());
      };
      const toList = () => userEvent.click(mode('List'));

      beforeEach(() => marksDone());

      it("should take the entry off FireIntelligence on Remove, and out of the day's progress (R6)", async () => {
        const call = deferred<void>();
        removeDayPlanEntry.mockReturnValue(call.promise);
        await doneForGood();

        await answer('Remove');

        expect(removeDayPlanEntry).toHaveBeenCalledWith('e-step');
        expect(asked()).toBeNull();
        await toList();
        // Gone at once, before the call lands.
        expect(screen.queryByText('Write the release notes')).toBeNull();
        expect(screen.getByText(/0 of 2 done today/)).toBeTruthy();
        await act(async () => call.resolve());
        expect(screen.queryByText('Write the release notes')).toBeNull();
        expect(removeCustomDayPlanEntry).not.toHaveBeenCalled();
      });

      it('should drop a group left empty by the Remove (R6)', async () => {
        getDayPlan.mockResolvedValue(
          planned([
            { label: 'Release', entries: [STEP] },
            { label: 'Bugs', entries: [DONE] },
          ])
        );
        await doneForGood();

        await answer('Remove');
        await toList();

        expect(screen.queryByRole('heading', { name: 'Release' })).toBeNull();
        expect(screen.getByRole('heading', { name: 'Bugs' })).toBeTruthy();
      });

      it('should leave the entry on Keep', async () => {
        await doneForGood();

        await answer('Keep');

        expect(asked()).toBeNull();
        expect(removeDayPlanEntry).not.toHaveBeenCalled();
        await toList();
        expect(screen.getByText('Write the release notes')).toBeTruthy();
      });

      it('should wait for an answer, however long it takes (R15)', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
        await doneForGood();

        await act(async () => {
          vi.advanceTimersByTime(60_000);
        });

        expect(asked()).toBeTruthy();
      });

      it('should ask about each of two presses that overlap, one after the other (R16)', async () => {
        getDayPlan.mockResolvedValue(planned([{ label: 'Release', entries: [STEP, DONE] }]));
        const slow = deferred<unknown>();
        updateChecklistItem.mockReturnValue(slow.promise);
        await renderFocus();
        await press('Done for good');
        // The second press lands first; the first one's done is still out.
        await press('Done for good');
        await screen.findByRole('dialog', removeDialog('Fix the login bug'));
        await act(async () => slow.resolve({ ...ITEMS.find((i) => i.id === 'S1'), done: true }));

        expect(screen.getAllByRole('dialog')).toHaveLength(1);
        await answer('Remove');
        expect(asked()).toBeTruthy();
        await answer('Remove');

        expect(removeDayPlanEntry.mock.calls).toEqual([['e-done'], ['e-step']]);
        expect(screen.queryByRole('dialog')).toBeNull();
      });

      it('should keep the entry on Escape, and never tick the next to-do from the keyboard (R15)', async () => {
        await doneForGood();

        // The keyboard is the dialog's while it is open.
        expect(screen.getByRole('dialog').contains(document.activeElement)).toBe(true);
        await userEvent.keyboard('{Escape}');

        expect(asked()).toBeNull();
        expect(removeDayPlanEntry).not.toHaveBeenCalled();
        expect(tickDayPlanEntry).toHaveBeenCalledTimes(1);
      });

      it('should drop the ask when a redraw takes the entry it is about (R16)', async () => {
        const redraw = deferred<unknown>();
        planMyDay.mockReturnValue(redraw.promise);
        await doneForGood();

        await userEvent.click(planAgain());
        expect(asked()).toBeNull();
        await act(async () => redraw.resolve(planned([{ label: 'Bugs', entries: [DONE] }])));

        expect(screen.queryByRole('dialog')).toBeNull();
      });

      it('should not ask when the done fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        updateChecklistItem.mockRejectedValue(unavailable());
        await renderFocus();

        await press('Done for good');

        expect(await screen.findByText("Couldn't mark it done. Please try again.")).toBeTruthy();
        expect(screen.queryByText(/is done for good/)).toBeNull();
      });

      it('should not ask when the tick fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        tickDayPlanEntry.mockRejectedValue(unavailable());
        await renderFocus();

        await press('Done for good');
        await settle();

        expect(updateChecklistItem).not.toHaveBeenCalled();
        expect(screen.queryByText(/is done for good/)).toBeNull();
      });

      it('should put the entry back and say so on FireIntelligence when the Remove fails (R6)', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        removeDayPlanEntry.mockRejectedValue(unavailable('not found, prose that may change'));
        await doneForGood();

        await answer('Remove');

        expect(
          await screen.findByText("Couldn't remove it from today's plan. Please try again.")
        ).toBeTruthy();
        await toList();
        expect(screen.getByText('Write the release notes')).toBeTruthy();
        // In its place: first in its group, before the demo slot.
        const release = screen.getByRole('heading', { name: 'Release' }).closest('div')!.parentElement!;
        expect(within(release).getAllByRole('listitem')[0].textContent).toContain('Write the release notes');
      });

      it('should re-read quietly when the entry is already gone (R6)', async () => {
        removeDayPlanEntry.mockRejectedValue(notFound('prose that may change'));
        await doneForGood();
        const reads = getDayPlan.mock.calls.length;

        await answer('Remove');

        await waitFor(() => expect(getDayPlan.mock.calls.length).toBe(reads + 1));
        await settle();
        expect(screen.queryByText(/Couldn.t remove it/)).toBeNull();
      });

      describe('on My day', () => {
        const MINE = {
          id: 'c-1',
          kind: 'existing_item',
          itemId: 'S1',
          parentItemId: 'M1',
          text: 'Write the release notes',
          reason: '',
          ticked: false,
        };
        const MILESTONE = { ...MINE, id: 'c-2', itemId: 'M1', parentItemId: undefined, text: 'Ship the beta' };

        beforeEach(() => {
          getDayPlan.mockResolvedValue(notPlanned());
          getCustomDayPlan.mockResolvedValue(myDay([MINE, MILESTONE]));
          tickDayPlanEntry.mockImplementation(async (id: string) => ({
            ...[MINE, MILESTONE].find((e) => e.id === id),
            ticked: true,
          }));
        });

        it("should ask, and take the entry off My day on Remove (R5, R6)", async () => {
          await doneForGood();

          await answer('Remove');

          expect(removeCustomDayPlanEntry).toHaveBeenCalledWith('c-1');
          expect(removeDayPlanEntry).not.toHaveBeenCalled();
          expect(asked()).toBeNull();
          await toList();
          expect(within(screen.getByRole('list', { name: 'My day' })).queryByText('Write the release notes')).toBeNull();
          expect(screen.getByText('Ship the beta')).toBeTruthy();
        });

        it('should take it off only the plan it was pressed in (Edge States)', async () => {
          getDayPlan.mockResolvedValue(PLAN);
          await renderFocus();
          await userEvent.click(
            within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'My day' })
          );
          await press('Done for good');
          await screen.findByRole('dialog', removeDialog());

          await answer('Remove');

          expect(removeCustomDayPlanEntry).toHaveBeenCalledWith('c-1');
          expect(removeDayPlanEntry).not.toHaveBeenCalled();
        });
      });
    });

    describe('a new step (R49)', () => {
      beforeEach(() => {
        getDayPlan.mockResolvedValue(planned([{ label: 'Release', entries: [NEW, STEP] }]));
      });

      it('should add the step first, then tick it bound to the new item', async () => {
        createsDemoSlot();
        await renderFocus();

        await press('Done for today');

        await waitFor(() => expect(tickDayPlanEntry).toHaveBeenCalledWith('e-new', 'S9'));
        expect(createChecklistItem).toHaveBeenCalledWith('Book a demo slot', 'plan-1', 'longterm', {
          type: 'task',
          parentId: 'M1',
        });
        expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      });

      it('should tick nothing when the add fails, and say so as the add does', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        createChecklistItem.mockRejectedValue(new Error('down'));
        await renderFocus();

        await press('Done for good');

        expect(await screen.findByText('Failed to add suggested task. Please try again.')).toBeTruthy();
        expect(tickDayPlanEntry).not.toHaveBeenCalled();
        expect(updateChecklistItem).not.toHaveBeenCalled();
        expect(within(current()).getByText('Book a demo slot')).toBeTruthy();
      });

      it('should hold the actions while the add is in flight (R49)', async () => {
        createChecklistItem.mockReturnValue(deferred<unknown>().promise);
        await renderFocus();

        await press('Done for today');

        for (const name of ['Done for today', 'Done for good', 'Skip for now']) {
          expect(within(current()).getByRole('button', { name })).toBeDisabled();
        }
      });

      it('should tick nothing when Plan again starts while the add is in flight (R51)', async () => {
        const create = deferred<unknown>();
        createChecklistItem.mockReturnValue(create.promise);
        planMyDay.mockReturnValue(deferred<unknown>().promise);
        await renderFocus();

        await press('Done for today');
        await userEvent.click(planAgain());
        await act(async () =>
          create.resolve(item('S9', { parentId: 'M1', description: 'Book a demo slot' }))
        );

        expect(tickDayPlanEntry).not.toHaveBeenCalled();
      });
    });

    describe('Skip for now (R50)', () => {
      it('should send the current to-do to the end at once, tagged, and persist it', async () => {
        const call = deferred<unknown>();
        skipDayPlanEntry.mockReturnValue(call.promise);
        await renderFocus();

        await press('Skip for now');

        expect(skipDayPlanEntry).toHaveBeenCalledWith('e-step');
        expect(within(current()).getByText('Book a demo slot')).toBeTruthy();
        const steps = within(focus()).getAllByRole('listitem');
        expect(steps.at(-1)).toHaveTextContent('Write the release notes');
        expect(steps.at(-1)).toHaveTextContent('skipped');
        await act(async () => call.resolve({ ...STEP, skippedAt: new Date().toISOString() }));
        expect(within(current()).getByText('Book a demo slot')).toBeTruthy();
      });

      it('should send it after one the server skipped, even when this clock runs behind (R20)', async () => {
        // The server's stamp is an hour ahead of this device's clock.
        const ahead = new Date(Date.now() + 60 * 60_000).toISOString();
        getDayPlan.mockResolvedValue(
          planned([{ label: 'Release', entries: [STEP, { ...DONE, skippedAt: ahead }] }])
        );
        skipDayPlanEntry.mockReturnValue(deferred<unknown>().promise);
        await renderFocus();
        expect(within(current()).getByText('Write the release notes')).toBeTruthy();

        await press('Skip for now');

        expect(within(current()).getByText('Fix the login bug')).toBeTruthy();
        expect(within(focus()).getAllByRole('listitem').at(-1)).toHaveTextContent(
          'Write the release notes'
        );
      });

      it('should move it back when the skip fails', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        skipDayPlanEntry.mockRejectedValue(unavailable());
        await renderFocus();

        await press('Skip for now');

        await waitFor(() =>
          expect(within(current()).getByText('Write the release notes')).toBeTruthy()
        );
        expect(within(focus()).queryByText('skipped')).toBeNull();
      });

      it('should quietly read the day again when the entry went with a redraw, by code', async () => {
        const error = vi.spyOn(console, 'error').mockImplementation(() => {});
        skipDayPlanEntry.mockRejectedValue(notFound('prose that may change'));
        await renderFocus();

        await press('Skip for now');

        await waitFor(() => expect(getDayPlan).toHaveBeenCalledTimes(2));
        expect(error).not.toHaveBeenCalled();
        expect(screen.queryByTestId('day-plan-skeleton')).toBeNull();
      });
    });

    it('should hold the actions while Plan again is drawing (R51)', async () => {
      planMyDay.mockReturnValue(deferred<unknown>().promise);
      await renderFocus();

      await userEvent.click(planAgain());

      for (const name of ['Done for today', 'Done for good', 'Skip for now']) {
        expect(within(current()).getByRole('button', { name })).toBeDisabled();
      }
    });

    it("should hold the actions while the current to-do's own skip is in flight (R51)", async () => {
      getDayPlan.mockResolvedValue(planned([{ label: 'Release', entries: [STEP] }]));
      const call = deferred<unknown>();
      skipDayPlanEntry.mockReturnValue(call.promise);
      await renderFocus();

      await press('Skip for now');

      for (const name of ['Done for today', 'Done for good', 'Skip for now']) {
        expect(within(current()).getByRole('button', { name })).toBeDisabled();
      }
      await act(async () => call.resolve({ ...STEP, skippedAt: new Date().toISOString() }));
      expect(within(current()).getByRole('button', { name: 'Done for today' })).toBeEnabled();
    });

    it("should hold the actions while the current to-do's own tick is in flight (R51)", async () => {
      getDayPlan.mockResolvedValue(
        planned([{ label: 'Release', entries: [{ ...STEP, ticked: true }, NEW] }])
      );
      const call = deferred<undefined>();
      untickDayPlanEntry.mockReturnValue(call.promise);
      window.localStorage.setItem('dayPlanMode', 'list');
      await renderSection();

      // Unticked in List, it is the current to-do again while the untick is in flight.
      await userEvent.click(
        screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' })
      );
      await userEvent.click(mode('Focus'));

      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      for (const name of ['Done for today', 'Done for good', 'Skip for now']) {
        expect(within(current()).getByRole('button', { name })).toBeDisabled();
      }
      await act(async () => call.resolve(undefined));
      expect(within(current()).getByRole('button', { name: 'Done for today' })).toBeEnabled();
    });

    it('should open in Focus with storage blocked, and keep a pick of List for the visit (R40)', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new DOMException('blocked', 'SecurityError');
      });
      await renderFocus();
      expect(mode('Focus')).toHaveAttribute('aria-pressed', 'true');

      await userEvent.click(mode('List'));

      expect(screen.queryByRole('region', { name: 'Focus' })).toBeNull();
      expect(mode('List')).toHaveAttribute('aria-pressed', 'true');
    });

    it("should serve My day's queue with its add controls still there", async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      getCustomDayPlan.mockResolvedValue(
        myDay([
          { id: 'c-1', kind: 'existing_item', itemId: 'S1', parentItemId: 'M1', text: 'Write the release notes', reason: '', ticked: false, skippedAt: '2026-12-10T09:00:00Z' },
          { id: 'c-2', kind: 'existing_item', itemId: 'M1', text: 'Ship the beta', reason: '', ticked: false },
        ])
      );
      await renderFocus();

      expect(within(current()).getByText('Ship the beta')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Add to-dos' })).toBeTruthy();
    });

    it("should show That's the day once every entry is ticked (R63)", async () => {
      getDayPlan.mockResolvedValue(
        planned([{ label: 'Release', entries: [{ ...STEP, ticked: true }] }])
      );
      await renderFocus();

      expect(within(focus()).getByRole('heading', { name: "That's the day" })).toBeTruthy();
      expect(within(focus()).getByText('All 1 done.')).toBeTruthy();
    });
  });

  describe('the focus style in the cogs (FS-BQ6GA R67–R70)', () => {
    beforeEach(() => window.localStorage.removeItem('dayPlanMode'));

    /** Path's rail: what tells Path from the other three styles (R61). */
    const pathRail = () => screen.queryByRole('list', { name: 'Your day, step by step' });
    const styleTrigger = () => screen.getByRole('button', { name: /^Focus style/ });
    const openCog = () => userEvent.click(cog()!);
    const back = () => userEvent.click(screen.getByRole('button', { name: 'Back to day plan' }));
    const pickStyle = async (label: string) => {
      await userEvent.click(styleTrigger());
      await userEvent.click(screen.getByRole('option', { name: label }));
    };
    const withStyle = (focusStyle: string) =>
      planned(PLAN.groups, { settings: { ...PLAN.settings, focusStyle } });

    it("should show the style in both cogs, below the others, and render Focus in a new one at once while it saves", async () => {
      getDayPlan.mockResolvedValue(withStyle('path'));
      getCustomDayPlan.mockResolvedValue(myDay([{ ...STEP, id: 'c-step', reason: '' }]));
      const saved = deferred<string>();
      setFocusStyle.mockReturnValue(saved.promise);
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      expect(pathRail()).toBeTruthy();

      await openCog();
      const blocks = [/^Hours a day$/, /^Start fresh each day$/, /^Focus style$/].map(
        (name) => screen.getByText(name)
      );
      expect(blocks.map((b) => b.compareDocumentPosition(blocks[2]))).toEqual([
        Node.DOCUMENT_POSITION_FOLLOWING,
        Node.DOCUMENT_POSITION_FOLLOWING,
        0,
      ]);
      expect(styleTrigger()).toHaveAccessibleName('Focus style Path');
      await pickStyle('Deck');
      expect(setFocusStyle).toHaveBeenCalledExactlyOnceWith('deck');
      await back();

      // Shown at once, before the save lands (R69).
      expect(screen.getByRole('region', { name: 'Focus' })).toBeTruthy();
      expect(pathRail()).toBeNull();
      await act(async () => saved.resolve('deck'));
      expect(pathRail()).toBeNull();

      // My day's cog holds it too, under the reset, with no hours (R67).
      await userEvent.click(
        within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'My day' })
      );
      await openCog();
      expect(screen.queryByText('Hours a day')).toBeNull();
      expect(screen.getByText('Start fresh each day')).toBeTruthy();
      expect(styleTrigger()).toHaveAccessibleName('Focus style Deck');
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it('should return to the saved style and say so quietly when the last save fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      getDayPlan.mockResolvedValue(withStyle('spotlight'));
      setFocusStyle.mockRejectedValue(unavailable());
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      await openCog();

      await pickStyle('Path');

      await screen.findByText("Couldn't save. Try again.");
      expect(styleTrigger()).toHaveAccessibleName('Focus style Spotlight');
      await back();
      expect(pathRail()).toBeNull();
      // Opening the cog again starts without the failure (FS-KK5FT R41).
      await openCog();
      expect(screen.queryByText("Couldn't save. Try again.")).toBeNull();
    });

    it("should keep a style saved during a re-read over the older one the read brings back", async () => {
      // Turning the reset off while My day is not planned reads the day
      // again (FS-KK5FT R42): that read is held while the style saves.
      getDayPlan.mockResolvedValue(withStyle('deck'));
      setDayPlanReset.mockImplementation(
        async (_: string, resetEnabled: boolean, resetHour: number, resetKeepTodos: boolean) => ({
          ...withStyle('deck').settings,
          resetEnabled,
          resetHour,
          resetKeepTodos,
        })
      );
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      await openCog();
      const read = deferred<unknown>();
      getDayPlan.mockImplementationOnce(() => read.promise);
      await userEvent.click(screen.getByRole('switch', { name: 'Start fresh each day' }));
      await waitFor(() => expect(getDayPlan).toHaveBeenCalledTimes(2));

      await pickStyle('Path');
      await waitFor(() => expect(setFocusStyle).toHaveBeenCalledWith('path'));
      await settle();
      await act(async () =>
        read.resolve(
          planned(PLAN.groups, {
            settings: { ...withStyle('deck').settings, resetEnabled: false },
          })
        )
      );

      expect(styleTrigger()).toHaveAccessibleName('Focus style Path');
      await back();
      expect(pathRail()).toBeTruthy();
    });

    it('should render Up next, the default, for a style this client does not know (R70)', async () => {
      getDayPlan.mockResolvedValue(withStyle('carousel'));
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      expect(pathRail()).toBeNull();
      await openCog();
      expect(styleTrigger()).toHaveAccessibleName('Focus style Up next');
    });
  });

  describe('Order my day (FS-BQ6GA R53–R58)', () => {
    /** My day's own entries, in the order picked: no whys yet. */
    const COOK = { id: 'c-cook', kind: 'existing_item', itemId: 'S1', parentItemId: 'M1', text: 'Write the release notes', reason: '', ticked: false };
    const SHOP = { id: 'c-shop', kind: 'existing_item', itemId: 'M1', text: 'Ship the beta', reason: '', ticked: false };
    const PICKED = myDay([COOK, SHOP], { ordersRemaining: 5 });
    /** FireIntelligence's order of PICKED: shop first, each with a why. */
    const ORDERED = myDay(
      [
        { ...SHOP, reason: 'Everything else hangs off it' },
        { ...COOK, reason: 'Notes follow the ship' },
      ],
      { ordersRemaining: 4 }
    );

    const focus = () => screen.getByRole('region', { name: 'Focus' });
    const current = () => within(focus()).getByRole('listitem', { current: 'step' });
    const orderButton = () => screen.queryByRole('button', { name: 'Order my day' });
    /** Text on screen, not the status line that also announces it. */
    const VISIBLE = { ignore: '[role="status"], [role="status"] *, script, style' };

    beforeEach(() => {
      window.localStorage.removeItem('dayPlanMode');
      getDayPlan.mockResolvedValue(notPlanned());
      getCustomDayPlan.mockResolvedValue(PICKED);
    });

    it('should nudge in Focus before ordering, and serve FireIntelligence\'s order with its whys once pressed (R53, R55)', async () => {
      orderCustomDayPlan.mockResolvedValue({ outcome: 'ordered', plan: ORDERED });
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      expect(screen.getByText('Not sure where to start?')).toBeTruthy();
      // Only the press orders, never the read (ADR-0019).
      expect(orderCustomDayPlan).not.toHaveBeenCalled();

      await userEvent.click(orderButton()!);

      expect(orderCustomDayPlan).toHaveBeenCalledWith('plan-1', today());
      expect(within(current()).getByText('Ship the beta')).toBeTruthy();
      expect(within(current()).getByText('Everything else hangs off it')).toBeTruthy();
      expect(screen.queryByText('Not sure where to start?')).toBeNull();
      expect(screen.getByRole('button', { name: 'order again' })).toBeTruthy();
    });

    it("should say it is working while the order runs, holding My day's ticks and removes but not its adds (R54)", async () => {
      const call = deferred<unknown>();
      orderCustomDayPlan.mockReturnValue(call.promise);
      window.localStorage.setItem('dayPlanMode', 'list');
      mount();
      await screen.findByRole('list', { name: 'My day' });

      await userEvent.click(orderButton()!);

      expect(screen.getByRole('status')).toHaveTextContent(/is working out where to start/);
      expect(orderButton()).toBeNull();
      const tick = screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' });
      expect(tick).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Remove Ship the beta' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Add to-dos' })).toBeEnabled();

      await act(async () => call.resolve({ outcome: 'ordered', plan: ORDERED }));

      // Said politely once it lands.
      expect(screen.getByRole('status')).toHaveTextContent(/^Ordered by FireIntelligence\.$/);
      expect(within(screen.getByRole('list', { name: 'My day' })).getAllByRole('listitem')[0]).toHaveTextContent('Ship the beta');
      expect(screen.getByText(/^Ordered by/, VISIBLE)).toHaveTextContent('Ordered by FireIntelligence');
      // The pressed button is gone: the focus comes back to order again.
      expect(screen.getByRole('button', { name: 'order again' })).toHaveFocus();
    });

    it('should keep your order on kept, say so until the next order, and still offer one (R55)', async () => {
      orderCustomDayPlan
        .mockResolvedValueOnce({ outcome: 'kept', plan: PICKED })
        .mockReturnValueOnce(deferred<unknown>().promise);
      mount();
      await screen.findByRole('region', { name: 'Focus' });

      await userEvent.click(orderButton()!);

      const KEPT = "FireIntelligence couldn't order your day, so it kept your order.";
      expect(screen.getByRole('status')).toHaveTextContent(KEPT);
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();

      await userEvent.click(orderButton()!);

      expect(screen.getByRole('status')).not.toHaveTextContent(/kept your order/);
      expect(screen.queryByText(/kept your order/)).toBeNull();
    });

    it('should say there are no more orders today on a 429, by code, the plan as it was (R57)', async () => {
      orderCustomDayPlan.mockRejectedValue(
        apiError('DAY_PLAN_ORDER_LIMIT', 429, 'prose that may change')
      );
      mount();
      await screen.findByRole('region', { name: 'Focus' });

      await userEvent.click(orderButton()!);

      expect(screen.getByText('No more orders today', VISIBLE)).toBeTruthy();
      expect(orderButton()).toBeNull();
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      // Said politely, and the pressed button's focus goes somewhere named.
      expect(screen.getByRole('status')).toHaveTextContent('No more orders today');
      expect(screen.getByRole('group', { name: 'Order my day' })).toHaveFocus();
    });

    it('should keep no more orders today when a re-read taken before the refusal lands after it (R57)', async () => {
      const reread = deferred<unknown>();
      getCustomDayPlan.mockResolvedValueOnce(PICKED).mockReturnValueOnce(reread.promise);
      // A refused tick re-reads both plans quietly.
      tickDayPlanEntry.mockRejectedValue(
        apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change')
      );
      orderCustomDayPlan.mockRejectedValue(
        apiError('DAY_PLAN_ORDER_LIMIT', 429, 'prose that may change')
      );
      window.localStorage.setItem('dayPlanMode', 'list');
      mount();
      await screen.findByRole('list', { name: 'My day' });
      fireEvent.click(screen.getByRole('checkbox', { name: 'Done for today: Ship the beta' }));
      await waitFor(() => expect(getCustomDayPlan).toHaveBeenCalledTimes(2));

      await userEvent.click(orderButton()!);
      expect(screen.getByText('No more orders today', VISIBLE)).toBeTruthy();
      // Read before the refusal, it still counts 5: the count only falls within a day.
      await act(async () => reread.resolve(PICKED));

      expect(orderButton()).toBeNull();
      expect(screen.getByText('No more orders today', VISIBLE)).toBeTruthy();
    });

    it('should name the block the focus comes back to when the order leaves Focus nothing to offer (R56)', async () => {
      orderCustomDayPlan.mockResolvedValue({
        outcome: 'ordered',
        plan: myDay(
          [
            { ...SHOP, reason: 'Everything else hangs off it' },
            { ...COOK, reason: 'Notes follow the ship', ticked: true },
          ],
          { ordersRemaining: 4 }
        ),
      });
      mount();
      await screen.findByRole('region', { name: 'Focus' });

      await userEvent.click(orderButton()!);
      await settle();

      expect(screen.queryByRole('button', { name: 'order again' })).toBeNull();
      expect(screen.getByRole('group', { name: 'Order my day' })).toHaveFocus();
    });

    it("should credit FireIntelligence in List once ordered, with no more orders at 0 left, and offer nothing on FireIntelligence's plan (R56, R58)", async () => {
      window.localStorage.setItem('dayPlanMode', 'list');
      getDayPlan.mockResolvedValue(PLAN);
      getCustomDayPlan.mockResolvedValue({ ...ORDERED, ordersRemaining: 0 });
      await renderSection();

      expect(orderButton()).toBeNull();
      expect(screen.queryByText(/^Ordered by/, VISIBLE)).toBeNull();

      await userEvent.click(
        within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'My day' })
      );

      expect(screen.getByText(/^Ordered by/, VISIBLE)).toHaveTextContent('Ordered by FireIntelligence');
      expect(screen.getByText('No more orders today', VISIBLE)).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'order again' })).toBeNull();
    });

    it('should say the order failed and keep the button on any other failure (R57)', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      orderCustomDayPlan.mockRejectedValue(unavailable());
      mount();
      await screen.findByRole('region', { name: 'Focus' });

      await userEvent.click(orderButton()!);

      expect(screen.getByRole('status')).toHaveTextContent("Couldn't order your day. Try again.");
      expect(orderButton()).toBeEnabled();
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
    });

    describe('a response the server built before the order, landing after it (R55)', () => {
      /** My day's rows by their to-do's text, in order. */
      const rowTexts = () =>
        within(screen.getByRole('list', { name: 'My day' }))
          .getAllByRole('button', { name: /^Remove / })
          .map((b) => b.getAttribute('aria-label')!.replace(/^Remove /, ''));
      const LOGIN = { id: 'c-login', kind: 'existing_item', itemId: 'S2', parentItemId: 'M1', text: 'Fix the login bug', reason: '', ticked: false };
      const expectOrdered = () => {
        expect(screen.getByText('Everything else hangs off it')).toBeTruthy();
        expect(screen.getByText(/^Ordered by/, VISIBLE)).toBeTruthy();
        expect(screen.queryByText('Not sure where to start?')).toBeNull();
      };

      beforeEach(() => window.localStorage.setItem('dayPlanMode', 'list'));

      it("should keep the order on screen when an add sent before it lands after it, the add last", async () => {
        const add = deferred<unknown>();
        addCustomDayPlanEntry.mockReturnValue(add.promise);
        listDayPlanCandidates.mockResolvedValue([
          { itemId: 'S2', text: 'Fix the login bug', parentItemId: 'M1', parentText: 'Ship the beta' },
        ]);
        orderCustomDayPlan.mockResolvedValue({ outcome: 'ordered', plan: ORDERED });
        mount();
        await screen.findByRole('list', { name: 'My day' });
        await userEvent.click(screen.getByRole('button', { name: 'Add to-dos' }));
        await userEvent.click(await screen.findByRole('button', { name: /^Fix the login bug/ }));

        await userEvent.click(orderButton()!);
        expect(rowTexts()).toEqual(['Ship the beta', 'Write the release notes']);
        // Built before the order committed: the old positions, no whys.
        await act(async () =>
          add.resolve(myDay([COOK, SHOP, LOGIN], { ordersRemaining: 5 }))
        );

        expect(rowTexts()).toEqual(['Ship the beta', 'Write the release notes', 'Fix the login bug']);
        expectOrdered();
      });

      it('should keep the order on screen when a re-read taken before it lands after it', async () => {
        const reread = deferred<unknown>();
        getCustomDayPlan.mockResolvedValueOnce(PICKED).mockReturnValueOnce(reread.promise);
        // A refused tick re-reads both plans quietly.
        tickDayPlanEntry.mockRejectedValue(
          apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change')
        );
        orderCustomDayPlan.mockResolvedValue({ outcome: 'ordered', plan: ORDERED });
        mount();
        await screen.findByRole('list', { name: 'My day' });
        fireEvent.click(screen.getByRole('checkbox', { name: 'Done for today: Ship the beta' }));
        await waitFor(() => expect(getCustomDayPlan).toHaveBeenCalledTimes(2));

        await userEvent.click(orderButton()!);
        await act(async () => reread.resolve(PICKED));

        expect(rowTexts()).toEqual(['Ship the beta', 'Write the release notes']);
        expectOrdered();
      });
    });

    it("should hold My day's Focus actions while ordering, but not a Skip on FireIntelligence's entry for a shared item (R54)", async () => {
      getDayPlan.mockResolvedValue(PLAN);
      orderCustomDayPlan.mockReturnValue(deferred<unknown>().promise);
      const pickPlan = (name: string) =>
        userEvent.click(within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name }));
      const action = (name: string) => within(current()).getByRole('button', { name });
      mount();
      await screen.findByRole('region', { name: 'Focus' });
      await pickPlan('My day');

      await userEvent.click(orderButton()!);

      for (const name of ['Done for today', 'Done for good', 'Skip for now']) {
        expect(action(name)).toBeDisabled();
      }
      await pickPlan('FireIntelligence');
      // STEP is S1, which My day holds too: its tick lands in My day, its skip doesn't.
      expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      expect(action('Done for today')).toBeDisabled();
      expect(action('Skip for now')).toBeEnabled();

      await userEvent.click(action('Skip for now'));
      expect(skipDayPlanEntry).toHaveBeenCalledWith('e-step');
    });

    describe('an order still in flight when the card moves on', () => {
      const WORKING = /is working out where to start/;
      const expectFree = () => {
        expect(screen.getByRole('status')).not.toHaveTextContent(WORKING);
        expect(orderButton()).toBeEnabled();
        for (const name of ['Done for today', 'Skip for now']) {
          expect(within(current()).getByRole('button', { name })).toBeEnabled();
        }
      };

      it("should free the new day's card, drop the old response, and leave a newer order working", async () => {
        freezeDate(new Date(2026, 9, 25, 23, 59));
        const first = deferred<unknown>();
        orderCustomDayPlan.mockReturnValueOnce(first.promise).mockReturnValueOnce(deferred<unknown>().promise);
        getCustomDayPlan.mockResolvedValue({ ...PICKED, date: '2026-10-25' });
        mount();
        await screen.findByRole('region', { name: 'Focus' });
        await userEvent.click(orderButton()!);
        expect(screen.getByRole('status')).toHaveTextContent(WORKING);

        getDayPlan.mockResolvedValue(notPlanned({ date: '2026-10-26' }));
        getCustomDayPlan.mockResolvedValue({ ...PICKED, date: '2026-10-26' });
        vi.setSystemTime(new Date(2026, 9, 26, 0, 1));
        await refocus();
        await waitFor(() => expect(getCustomDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-26'));
        await settle();

        expectFree();
        await userEvent.click(orderButton()!);
        expect(orderCustomDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-26');
        // Yesterday's order settles late: today's keeps working, its plan untouched.
        await act(async () => first.resolve({ outcome: 'ordered', plan: { ...ORDERED, date: '2026-10-25' } }));

        expect(screen.getByRole('status')).toHaveTextContent(WORKING);
        expect(within(current()).getByText('Write the release notes')).toBeTruthy();
      });

      it("should serve only the new day's entries when an order lands while a quiet day change reads it", async () => {
        window.localStorage.setItem('dayPlanMode', 'list');
        freezeDate(new Date(2026, 9, 25, 2, 0));
        const reset = (resetHour: number) =>
          ({ asked: true, resetEnabled: true, resetHour, resetKeepTodos: false });
        let settings = reset(0);
        getDayPlan.mockImplementation(async (_: string, date: string) => notPlanned({ date, settings }));
        // The new day's My day: other to-dos than the old day's.
        const LOGIN = { id: 'y-login', kind: 'existing_item', itemId: 'S2', parentItemId: 'M1', text: 'Fix the login bug', reason: '', ticked: false };
        const NOTES = { id: 'y-notes', kind: 'existing_item', itemId: 'S1', parentItemId: 'M1', text: 'Write the release notes', reason: '', ticked: false };
        const newDay = deferred<unknown>();
        getCustomDayPlan.mockImplementation((_: string, date: string) =>
          date === '2026-10-25'
            ? Promise.resolve({ ...PICKED, date })
            : newDay.promise
        );
        tickDayPlanEntry.mockRejectedValue(
          apiError('DAY_PLAN_ENTRY_NOT_TICKABLE', 400, 'prose that may change')
        );
        orderCustomDayPlan.mockResolvedValue({
          outcome: 'ordered',
          plan: myDay(
            [{ ...LOGIN, reason: 'It blocks sign-ups' }, { ...NOTES, reason: 'Notes follow the fix' }],
            { date: '2026-10-24', ordersRemaining: 4 }
          ),
        });
        const rowTexts = () =>
          within(screen.getByRole('list', { name: 'My day' }))
            .getAllByRole('button', { name: /^Remove / })
            .map((b) => b.getAttribute('aria-label')!.replace(/^Remove /, ''));
        mount();
        await screen.findByRole('list', { name: 'My day' });
        // Another device moved the reset to 4am: the refused tick's re-read
        // finds the day is the 24th and reads it without the skeleton.
        settings = reset(4);
        fireEvent.click(screen.getByRole('checkbox', { name: 'Done for today: Ship the beta' }));
        await waitFor(() => expect(getCustomDayPlan).toHaveBeenLastCalledWith('plan-1', '2026-10-24'));

        await userEvent.click(orderButton()!);

        expect(orderCustomDayPlan).toHaveBeenCalledWith('plan-1', '2026-10-24');
        expect(rowTexts()).toEqual(['Fix the login bug', 'Write the release notes']);
        // The new day's read, built before the order, lands after it.
        await act(async () =>
          newDay.resolve(myDay([NOTES, LOGIN], { date: '2026-10-24', ordersRemaining: 5 }))
        );

        expect(rowTexts()).toEqual(['Fix the login bug', 'Write the release notes']);
        expect(screen.getByText('It blocks sign-ups')).toBeTruthy();
      });

      it("should free the next plan's card and drop the old plan's response", async () => {
        const call = deferred<unknown>();
        orderCustomDayPlan.mockReturnValue(call.promise);
        const view = mount();
        await screen.findByRole('region', { name: 'Focus' });
        await userEvent.click(orderButton()!);

        view.rerender(<DayPlanSection planId="plan-2" />);
        await waitFor(() => expect(getCustomDayPlan).toHaveBeenLastCalledWith('plan-2', today()));
        await screen.findByRole('region', { name: 'Focus' });
        await settle();

        expectFree();
        await act(async () => call.resolve({ outcome: 'ordered', plan: ORDERED }));
        expect(within(current()).getByText('Write the release notes')).toBeTruthy();
        expect(screen.queryByText('Everything else hangs off it')).toBeNull();
      });
    });

    it('should render nothing when the order says the plan is not reachable, by code (R57, FS-02JBZ R70)', async () => {
      orderCustomDayPlan.mockRejectedValue(notFound('prose that may change'));
      mount();
      await screen.findByRole('region', { name: 'Focus' });

      await userEvent.click(orderButton()!);

      expect(screen.queryByRole('region', { name: 'Day plan' })).toBeNull();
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
      expect(fire).toHaveTextContent('FireIntelligence');
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
      expect(planMyDay).not.toHaveBeenCalled();
    });

    describe('its own state, the to-do\'s current title (FS-QVWTD §Change: My day keeps its own state, FS-9UZD3 R4)', () => {
      it('should show the to-do\'s current title, not the text it was added with', async () => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(myDay([{ ...MINE, text: 'Write the notes' }]));
        mount();
        await screen.findByRole('list', { name: 'My day' });

        expect(rowTexts()).toEqual(['Write the release notes']);
        expect(
          within(myDayList()).getByRole('checkbox', { name: 'Done for today: Write the release notes' })
        ).toBeTruthy();
        expect(screen.queryByText('Write the notes')).toBeNull();
      });

      it('should show a rename the middle card announces on the My day row', async () => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        mount();
        await screen.findByRole('list', { name: 'My day' });

        fetchChecklist.mockResolvedValue(
          ITEMS.map((i) => (i.id === 'S1' ? { ...i, description: 'Write the launch notes' } : i))
        );
        await act(async () => {
          announcePlanItemsChanged('plan-1');
        });

        await waitFor(() => expect(rowTexts()).toEqual(['Write the launch notes']));
        expect(screen.queryByText('Write the release notes')).toBeNull();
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

  describe('nothing to plan from (FS-QVWTD §Change: Nothing to plan from)', () => {
    const NOTHING = /plans your day from your milestones and their steps/;
    const NOTE = item('N1', { type: 'note', description: 'A note' });

    it('should show one quiet line, and no Cook up my day or Build it myself, on a plan with no task', async () => {
      getDayPlan.mockResolvedValue(notPlanned({ settings: { asked: false, resetEnabled: true, resetHour: 0, resetKeepTodos: false } }));
      // A note and an archived task are not something to plan from.
      fetchChecklist.mockResolvedValue([NOTE, item('X1', { archived: true })]);
      mount();

      const line = await screen.findByText(NOTHING);
      expect(line.textContent).toBe(
        'FireIntelligence plans your day from your milestones and their steps. Add one and it can start.'
      );
      expect(screen.queryByRole('button', { name: COOK })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Build it myself' })).toBeNull();
      expect(screen.queryByText(QUESTION)).toBeNull();
      // The cog and Hide stay.
      expect(cog()).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy();
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it('should read a stored empty plan the same way, with no Plan again and no plan switch', async () => {
      getDayPlan.mockResolvedValue(planned([]));
      fetchChecklist.mockResolvedValue([]);
      mount();

      expect(await screen.findByText(NOTHING)).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^(Plan again|Planning)/ })).toBeNull();
      expect(screen.queryByRole('group', { name: 'Plan' })).toBeNull();
      expect(screen.queryByText(/Start a milestone/)).toBeNull();
    });

    it('should keep Cook up my day when every task is done: revisions may still be due', async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      fetchChecklist.mockResolvedValue(ITEMS.map((i) => ({ ...i, done: true })));
      mount();

      expect(await cookUp()).toBeTruthy();
      expect(screen.queryByText(NOTHING)).toBeNull();
    });

    it('should give way to Cook up my day once the middle card announces a new task', async () => {
      getDayPlan.mockResolvedValue(notPlanned());
      fetchChecklist.mockResolvedValue([]);
      mount();
      await screen.findByText(NOTHING);

      fetchChecklist.mockResolvedValue([item('M1')]);
      await act(async () => {
        announcePlanItemsChanged('plan-1');
      });

      expect(await cookUp()).toBeTruthy();
      expect(screen.queryByText(NOTHING)).toBeNull();
    });
  });

  describe("the middle card's announce re-reads the day (FS-9UZD3 R2)", () => {
    it('should re-read both day plans and the items, and show a changed plan', async () => {
      await renderSection();
      expect(screen.getByText('Book a demo slot')).toBeTruthy();
      const before = [getDayPlan, getCustomDayPlan, fetchChecklist].map((f) => f.mock.calls.length);

      getDayPlan.mockResolvedValue(planned([{ label: 'Release', entries: [STEP] }]));
      await act(async () => {
        announcePlanItemsChanged('plan-1');
      });

      await waitFor(() => expect(screen.queryByText('Book a demo slot')).toBeNull());
      expect(screen.getByText('Write the release notes')).toBeTruthy();
      expect([getDayPlan, getCustomDayPlan, fetchChecklist].map((f) => f.mock.calls.length)).toEqual(
        before.map((n) => n + 1)
      );
      expect(getDayPlan).toHaveBeenLastCalledWith('plan-1', today());
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it("should not re-read on the card's own announce (Also mark done's Yes)", async () => {
      updateChecklistItem.mockResolvedValue({ ...ITEMS[1], done: true });
      await renderSection();
      const before = [getDayPlan, getCustomDayPlan, fetchChecklist].map((f) => f.mock.calls.length);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' }));
      await userEvent.click(await screen.findByRole('button', { name: 'Yes' }));
      await waitFor(() => expect(updateChecklistItem).toHaveBeenCalled());
      await settle();

      expect([getDayPlan, getCustomDayPlan, fetchChecklist].map((f) => f.mock.calls.length)).toEqual(before);
    });

    it("should ignore another plan's announce", async () => {
      await renderSection();
      const before = getDayPlan.mock.calls.length;

      await act(async () => {
        announcePlanItemsChanged('plan-2');
      });

      expect(getDayPlan.mock.calls.length).toBe(before);
    });

    it('should drop the re-read when a newer read started meanwhile', async () => {
      await renderSection();
      const stale = deferred<unknown>();
      getDayPlan.mockReturnValueOnce(stale.promise);
      await act(async () => {
        announcePlanItemsChanged('plan-1');
      });

      // A draw starts a newer read; what it brings is what shows.
      planMyDay.mockResolvedValue(planned([{ label: 'Bugs', entries: [DONE] }]));
      await userEvent.click(planAgain());
      await waitFor(() => expect(screen.queryByText('Book a demo slot')).toBeNull());

      await act(async () => stale.resolve(PLAN));
      await settle();
      expect(screen.queryByText('Book a demo slot')).toBeNull();
    });

    it('should keep what is shown when the re-read fails', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await renderSection();
      getDayPlan.mockRejectedValueOnce(unavailable());

      await act(async () => {
        announcePlanItemsChanged('plan-1');
      });
      await settle();

      expect(screen.getByText('Book a demo slot')).toBeTruthy();
    });
  });

  describe('the first ask, hours a day (R108–R112)', () => {
    const neverAsked = (extra: Record<string, unknown> = {}) =>
      notPlanned({ settings: { asked: false, resetEnabled: true, resetHour: 0, resetKeepTodos: false }, ...extra });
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
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 60, resetEnabled: true, resetHour: 0, resetKeepTodos: false });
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
      setDayPlanSettings.mockResolvedValue({ asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0, resetKeepTodos: false });
      planMyDay.mockResolvedValue(PLAN);
      await answer('2 hours');
      await screen.findByText('Write the release notes');

      // The next day's read: the server recorded the answer (R94).
      getDayPlan.mockResolvedValue(
        notPlanned({
          date: '2026-10-26',
          settings: { asked: true, dailyMinutes: 120, resetEnabled: true, resetHour: 0, resetKeepTodos: false },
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
        .mockResolvedValueOnce({ asked: true, dailyMinutes: 60, resetEnabled: true, resetHour: 0, resetKeepTodos: false });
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
          dailyMinutes === null
            ? { asked: true, resetEnabled: true, resetHour: 0, resetKeepTodos: false }
            : { asked: true, dailyMinutes, resetEnabled: true, resetHour: 0, resetKeepTodos: false }
      );
    /** Saves held open until the test settles each one, in order. */
    const heldSaves = () => {
      const pending: { ok: () => void; fail: (err: unknown) => void }[] = [];
      setDayPlanSettings.mockImplementation(
        (_: string, dailyMinutes: number) =>
          new Promise((resolve, reject) =>
            pending.push({
              ok: () => resolve({ asked: true, dailyMinutes, resetEnabled: true, resetHour: 0, resetKeepTodos: false }),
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
      getDayPlan.mockResolvedValue(notPlanned({ settings: { asked: false, resetEnabled: true, resetHour: 0, resetKeepTodos: false } }));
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

  describe('Day plan allowances (FS-Y3QMN R35)', () => {
    const PLAN_KEY = 'day_plan_generations_per_day';
    const ORDER_KEY = 'custom_day_plan_generations_per_day';
    const SPENT = /^Today.s free plans are used · sign up free for more$/;
    /** The line on screen, not the status region that also announces it. */
    const spentLine = () =>
      screen.queryByText((_, el) => el?.tagName === 'P' && SPENT.test(el.textContent ?? ''), {
        ignore: '[role="status"], script, style',
      });

    /** The UTC date `days` from the clock's now: the server's `day`. */
    const utcDay = (days = 0) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

    /**
     * The server's entitlements: a guest at 2 a day each, unless `limit` says
     * otherwise, counted on today's UTC date as the clock reads when built,
     * unless `day` says otherwise.
     */
    const entitlements = (
      used: { plan?: number; order?: number },
      limit: number | null = 2,
      day = utcDay()
    ) => ({
      role: limit === null ? 'member' : 'guest',
      features: { day_plan: true },
      limits: { [PLAN_KEY]: limit, [ORDER_KEY]: limit },
      usage: { [PLAN_KEY]: used.plan ?? 0, [ORDER_KEY]: used.order ?? 0 },
      day,
    });

    const mountWith = () =>
      render(
        <EntitlementsProvider>
          <DayPlanSection planId="plan-1" />
        </EntitlementsProvider>
      );

    beforeEach(() => {
      getEntitlements.mockReset().mockResolvedValue(entitlements({}));
    });

    it('should disable Cook up my day at zero with the sign-up line, Build it myself still working', async () => {
      getEntitlements.mockResolvedValue(entitlements({ plan: 2 }));
      getDayPlan.mockResolvedValue(notPlanned());
      mountWith();

      await waitFor(() => expect(screen.getByRole('button', { name: COOK })).toBeDisabled());
      expect(spentLine()).toBeTruthy();
      expect(screen.getByRole('link', { name: 'sign up free' })).toHaveAttribute('href', '/auth?tab=signup');

      // Build it myself opens My day's picker as ever.
      await userEvent.click(screen.getByRole('button', { name: 'Build it myself' }));
      await waitFor(() => expect(listDayPlanCandidates).toHaveBeenCalled());
      expect(planMyDay).not.toHaveBeenCalled();
    });

    it("should show what is left and, after a draw, the server's new count, retiring Plan again at zero with the plan kept", async () => {
      getEntitlements
        .mockResolvedValueOnce(entitlements({ plan: 1 }))
        .mockResolvedValue(entitlements({ plan: 2 }));
      getDayPlan.mockResolvedValue(notPlanned());
      planMyDay.mockResolvedValue(PLAN);
      mountWith();
      expect(await screen.findByText('1 free plan left today')).toBeTruthy();

      await userEvent.click(screen.getByRole('button', { name: COOK }));

      expect(await screen.findByText('Write the release notes')).toBeTruthy();
      await waitFor(() => expect(spentLine()).toBeTruthy());
      expect(getEntitlements).toHaveBeenCalledTimes(2);
      expect(planAgain()).toBeDisabled();
      expect(planAgain()).toHaveTextContent('0 left');
      // Ticks carry on.
      fireEvent.click(screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' }));
      await waitFor(() => expect(tickDayPlanEntry).toHaveBeenCalled());
    });

    it('should retire Plan again on ALLOWANCE_EXHAUSTED by code, keeping the plan, even if the re-read fails', async () => {
      getEntitlements
        .mockResolvedValueOnce(entitlements({ plan: 0 }))
        .mockRejectedValue(unavailable());
      planMyDay.mockRejectedValue(apiError('ALLOWANCE_EXHAUSTED', 429, 'prose that may change'));
      mountWith();
      await screen.findByText('2 free plans left today');

      await userEvent.click(planAgain());

      await waitFor(() => expect(planAgain()).toBeDisabled());
      expect(spentLine()).toBeTruthy();
      expect(screen.getByText('Write the release notes')).toBeTruthy();
      expect(screen.queryByText(/Couldn.t plan your day/)).toBeNull();
      expect(getEntitlements).toHaveBeenCalledTimes(2);
      await userEvent.click(planAgain());
      expect(planMyDay).toHaveBeenCalledTimes(1);
    });

    describe('Order my day', () => {
      const PICK = { id: 'c-pick', kind: 'existing_item', itemId: 'S1', parentItemId: 'M1', text: 'Write the release notes', reason: '', ticked: false };
      const SHIP = { id: 'c-ship', kind: 'existing_item', itemId: 'M1', text: 'Ship the beta', reason: '', ticked: false };
      const PICKED = myDay([PICK, SHIP], { ordersRemaining: 5 });
      const orderButton = () => screen.getByRole('button', { name: 'Order my day' });

      beforeEach(() => {
        getDayPlan.mockResolvedValue(notPlanned());
        getCustomDayPlan.mockResolvedValue(PICKED);
      });

      it('should disable the offer at zero with the sign-up line, and never order', async () => {
        getEntitlements.mockResolvedValue(entitlements({ order: 2 }));
        mountWith();
        await screen.findByRole('list', { name: 'My day' });

        await waitFor(() => expect(orderButton()).toBeDisabled());
        expect(spentLine()).toBeTruthy();
        // Said once: the status region says the line, so the visible copy is
        // hidden from assistive tech, all but its link.
        expect(within(spentLine()!).getByText(/^Today.s free plans are used/).closest('[aria-hidden="true"]')).toBeTruthy();
        expect(within(spentLine()!).getByRole('link', { name: 'sign up free' })).toBeTruthy();
        await userEvent.click(orderButton());
        expect(orderCustomDayPlan).not.toHaveBeenCalled();
      });

      it('should move the focus to the sign-up link when the re-read after an order spends the last one', async () => {
        const ORDERED = myDay([{ ...SHIP, reason: 'It unblocks the rest' }, { ...PICK, reason: 'Notes come after' }], { ordersRemaining: 4 });
        const reread = deferred<ReturnType<typeof entitlements>>();
        getEntitlements.mockResolvedValueOnce(entitlements({ order: 1 })).mockReturnValueOnce(reread.promise);
        orderCustomDayPlan.mockResolvedValueOnce({ outcome: 'ordered', plan: ORDERED });
        mountWith();
        await screen.findByText('1 free plan left today');

        await userEvent.click(orderButton());
        const again = await screen.findByRole('button', { name: 'order again' });
        await waitFor(() => expect(again).toHaveFocus());

        await act(async () => reread.resolve(entitlements({ order: 2 })));

        await waitFor(() => expect(again).toBeDisabled());
        expect(screen.getByRole('link', { name: 'sign up free' })).toHaveFocus();
      });

      it("should drop a refusal held from yesterday once the new UTC day's count is read, on coming back to the tab", async () => {
        freezeDate(new Date('2026-10-25T23:50:00Z'));
        getDayPlan.mockImplementation(async () => notPlanned());
        getCustomDayPlan.mockImplementation(async () => myDay([PICK, SHIP], { ordersRemaining: 5 }));
        // The count read says none used, but the server refuses: a hold at 0.
        getEntitlements.mockImplementation(async () => entitlements({ order: 0 }));
        orderCustomDayPlan.mockRejectedValueOnce(apiError('ALLOWANCE_EXHAUSTED', 429));
        mountWith();
        await screen.findByText('2 free plans left today');
        await userEvent.click(orderButton());
        await waitFor(() => expect(orderButton()).toBeDisabled());
        await settle();
        const reads = getEntitlements.mock.calls.length;

        vi.setSystemTime(new Date('2026-10-26T00:10:00Z'));
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
        });

        await waitFor(() => expect(orderButton()).toBeEnabled());
        expect(getEntitlements).toHaveBeenCalledTimes(reads + 1);
      });

      it('should read the count again after an order, and on ALLOWANCE_EXHAUSTED keep My day and disable the offer', async () => {
        getEntitlements
          .mockResolvedValueOnce(entitlements({ order: 0 }))
          .mockResolvedValueOnce(entitlements({ order: 1 }))
          .mockResolvedValue(entitlements({ order: 1 }));
        orderCustomDayPlan
          .mockResolvedValueOnce({ outcome: 'ordered', plan: PICKED })
          .mockRejectedValueOnce(apiError('ALLOWANCE_EXHAUSTED', 429, 'prose that may change'));
        mountWith();
        await screen.findByText('2 free plans left today');

        await userEvent.click(orderButton());
        // The server counted it or not; the card shows what it says.
        expect(await screen.findByText('1 free plan left today')).toBeTruthy();

        await userEvent.click(orderButton());

        await waitFor(() => expect(orderButton()).toBeDisabled());
        expect(spentLine()).toBeTruthy();
        expect(within(screen.getByRole('list', { name: 'My day' })).getAllByRole('listitem')[0]).toHaveTextContent('Write the release notes');
        expect(screen.queryByText(/Couldn.t order your day/)).toBeNull();
      });
    });

    it("should read the count again on coming back once the UTC day has turned, so yesterday's zero doesn't hold", async () => {
      freezeDate(new Date('2026-10-25T23:50:00Z'));
      getDayPlan.mockImplementation(async () => notPlanned());
      getEntitlements
        .mockResolvedValueOnce(entitlements({ plan: 2 }))
        .mockImplementation(async () => entitlements({}));
      mountWith();
      await waitFor(() => expect(screen.getByRole('button', { name: COOK })).toBeDisabled());
      // The same UTC day: what is held stands, with no read.
      await refocus();
      await settle();
      expect(getEntitlements).toHaveBeenCalledTimes(1);

      vi.setSystemTime(new Date('2026-10-26T00:10:00Z'));
      await refocus();

      await waitFor(() => expect(screen.getByRole('button', { name: COOK })).toBeEnabled());
      expect(screen.getByText('2 free plans left today')).toBeTruthy();
      expect(getEntitlements).toHaveBeenCalledTimes(2);
    });

    describe('a count from an earlier UTC day (R46)', () => {
      /** The card alone mounts or unmounts; the provider and what it read stay. */
      const Page = ({ card }: { card: boolean }) => (
        <EntitlementsProvider>{card && <DayPlanSection planId="plan-1" />}</EntitlementsProvider>
      );

      it("should read the count again when the card mounts after 00:00 UTC on a read from before, never showing yesterday's zero", async () => {
        freezeDate(new Date('2026-10-25T23:50:00Z'));
        getDayPlan.mockImplementation(async () => notPlanned());
        const reread = deferred<ReturnType<typeof entitlements>>();
        getEntitlements.mockResolvedValueOnce(entitlements({ plan: 2 })).mockReturnValueOnce(reread.promise);
        const { rerender } = render(<Page card={false} />);
        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(1));
        await settle();

        vi.setSystemTime(new Date('2026-10-26T00:10:00Z'));
        rerender(<Page card />);

        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2));
        // While it reads, yesterday's count isn't the answer: nothing is retired.
        expect(await screen.findByRole('button', { name: COOK })).toBeEnabled();
        expect(spentLine()).toBeNull();
        expect(screen.queryByText(/free plans? left today/)).toBeNull();

        await act(async () => reread.resolve(entitlements({})));

        expect(await screen.findByText('2 free plans left today')).toBeTruthy();
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should not read in a loop when the server still answers the old day (a clock ahead): one read in flight, then one a minute at most', async () => {
        freezeDate(new Date('2026-10-26T00:10:00Z'));
        getDayPlan.mockImplementation(async () => notPlanned());
        // The server's clock is behind: every read is for the 25th.
        const reread = deferred<ReturnType<typeof entitlements>>();
        getEntitlements
          .mockResolvedValueOnce(entitlements({ plan: 1 }, 2, '2026-10-25'))
          .mockReturnValueOnce(reread.promise)
          .mockImplementation(async () => entitlements({ plan: 1 }, 2, '2026-10-25'));
        mountWith();
        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2));

        // Coming back while the re-read is out shares it.
        await refocus();
        await refocus();
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await settle();
        expect(getEntitlements).toHaveBeenCalledTimes(2);

        await act(async () => reread.resolve(entitlements({ plan: 1 }, 2, '2026-10-25')));
        // The server's own count is the answer now.
        expect(await screen.findByText('1 free plan left today')).toBeTruthy();
        await refocus();
        await refocus();
        await settle();
        expect(getEntitlements).toHaveBeenCalledTimes(2);

        vi.setSystemTime(new Date('2026-10-26T00:11:01Z'));
        await refocus();
        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(3));
        await settle();
        expect(getEntitlements).toHaveBeenCalledTimes(3);
        expect(planMyDay).not.toHaveBeenCalled();
      });

      it('should read the count again on a press before drawing, when the read on mount failed', async () => {
        freezeDate(new Date('2026-10-26T00:10:00Z'));
        getEntitlements
          .mockResolvedValueOnce(entitlements({ plan: 2 }, 2, '2026-10-25'))
          .mockRejectedValueOnce(unavailable())
          .mockImplementation(async () => entitlements({}));
        planMyDay.mockResolvedValue(PLAN);
        mountWith();
        await screen.findByText('Write the release notes');
        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2));
        await settle();
        // Yesterday's zero doesn't retire Plan again.
        expect(planAgain()).toBeEnabled();

        await userEvent.click(planAgain());

        await waitFor(() => expect(planMyDay).toHaveBeenCalledTimes(1));
        expect(getEntitlements.mock.invocationCallOrder[2]).toBeLessThan(planMyDay.mock.invocationCallOrder[0]);
      });

      it('should wait on the read in flight when Order my day is pressed, and not order when it says today is spent', async () => {
        freezeDate(new Date('2026-10-26T00:10:00Z'));
        getDayPlan.mockImplementation(async () => notPlanned());
        const PICK = { id: 'c-pick', kind: 'existing_item', itemId: 'S1', parentItemId: 'M1', text: 'Write the release notes', reason: '', ticked: false };
        const SHIP = { id: 'c-ship', kind: 'existing_item', itemId: 'M1', text: 'Ship the beta', reason: '', ticked: false };
        getCustomDayPlan.mockResolvedValue(myDay([PICK, SHIP], { ordersRemaining: 5 }));
        const reread = deferred<ReturnType<typeof entitlements>>();
        getEntitlements
          .mockResolvedValueOnce(entitlements({ order: 0 }, 2, '2026-10-25'))
          .mockReturnValueOnce(reread.promise);
        mountWith();
        await screen.findByRole('list', { name: 'My day' });
        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2));

        await userEvent.click(screen.getByRole('button', { name: 'Order my day' }));
        await settle();
        expect(orderCustomDayPlan).not.toHaveBeenCalled();
        expect(getEntitlements).toHaveBeenCalledTimes(2);

        // Another tab spent today's two.
        await act(async () => reread.resolve(entitlements({ order: 2 })));

        await waitFor(() => expect(screen.getByRole('button', { name: 'Order my day' })).toBeDisabled());
        expect(spentLine()).toBeTruthy();
        expect(orderCustomDayPlan).not.toHaveBeenCalled();
      });

      it('should read the count again at 00:00 UTC on a tab left open, with no focus or press', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
        vi.setSystemTime(new Date('2026-10-25T23:59:00Z'));
        getDayPlan.mockImplementation(async () => notPlanned());
        getEntitlements.mockImplementation(async () => entitlements({ plan: Date.now() < Date.parse('2026-10-26T00:00:00Z') ? 2 : 0 }));
        mountWith();
        await waitFor(() => expect(screen.getByRole('button', { name: COOK })).toBeDisabled());
        expect(getEntitlements).toHaveBeenCalledTimes(1);

        await act(async () => {
          vi.advanceTimersByTime(60_000);
        });

        await waitFor(() => expect(getEntitlements).toHaveBeenCalledTimes(2));
        expect(await screen.findByText('2 free plans left today')).toBeTruthy();
        expect(planMyDay).not.toHaveBeenCalled();
      });
    });

    it('should show a member (no limits) nothing new, and read the entitlements only once', async () => {
      getEntitlements.mockResolvedValue(entitlements({}, null));
      planMyDay.mockResolvedValue(planned(PLAN.groups, { generatedAt: '2026-10-25T09:00:00Z', refreshesRemaining: 2 }));
      mountWith();
      await screen.findByText('Write the release notes');
      await waitFor(() => expect(getEntitlements).toHaveBeenCalled());

      await userEvent.click(planAgain());

      await waitFor(() => expect(planAgain()).toHaveTextContent('2 left'));
      expect(screen.queryByText(/free plans? left today/)).toBeNull();
      expect(spentLine()).toBeNull();
      expect(getEntitlements).toHaveBeenCalledTimes(1);
    });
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

  describe('the ticked set the Today tally reads (FS-7VZMC R35–R39)', () => {
    /** My day's entries: S1 (also FireIntelligence's STEP) and the milestone M1. */
    const MINE = { ...STEP, id: 'c-1', reason: '', minutes: undefined };
    const MILESTONE = { ...MINE, id: 'c-2', itemId: 'M1', parentItemId: undefined, text: 'Ship the beta' };
    const mountWithTally = () =>
      render(
        <>
          <DayPlanSection planId="plan-1" />
          <WidgetFrame id="today_tally" planId="plan-1" />
        </>
      );
    const ticked = () => within(screen.getByRole('region', { name: 'Today' })).getByText('ticked').parentElement;
    const dayTick = () =>
      screen.getByRole('checkbox', { name: 'Done for today: Write the release notes' });

    it('should count an item ticked on both plans once, "–" until the day plans are read', async () => {
      const read = deferred<unknown>();
      getDayPlan.mockReturnValue(read.promise);
      getCustomDayPlan.mockResolvedValue(
        myDay([{ ...MINE, ticked: true }, { ...MILESTONE, ticked: true }])
      );
      mountWithTally();
      expect(ticked()).toHaveTextContent('– ticked');

      await act(async () =>
        read.resolve(
          planned([
            { label: 'Release', entries: [{ ...STEP, ticked: true }, NEW] },
            { label: 'Bugs', entries: [{ ...DONE, ticked: true }] },
          ])
        )
      );

      expect(ticked()).toHaveTextContent('3 ticked');
    });

    it('should follow ticks, unticks and a failed tick in the section, with no read of its own', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      getCustomDayPlan.mockResolvedValue(myDay([MINE, { ...MILESTONE, ticked: true }]));
      mountWithTally();
      await screen.findByText('Write the release notes');
      expect(ticked()).toHaveTextContent('1 ticked');

      fireEvent.click(dayTick());
      expect(ticked()).toHaveTextContent('2 ticked'); // optimistic, both rows of S1 count once
      await waitFor(() => expect(dayTick()).not.toBeDisabled());

      fireEvent.click(dayTick());
      expect(ticked()).toHaveTextContent('1 ticked');
      await waitFor(() => expect(dayTick()).not.toBeDisabled());

      tickDayPlanEntry.mockRejectedValueOnce(new Error('down'));
      fireEvent.click(dayTick());
      expect(ticked()).toHaveTextContent('2 ticked');
      await waitFor(() => expect(ticked()).toHaveTextContent('1 ticked'));

      // The section's one read of each, and nothing from the tally.
      expect(getDayPlan).toHaveBeenCalledTimes(1);
      expect(getCustomDayPlan).toHaveBeenCalledTimes(1);
      expect(fetchChecklist).toHaveBeenCalledTimes(1);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('should show "–" when the day plans fail to load, and "0 ticked" on an empty day', async () => {
      getDayPlan.mockRejectedValueOnce(unavailable());
      vi.spyOn(console, 'error').mockImplementation(() => {});
      mountWithTally();
      expect(await screen.findByText(/Couldn.t load the day plan/)).toBeTruthy();
      expect(ticked()).toHaveTextContent('– ticked');

      cleanup();
      getDayPlan.mockResolvedValue(notPlanned());
      mountWithTally();
      await cookUp();
      expect(ticked()).toHaveTextContent('0 ticked');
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
  describe('the daily reset (FS-KK5FT R33–R43)', () => {
    /** The settings a read or a save brings back. */
    type Settings = {
      asked: boolean;
      dailyMinutes?: number;
      resetEnabled: boolean;
      resetHour: number;
      resetKeepTodos: boolean;
    };
    /** The settings a read or a save brings back, with the reset given. */
    const withReset = (
      resetEnabled: boolean,
      resetHour: number,
      resetKeepTodos = false
    ): Settings => ({
      asked: true,
      resetEnabled,
      resetHour,
      resetKeepTodos,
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

        fireEvent.click(screen.getByRole('button', { name: /^New day starts at/ }));
        fireEvent.click(screen.getByRole('option', { name: '4am' }));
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
      /** The block's three controls, in document order (R62). */
      const expectControlsInOrder = () => {
        const controls = [
          startFresh()!,
          screen.getByRole('button', { name: /^New day starts at/ }),
          screen.getByRole('switch', { name: 'Keep the same to-dos' }),
        ];
        for (let i = 1; i < controls.length; i++) {
          expect(
            controls[i - 1].compareDocumentPosition(controls[i]) &
              Node.DOCUMENT_POSITION_FOLLOWING
          ).toBeTruthy();
        }
      };

      it("should open only the Daily reset block, its three controls in order, from My day's view, and Hours a day then the block from FireIntelligence's", async () => {
        getCustomDayPlan.mockResolvedValue(myDay([MINE]));
        await renderSection();
        await userEvent.click(
          within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'My day' })
        );
        await screen.findByRole('list', { name: 'My day' });

        await openCog();
        expect(startFresh()).toBeTruthy();
        expect(screen.getByRole('button', { name: /^New day starts at/ })).toBeTruthy();
        expectControlsInOrder();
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
        expectControlsInOrder();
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
      const hourTrigger = () =>
        screen.getByRole('button', { name: /^New day starts at/ });
      /** Opens the hour dropdown and chooses the hour labelled. */
      const pickHour = async (label: string) => {
        await userEvent.click(hourTrigger());
        await userEvent.click(screen.getByRole('option', { name: label }));
      };
      const keepTodos = () =>
        screen.getByRole('switch', { name: 'Keep the same to-dos' });
      /** Mounts on a read carrying the reset given and opens the cog. */
      const openOn = async (enabled: boolean, hour: number, keep = false) => {
        serve(withReset(enabled, hour, keep));
        const view = mount();
        await userEvent.click(
          await screen.findByRole('button', { name: 'Day plan settings' })
        );
        return view;
      };
      /** The server stores a save and echoes its settings, hours and all. */
      const store = (enabled: boolean, hour: number, keep: boolean) =>
        (server = {
          ...server,
          resetEnabled: enabled,
          resetHour: hour,
          resetKeepTodos: keep,
        });
      /** Every save lands at once. */
      const echo = () =>
        setDayPlanReset.mockImplementation(
          async (_: string, enabled: boolean, hour: number, keep: boolean) =>
            store(enabled, hour, keep)
        );
      /** Saves held open until the test settles each one, in order. */
      const heldSaves = () => {
        const pending: { ok: () => void; fail: (err: unknown) => void }[] = [];
        setDayPlanReset.mockImplementation(
          (_: string, enabled: boolean, hour: number, keep: boolean) =>
            new Promise((resolve, reject) =>
              pending.push({
                ok: () => resolve(store(enabled, hour, keep)),
                fail: reject,
              })
            )
        );
        return pending;
      };

      it('should show the saved setting, disable the hour while off, and keep its value', async () => {
        await openOn(false, 4);

        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(hourTrigger()).toBeDisabled();
        expect(hourTrigger()).toHaveAccessibleName('New day starts at 4am');
        await userEvent.click(hourTrigger());
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(screen.getByText('Your day plans carry over to the next day.')).toBeTruthy();
      });

      it('should save every change, one after another, the last change stored, never planning or adding', async () => {
        freezeDate(new Date(2026, 9, 25, 13, 0));
        const pending = heldSaves();
        await openOn(true, 0);

        await pickHour('4am');
        expect(screen.getByText('Your day plans start fresh at 4am.')).toBeTruthy();
        await userEvent.click(startFresh());
        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(hourTrigger()).toBeDisabled();
        expect(hourTrigger()).toHaveAccessibleName('New day starts at 4am');
        // One request at a time: the next waits for the one before.
        expect(setDayPlanReset).toHaveBeenCalledTimes(1);

        await act(async () => pending[0].ok());
        await waitFor(() => expect(pending.length).toBe(2));
        await act(async () => pending[1].ok());

        expect(setDayPlanReset.mock.calls).toEqual([
          ['plan-1', true, 4, false],
          ['plan-1', false, 4, false],
        ]);
        expect(startFresh()).toHaveAttribute('aria-checked', 'false');
        expect(cached()).toEqual({ enabled: false, hour: 4 });
        expect(planMyDay).not.toHaveBeenCalled();
        expect(addCustomDayPlanEntry).not.toHaveBeenCalled();
      });

      it('should revert to the last saved setting and say so quietly when a save fails, by code', async () => {
        setDayPlanReset.mockRejectedValue(unavailable('not found, prose that may change'));
        await openOn(true, 0);

        await pickHour('6am');

        expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
        expect(hourTrigger()).toHaveAccessibleName('New day starts at 12am');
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

        await pickHour('4am');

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

        await pickHour('4am');
        await userEvent.click(startFresh());
        await waitFor(() => expect(setDayPlanReset).toHaveBeenCalledTimes(2));
        await settle();

        expect(readDates()).toEqual(['2026-10-25']);
      });

      describe('Keep the same to-dos (FS-KK5FT §Change: Keep the same to-dos, R62–R66)', () => {
        it('should save keep with the reset as it stands, say what it does, and read nothing again', async () => {
          echo();
          freezeDate(new Date(2026, 9, 25, 13, 0));
          // My day is empty (not planned): a keep save still reads nothing (R65).
          await openOn(true, 4);
          expect(keepTodos()).toHaveAttribute('aria-checked', 'false');

          await userEvent.click(keepTodos());

          expect(keepTodos()).toHaveAttribute('aria-checked', 'true');
          expect(
            screen.getByText('Your to-dos stay; their progress resets at 4am.')
          ).toBeTruthy();
          await waitFor(() => expect(setDayPlanReset).toHaveBeenCalledTimes(1));
          await settle();
          expect(setDayPlanReset).toHaveBeenCalledWith('plan-1', true, 4, true);
          expect(keepTodos()).toHaveAttribute('aria-checked', 'true');
          expect(readDates()).toEqual(['2026-10-25']);
          expect(getCustomDayPlan).toHaveBeenCalledTimes(1);
          expect(planMyDay).not.toHaveBeenCalled();
          expect(addCustomDayPlanEntry).not.toHaveBeenCalled();
          // The cache is for the date, which keep never moves (R66).
          expect(cached()).toEqual({ enabled: true, hour: 4 });
        });

        it('should show keep disabled with its value while the reset is off, and save nothing on a click', async () => {
          await openOn(false, 4, true);

          expect(keepTodos()).toBeDisabled();
          expect(keepTodos()).toHaveAttribute('aria-checked', 'true');
          expect(screen.getByText('Your day plans carry over to the next day.')).toBeTruthy();
          await userEvent.click(keepTodos());
          expect(setDayPlanReset).not.toHaveBeenCalled();
        });

        it('should send the current keep with every change, one save after another, the last change stored', async () => {
          freezeDate(new Date(2026, 9, 25, 13, 0));
          const pending = heldSaves();
          await openOn(true, 4, true);

          await pickHour('6am');
          await userEvent.click(keepTodos());
          await userEvent.click(startFresh());
          expect(keepTodos()).toHaveAttribute('aria-checked', 'false');
          expect(keepTodos()).toBeDisabled();
          expect(setDayPlanReset).toHaveBeenCalledTimes(1);

          for (let i = 0; i < 3; i++) {
            await waitFor(() => expect(pending.length).toBe(i + 1));
            await act(async () => pending[i].ok());
          }

          expect(setDayPlanReset.mock.calls).toEqual([
            ['plan-1', true, 6, true],
            ['plan-1', true, 6, false],
            ['plan-1', false, 6, false],
          ]);
          expect(server).toMatchObject({ resetEnabled: false, resetHour: 6, resetKeepTodos: false });
          expect(keepTodos()).toHaveAttribute('aria-checked', 'false');
        });

        it('should put keep back and say so quietly when its save fails', async () => {
          setDayPlanReset.mockRejectedValue(unavailable());
          await openOn(true, 4);

          await userEvent.click(keepTodos());

          expect(await screen.findByText("Couldn't save. Try again.")).toBeTruthy();
          expect(keepTodos()).toHaveAttribute('aria-checked', 'false');
          expect(screen.getByText('Your day plans start fresh at 4am.')).toBeTruthy();
        });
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

          // Two choices in a row: 3am moves the date, 4am keeps it.
          await pickHour('3am');
          await pickHour('4am');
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

          expect(hourTrigger()).toHaveAccessibleName('New day starts at 4am');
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
