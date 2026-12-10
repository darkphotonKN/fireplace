import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import FocusView from './FocusView';
import type { ResolvedEntry } from '@/lib/dayPlan';
import { mockMatchMedia } from '@/test/motion';
import { deferred } from '@/test/async';

/**
 * Focus mode's view (FS-BQ6GA R61, R63, R65): what it does with focus and
 * announcements as the queue moves. The queue's rules are `lib/dayPlan`'s, and
 * the actions' requests `DayPlanSection`'s; here the actions tick at once.
 */

const entry = (id: string, text: string, reason = ''): ResolvedEntry => ({
  id,
  kind: 'existing_item',
  itemId: `item-${id}`,
  milestoneTitle: null,
  text,
  reason,
  done: false,
  ticked: false,
});

type Action = 'today' | 'good' | 'skip';

/**
 * The view over entries that a press ticks or skips at once, as the hook does
 * optimistically, telling `applied` each time one does. With `inFlight`, an
 * action instead holds its entry until that settles and then changes nothing,
 * as a failed one does once rolled back. `redraw` is a button outside the view
 * that swaps the entries, as Plan again landing does. Plan again, outside too,
 * starts a redraw that never lands: like the hook's guards, an action judged
 * by a render from during it does nothing.
 */
function Harness({
  start,
  style = 'path',
  inFlight,
  redraw,
  applied,
}: {
  start: ResolvedEntry[];
  style?: string;
  inFlight?: Promise<unknown>;
  redraw?: ResolvedEntry[];
  applied?: (action: Action, entryId: string) => void;
}) {
  const [entries, setEntries] = useState(start);
  const [busy, setBusy] = useState(false);
  const [planning, setPlanning] = useState(false);
  const patch = (id: string, change: Partial<ResolvedEntry>) =>
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...change } : e)));
  const held = async () => {
    setBusy(true);
    // A browser drops the focus from a button as it disables; jsdom keeps it.
    (document.activeElement as HTMLElement | null)?.blur();
    await inFlight?.catch(() => {});
    setBusy(false);
  };
  const handler =
    (action: Action, change: () => Partial<ResolvedEntry>) => (e: ResolvedEntry) => {
      if (planning) return;
      applied?.(action, e.id);
      return inFlight ? held() : patch(e.id, change());
    };
  return (
    <>
      <FocusView
        entries={entries}
        style={style}
        disabled={() => busy || planning}
        itemDone={() => false}
        onDoneForToday={handler('today', () => ({ ticked: true }))}
        onDoneForGood={handler('good', () => ({ ticked: true }))}
        onSkip={handler('skip', () => ({ skippedAt: new Date().toISOString() }))}
      />
      {redraw && (
        <button type="button" onClick={() => setEntries(redraw)}>
          Redraw
        </button>
      )}
      <button type="button" onClick={() => setPlanning(true)}>
        Plan again
      </button>
    </>
  );
}

const focus = () => screen.getByRole('region', { name: 'Focus' });
const current = () => within(focus()).getByRole('listitem', { current: 'step' });

