'use client';

import { useEffect, useId, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import {
  breakReminder,
  INTERVALS,
  reminderView,
  type BreakReminderState,
  type IntervalMin,
} from '@/lib/breakReminder';

/** The clock is checked at least this often while shown (R49). */
const TICK_MS = 1000;

const NUDGE = 'Time to stand up and stretch.';

const actionButton =
  'rounded-control px-2.5 py-1 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

/** Snooze 10 min and Dismiss, in the widget and in its toast (R44, R45). */
function NudgeActions() {
  return (
    <>
      <button
        type="button"
        onClick={breakReminder.snooze}
        className={cn(actionButton, 'bg-foreground/[0.08] hover:bg-foreground/[0.14]')}
      >
        Snooze 10 min
      </button>
      <button
        type="button"
        onClick={breakReminder.dismiss}
        className={cn(actionButton, 'text-foreground/70 hover:bg-muted hover:text-foreground')}
      >
        Dismiss
      </button>
    </>
  );
}

/**
 * The clock this widget draws against. Mounting is showing: the clock starts
 * unless a live one is stored (R41). Every tick holds or runs it on with the
 * Pomodoro's break (R42), and it ticks again when the tab is seen, so a
 * background tab turns due when it is next looked at (R49).
 */
function useReminderClock(state: BreakReminderState): number {
  const [now, setNow] = useState(() => breakReminder.now());
  // A Snooze, Dismiss or new interval (here or in another tab) reads the clock
  // again in that render, so a fresh clock never draws a minute over.
  const [readFor, setReadFor] = useState(state);
  if (readFor !== state) {
    setReadFor(state);
    setNow(breakReminder.now());
  }

  // Shown before the first paint, so a stale stored clock restarts without
  // ever being drawn due (R41).
  useLayoutEffect(() => {
    breakReminder.show();
  }, []);

  useEffect(() => {
    const tick = () => {
      breakReminder.refresh();
      setNow(breakReminder.now());
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    const interval = window.setInterval(tick, TICK_MS);
    return () => {
      document.removeEventListener('visibilitychange', tick);
      window.clearInterval(interval);
    };
  }, []);

  return now;
}

/**
 * The Break reminder (FS-7VZMC R40–R52): the time to the next nudge, the
 * interval picker and, when due, the nudge with Snooze and Dismiss. The due
 * state pulses in the primary ring, its one coral moment (R50); under reduced
 * motion the ring stays still. One clock per browser, so it takes no plan id.
 */
export default function BreakReminder() {
  const pickerId = useId();
  const state = useSyncExternalStore(
    breakReminder.subscribe,
    breakReminder.getSnapshot,
    breakReminder.getServerSnapshot
  );
  const now = useReminderClock(state);
  const view = reminderView(state, now);
  const dueAt = view.kind === 'due' ? view.dueAt : null;

  // One toast per due time per tab (R44, R48), and only for the time the
  // stored clock is due at now, never a stale one this render still holds. It
  // closes on the Toaster's own timing; the widget stays due until acted on.
  useEffect(() => {
    if (dueAt !== null && breakReminder.claimNudge(dueAt)) {
      toast({ title: NUDGE, action: <NudgeActions /> });
    }
  }, [dueAt]);

  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-tile',
        view.kind === 'due' && '-m-2 p-2 ring-2 ring-primary motion-safe:animate-pulse'
      )}
    >
      <p className="text-sm font-medium">
        {/* Only the nudge and the hold are announced, not every minute (R43). */}
        <span aria-live="polite">
          {view.kind === 'due' ? NUDGE : view.kind === 'held' ? 'Held during your break' : ''}
        </span>
        {view.kind === 'running' && `Next break in ${Math.ceil(view.leftMs / 60_000)} min`}
        {view.kind === 'off' && `Next break in ${state.intervalMin} min`}
      </p>

      {view.kind === 'due' && (
        <div className="flex flex-wrap gap-2">
          <NudgeActions />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <label htmlFor={pickerId}>Remind every</label>
        <select
          id={pickerId}
          value={state.intervalMin}
          onChange={(e) => breakReminder.setInterval(Number(e.target.value) as IntervalMin)}
          className="rounded-control border border-foreground/10 bg-transparent px-2 py-1 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {INTERVALS.map((min) => (
            <option key={min} value={min}>
              {min} min
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
