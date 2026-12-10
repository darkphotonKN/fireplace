'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  MODE_MS,
  pips,
  pomodoro,
  remainingMs,
  ROUNDS_IN_SET,
  todayRounds,
  type PomodoroNote,
  type PomodoroState,
} from '@/lib/pomodoro';

/** How often a running timer redraws and checks whether its mode ran out. */
const TICK_MS = 500;

const NOTE_TEXT: Record<PomodoroNote, string> = {
  focus_done: 'Focus done',
  break_over: 'Break over',
};

function modeLabel(s: PomodoroState): string {
  if (s.mode === 'focus') return `Focus · round ${s.round} of ${ROUNDS_IN_SET}`;
  return s.mode === 'short_break' ? 'Short break' : 'Long break';
}

/** mm:ss, rounded up so a fresh round reads 25:00 and 00:00 means it ended. */
function clock(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/**
 * The clock this widget draws against. While the timer runs it ticks, and every
 * tick settles the stored timer, so a mode that runs out advances and counts
 * (R13, R14). It also settles on mount, for a round that ended with no tab
 * open, and when the tab is seen again after running in the background.
 *
 * An idle clock can be hours old, so it is read again in the render where the
 * timer changes (a Start here or in another tab), not a tick later: that
 * render is redone before it paints, so a stale time is never drawn.
 */
function useTimerClock(state: PomodoroState): number {
  const running = state.status === 'running';
  const [now, setNow] = useState(() => pomodoro.now());
  const [readFor, setReadFor] = useState(state);
  if (readFor !== state) {
    setReadFor(state);
    setNow(pomodoro.now());
  }

  useEffect(() => {
    const tick = () => {
      pomodoro.refresh();
      setNow(pomodoro.now());
    };
    tick();
    document.addEventListener('visibilitychange', tick);
    const interval = running ? window.setInterval(tick, TICK_MS) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', tick);
      window.clearInterval(interval);
    };
  }, [running]);

  // An idle or paused timer doesn't tick, so wake at the next local midnight
  // for "N today" to roll over to 0 (R15). Rescheduled from every new `now`,
  // so a timeout that fires early just sets another.
  useEffect(() => {
    const d = new Date(now);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const timeout = window.setTimeout(() => setNow(pomodoro.now()), midnight - now);
    return () => window.clearTimeout(timeout);
  }, [now]);

  return now;
}

const iconButton =
  'grid h-9 w-9 shrink-0 place-items-center rounded-control outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

/**
 * The Pomodoro, design P2 "Strip" (FS-7VZMC R17): the mode label, big steady
 * digits, one progress bar, and a row of round pips, the controls and today's
 * count. One timer per browser, so it takes no plan id (R11). No sound.
 */
export default function Pomodoro() {
  const state = useSyncExternalStore(
    pomodoro.subscribe,
    pomodoro.getSnapshot,
    pomodoro.getServerSnapshot
  );
  const running = state.status === 'running';
  const now = useTimerClock(state);
  const left = remainingMs(state, now);
  const elapsed = 1 - left / MODE_MS[state.mode];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Changes only with the mode or its note, so a polite announcement
          says what happened without reading the time every second (R18). */}
      <p aria-live="polite" className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{modeLabel(state)}</span>
        {state.note && <> · {NOTE_TEXT[state.note]}</>}
      </p>

      <p role="timer" className="whitespace-nowrap text-5xl font-bold tabular-nums">
        {clock(left)}
      </p>

      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-foreground/[0.08]">
        {/* Keyed per run segment: a mode change, reset or skip mounts a new bar
            at its new width rather than animating it backwards. */}
        <div
          key={state.endsAt ?? state.remainingMs}
          className="h-full rounded-full bg-foreground/60 transition-[width] duration-500 ease-linear motion-reduce:transition-none"
          style={{ width: `${Math.min(1, Math.max(0, elapsed)) * 100}%` }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span aria-hidden className="flex shrink-0 items-center gap-1.5">
          {pips(state).map((pip, i) => (
            <span
              key={i}
              className={cn(
                'h-2.5 w-2.5 rounded-full border-2',
                pip === 'done' && 'border-foreground/70 bg-foreground/70',
                pip === 'current' && 'border-foreground/70',
                pip === 'todo' && 'border-foreground/20'
              )}
            />
          ))}
        </span>

        <span className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            aria-label={running ? 'Pause' : 'Start'}
            onClick={pomodoro.toggle}
            className={cn(iconButton, 'bg-primary text-primary-foreground hover:bg-primary/90')}
          >
            {running ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <button
            type="button"
            aria-label="Reset"
            onClick={pomodoro.reset}
            className={cn(iconButton, 'text-foreground/70 hover:bg-muted hover:text-foreground')}
          >
            <RotateCcw className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label="Skip to next"
            onClick={pomodoro.skip}
            className={cn(iconButton, 'text-foreground/70 hover:bg-muted hover:text-foreground')}
          >
            <SkipForward className="h-5 w-5" />
          </button>
        </span>

        <span className="ml-auto whitespace-nowrap text-sm tabular-nums text-muted-foreground">
          {todayRounds(state, now)} today
        </span>
      </div>
    </div>
  );
}