describe('FocusView', () => {
  it('should move the focus to the next primary action, and announce the next to-do', async () => {
    render(<Harness start={[entry('a', 'Buy groceries'), entry('b', 'Cook the stir-fry')]} />);

    await userEvent.click(within(current()).getByRole('button', { name: 'Done for today' }));

    expect(within(current()).getByText('Cook the stir-fry')).toBeTruthy();
    expect(within(current()).getByRole('button', { name: 'Done for today' })).toHaveFocus();
    expect(screen.getByText('2 of 2: Cook the stir-fry')).toBeTruthy();
  });

  it('should put the focus back on the primary action when an action that changed nothing settles (R65)', async () => {
    const call = deferred<void>();
    render(<Harness start={[entry('a', 'Buy groceries')]} inFlight={call.promise} />);

    await userEvent.click(within(current()).getByRole('button', { name: 'Skip for now' }));
    expect(document.body).toHaveFocus();
    await act(async () => call.reject(new Error('down')));

    expect(within(current()).getByText('Buy groceries')).toBeTruthy();
    expect(within(current()).getByRole('button', { name: 'Done for today' })).toHaveFocus();
  });

  it('should leave the focus alone when the to-do changes later, after an action that changed nothing (R65)', async () => {
    const call = deferred<void>();
    render(
      <Harness
        start={[entry('a', 'Buy groceries')]}
        inFlight={call.promise}
        redraw={[entry('z', 'Cook the stir-fry')]}
      />
    );
    await userEvent.click(within(current()).getByRole('button', { name: 'Done for today' }));
    await act(async () => call.resolve());

    await userEvent.click(screen.getByRole('button', { name: 'Redraw' }));

    expect(within(current()).getByText('Cook the stir-fry')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Redraw' })).toHaveFocus();
  });

  it("should land on That's the day once the last to-do is done", async () => {
    render(<Harness start={[entry('a', 'Buy groceries')]} />);

    await userEvent.click(within(current()).getByRole('button', { name: 'Done for good' }));

    expect(screen.getByRole('heading', { name: "That's the day" })).toHaveFocus();
    expect(screen.getByText('All 1 done.')).toBeTruthy();
    expect(screen.getByText('Untick anything in the list to bring it back.')).toBeTruthy();
  });

  it('should link each later step by its why, the links following the queue after a skip', async () => {
    render(
      <Harness
        start={[
          entry('a', 'Buy groceries', 'The stir-fry needs them first.'),
          entry('b', 'Cook the stir-fry', 'Straight after the shop.'),
        ]}
      />
    );
    expect(within(focus()).getByText('↳ Straight after the shop.')).toBeTruthy();
    // The current step's why is in its card, not a link.
    expect(within(focus()).queryByText('↳ The stir-fry needs them first.')).toBeNull();

    await userEvent.click(within(current()).getByRole('button', { name: 'Skip for now' }));

    expect(within(current()).getByText('Cook the stir-fry')).toBeTruthy();
    expect(within(focus()).getByText('↳ The stir-fry needs them first.')).toBeTruthy();
  });

  it('should tag a revision on the done and later steps of the rail too, as List does (R44)', () => {
    render(
      <Harness
        start={[
          { ...entry('a', 'Joins, again'), ticked: true, revision: 1 },
          entry('b', 'Buy groceries'),
          { ...entry('c', 'Indexes, again'), revision: 2 },
        ]}
      />
    );

    const [done, , later] = within(focus()).getAllByRole('listitem');
    expect(within(done).getByText('Revision 1')).toBeTruthy();
    expect(within(later).getByText('Revision 2')).toBeTruthy();
  });

  describe('Up next', () => {
    it('should show the next two, then how many more wait and that a skipped one is among them', () => {
      const skipped = { ...entry('e', 'Reply to the landlord'), skippedAt: '2026-12-10T08:00:00Z' };
      render(
        <Harness
          style="up_next"
          start={[
            entry('a', 'Buy groceries'),
            entry('b', 'Cook the stir-fry'),
            entry('c', 'Read the chapter on joins'),
            entry('d', 'Do 5 practice questions'),
            skipped,
          ]}
        />
      );

      const next = within(focus()).getByRole('list', { name: 'Up next' });
      const [first, second, ...rest] = within(next).getAllByRole('listitem');
      expect(within(first).getByText('Cook the stir-fry')).toBeTruthy();
      expect(within(second).getByText('Read the chapter on joins')).toBeTruthy();
      expect(rest).toEqual([]);
      expect(within(focus()).getByText('+ 2 more · incl. skipped')).toBeTruthy();
    });

    it('should tag a revision on a to-do up next, as List does (R44)', () => {
      render(
        <Harness
          style="up_next"
          start={[entry('a', 'Buy groceries'), { ...entry('b', 'Joins, again'), revision: 2 }]}
        />
      );

      const [next] = within(within(focus()).getByRole('list', { name: 'Up next' })).getAllByRole(
        'listitem'
      );
      expect(within(next).getByText('Revision 2')).toBeTruthy();
    });
  });

  describe('Spotlight', () => {
    it('should say a to-do was skipped when it comes round again', async () => {
      render(<Harness style="spotlight" start={[entry('a', 'Buy groceries')]} />);
      expect(within(focus()).queryByText('You skipped this earlier.')).toBeNull();

      await userEvent.click(within(focus()).getByRole('button', { name: 'Skip for now' }));

      expect(within(focus()).getByText('Buy groceries')).toBeTruthy();
      expect(within(focus()).getByText('You skipped this earlier.')).toBeTruthy();
    });
  });

  describe('Deck', () => {
    const matchMedia = window.matchMedia;
    beforeEach(() => {
      mockMatchMedia({ reducedMotion: false });
    });
    afterEach(() => {
      vi.useRealTimers();
      window.matchMedia = matchMedia;
    });

    const three = () => [
      entry('a', 'Buy groceries'),
      entry('b', 'Cook the stir-fry'),
      entry('c', 'Read the chapter on joins'),
    ];
    const press = (name: string) =>
      fireEvent.click(within(focus()).getByRole('button', { name }));

    it('should apply Done once, after the top card has flown off, however often it is pressed', () => {
      vi.useFakeTimers();
      const applied = vi.fn();
      render(<Harness style="deck" start={three()} applied={applied} />);

      press('Done for today');
      press('Done for today');
      press('Done for good');
      expect(screen.getByText('1 of 3')).toBeTruthy();

      act(() => vi.advanceTimersByTime(299));
      expect(applied).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(1));
      expect(applied.mock.calls).toEqual([['today', 'a']]);
      act(() => vi.advanceTimersByTime(1000));
      expect(applied.mock.calls).toEqual([['today', 'a']]);

      expect(screen.getByText('2 of 3')).toBeTruthy();
      expect(within(focus()).getByRole('button', { name: 'Done for today' })).toHaveFocus();
      expect(within(focus()).getByText('1 more in the stack')).toBeTruthy();
    });

    it('should apply Done through the handlers as they are when the card has gone, not as they were at the press', () => {
      vi.useFakeTimers();
      const applied = vi.fn();
      render(<Harness style="deck" start={three()} applied={applied} />);

      press('Done for today');
      // A redraw starts while the card is flying off: the tick must wait it out.
      fireEvent.click(screen.getByRole('button', { name: 'Plan again' }));
      act(() => vi.advanceTimersByTime(300));

      expect(applied).not.toHaveBeenCalled();
      expect(screen.getByText('1 of 3')).toBeTruthy();
    });

    it('should wait for the card to tuck under before applying Skip', () => {
      vi.useFakeTimers();
      const applied = vi.fn();
      render(<Harness style="deck" start={three()} applied={applied} />);

      press('Skip for now');
      act(() => vi.advanceTimersByTime(299));

      expect(applied).not.toHaveBeenCalled();
      expect(screen.getByText('1 of 3: Buy groceries')).toBeTruthy();
      act(() => vi.advanceTimersByTime(1));
      expect(applied.mock.calls).toEqual([['skip', 'a']]);
      expect(screen.getByText('1 of 3: Cook the stir-fry')).toBeTruthy();
    });

    it('should apply a press still in flight once when Focus goes, with the handlers it last had', () => {
      vi.useFakeTimers();
      const first = vi.fn();
      const latest = vi.fn();
      const view = (onDoneForToday: (entry: ResolvedEntry) => void) => (
        <FocusView
          entries={three()}
          style="deck"
          disabled={() => false}
          itemDone={() => false}
          onDoneForToday={onDoneForToday}
          onDoneForGood={vi.fn()}
          onSkip={vi.fn()}
        />
      );
      const { rerender, unmount } = render(view(first));

      press('Done for today');
      rerender(view(latest));
      unmount();
      act(() => vi.advanceTimersByTime(1000));

      expect(first).not.toHaveBeenCalled();
      expect(latest).toHaveBeenCalledTimes(1);
      expect(latest).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    });

    it('should tuck a skipped card under at once with reduced motion, and say so when it is back on top', () => {
      mockMatchMedia({ reducedMotion: true });
      render(<Harness style="deck" start={three().slice(0, 2)} />);

      press('Skip for now');
      expect(screen.getByText('1 of 2: Cook the stir-fry')).toBeTruthy();
      expect(within(focus()).queryByText('Back from the bottom of the stack.')).toBeNull();

      press('Skip for now');
      expect(screen.getByText('1 of 2: Buy groceries')).toBeTruthy();
      expect(within(focus()).getByText('Back from the bottom of the stack.')).toBeTruthy();
    });
  });
});
