'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { dayTally } from '@/lib/dayTally';
import { pomodoro, todayRounds, type PomodoroState } from '@/lib/pomodoro';
import type { WidgetProps } from './registry';

/**
 * The clock today's rounds are read against (R37: the local date). It settles
 * the stored Pomodoro on mount and when the tab is seen again, so a round that
 * ended with no Pomodoro shown still counts, and wakes at local midnight so
 * yesterday's rounds drop to 0. A change to the timer reads the clock again in
 * that render, so a round counted after midnight is never read as yesterday's.
 */
function useRoundsClock(state: PomodoroState): number {
  const [now, setNow] = useState(() => pomodoro.now());
  const [readFor, setReadFor] = useState(state);
  if (readFor !== state) {
    setReadFor(state);
    setNow(pomodoro.now());
  }

  useEffect(() => {
    const seen = () => {
      pomodoro.refresh();
      setNow(pomodoro.now());
    };
    seen();
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);

  useEffect(() => {
    const d = new Date(now);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const timeout = window.setTimeout(() => setNow(pomodoro.now()), midnight - now);
    return () => window.clearTimeout(timeout);
  }, [now]);

  return now;
}

function Figure({ value, label }: { value: string | number; label: string }) {
  return (
    <p className="flex items-baseline gap-1.5 whitespace-nowrap">
      <span className="text-3xl font-bold tabular-nums">{value}</span>{' '}
      <span className="text-sm text-muted-foreground">{label}</span>
    </p>
  );
}

/**
 * The Today tally (FS-7VZMC R35–R39): today's ticks on this plan's day plans
 * and today's focus rounds, shown apart, never summed. The ticks are the ones
 * the Day plan section publishes; the tally reads no endpoint itself (R36).
 * "–" while the day plans are loading, failed, or not on the page (R39).
 */
export default function TodayTally({ planId }: WidgetProps) {
  const getTally = useCallback(() => dayTally.get(planId), [planId]);
  const tally = useSyncExternalStore(dayTally.subscribe, getTally, () => undefined);
  const pomodoroState = useSyncExternalStore(
    pomodoro.subscribe,
    pomodoro.getSnapshot,
    pomodoro.getServerSnapshot
  );
  const now = useRoundsClock(pomodoroState);
  const rounds = todayRounds(pomodoroState, now);

  return (
    <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-2">
      <Figure value={tally?.status === 'ready' ? tally.ticked.size : '–'} label="ticked" />
      <Figure value={rounds} label={rounds === 1 ? 'focus round' : 'focus rounds'} />
    </div>
  );
}
