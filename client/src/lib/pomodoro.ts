/**
 * The Pomodoro's state (FS-7VZMC R8–R16), one timer per browser.
 *
 * The state lives in localStorage under one versioned key, and storage is the
 * source of truth: every read goes back to it, so every tab and every widget
 * in this tab see the same timer (R11). The time is never counted down in
 * memory; it is always the stored end time against the clock, so a background
 * tab, a sleeping laptop or a reload shows the right time (R10).
 *
 * Every change is one read-modify-write whose result depends only on what was
 * read and the clock: two tabs settling the same finished round write the
 * same value, and a round's end time is stored once counted, so it is never
 * counted again (R14).
 *
 * "Focus" here is the Pomodoro's focus round, the 25-minute work mode. It is
 * not the Day plan's Focus mode (FS-BQ6GA).
 */

export const POMODORO_KEY = 'fireplace:pomodoro';
const VERSION = 1;

export type PomodoroMode = 'focus' | 'short_break' | 'long_break';
export type PomodoroStatus = 'idle' | 'running' | 'paused';
/** What just ran out, shown until the next Play, Skip or Reset (R13). */
export type PomodoroNote = 'focus_done' | 'break_over';
/** One focus round in the set of four (R9). */
export type FocusRound = 1 | 2 | 3 | 4;

export interface PomodoroState {
  version: typeof VERSION;
  mode: PomodoroMode;
  /** The focus round running, or in a break the one just finished. */
  round: FocusRound;
  status: PomodoroStatus;
  /** Epoch ms the mode runs out at; set only while running. */
  endsAt: number | null;
  /** Time left while idle or paused; the full time when idle. */
  remainingMs: number;
  /** The local date (YYYY-MM-DD) `todayCount` belongs to (R15). */
  day: string;
  todayCount: number;
  /** End time of the last focus round counted (R14). */
  lastCountedEnd: number | null;
  note: PomodoroNote | null;
}

/** Fixed durations (R8, charter default D1). */
export const MODE_MS: Record<PomodoroMode, number> = {
  focus: 25 * 60_000,
  short_break: 5 * 60_000,
  long_break: 15 * 60_000,
};

export const ROUNDS_IN_SET = 4;

/** The local calendar date of an instant, as YYYY-MM-DD. */
function localDate(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function freshState(now: number): PomodoroState {
  return {
    version: VERSION,
    mode: 'focus',
    round: 1,
    status: 'idle',
    endsAt: null,
    remainingMs: MODE_MS.focus,
    day: localDate(now),
    todayCount: 0,
    lastCountedEnd: null,
    note: null,
  };
}

/** What a server render shows: a fresh timer, with no clock to read. */
const SERVER_STATE: PomodoroState = { ...freshState(0), day: '' };

const MODES: readonly PomodoroMode[] = ['focus', 'short_break', 'long_break'];
const STATUSES: readonly PomodoroStatus[] = ['idle', 'running', 'paused'];
const NOTES: readonly (PomodoroNote | null)[] = ['focus_done', 'break_over', null];

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/**
 * A stored value, or null when it doesn't parse or carries another version:
 * either reads as no state (R6).
 */
export function parsePomodoro(raw: string | null): PomodoroState | null {
  if (raw === null) return null;
  let v: Partial<PomodoroState>;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null || v.version !== VERSION) return null;
  const valid =
    MODES.includes(v.mode as PomodoroMode) &&
    [1, 2, 3, 4].includes(v.round as number) &&
    STATUSES.includes(v.status as PomodoroStatus) &&
    (v.status === 'running' ? isTime(v.endsAt) : v.endsAt === null) &&
    isTime(v.remainingMs) &&
    typeof v.day === 'string' &&
    Number.isInteger(v.todayCount) &&
    (v.todayCount as number) >= 0 &&
    (v.lastCountedEnd === null || isTime(v.lastCountedEnd)) &&
    NOTES.includes(v.note as PomodoroNote | null);
  return valid ? (v as PomodoroState) : null;
}

/** The mode after this one, by R9, idle at its full time. */
function advance(s: PomodoroState, note: PomodoroNote | null): PomodoroState {
  let mode: PomodoroMode;
  let round = s.round;
  if (s.mode === 'focus') {
    mode = s.round === ROUNDS_IN_SET ? 'long_break' : 'short_break';
  } else {
    mode = 'focus';
    round = s.mode === 'long_break' ? 1 : ((s.round + 1) as FocusRound);
  }
  return { ...s, mode, round, status: 'idle', endsAt: null, remainingMs: MODE_MS[mode], note };
}

/**
 * Brings a running timer whose end time has passed up to date: the mode
 * advances, and a focus round counts on the local date it ended (R13–R15).
 * Idempotent, so a late or repeated call changes nothing.
 */
function settle(s: PomodoroState, now: number): PomodoroState {
  if (s.status !== 'running' || s.endsAt === null || now < s.endsAt) return s;
  const ended = s.endsAt;
  const next = advance(s, s.mode === 'focus' ? 'focus_done' : 'break_over');
  if (s.mode !== 'focus' || ended === s.lastCountedEnd) return next;
  const day = localDate(ended);
  return {
    ...next,
    day,
    todayCount: (s.day === day ? s.todayCount : 0) + 1,
    lastCountedEnd: ended,
  };
}

/** A running timer held at its remaining time. */
function pauseAt(s: PomodoroState, now: number): PomodoroState {
  return { ...s, status: 'paused', remainingMs: remainingMs(s, now), endsAt: null };
}

/**
 * Time left in the current mode, never more than the mode's full time: a clock
 * read before the timer started (or set back since) can't stretch the round.
 */
export function remainingMs(s: PomodoroState, now: number): number {
  const left = s.status === 'running' && s.endsAt !== null ? s.endsAt - now : s.remainingMs;
  return Math.min(MODE_MS[s.mode], Math.max(0, left));
}

/** Today's finished focus rounds: 0 once the stored count is from another day (R15). */
export function todayRounds(s: PomodoroState, now: number): number {
  return s.day === localDate(now) ? s.todayCount : 0;
}

/** Whether a short or long break is running right now (read by the Break reminder, R42, R51). */
export function isBreakRunning(s: PomodoroState, now: number): boolean {
  return s.status === 'running' && s.mode !== 'focus' && s.endsAt !== null && now < s.endsAt;
}

export type PipState = 'done' | 'current' | 'todo';

/**
 * The four round pips (R17): rounds before the current focus round are done
 * and the current one is marked; in a break, every round up to and including
 * the one just finished is done.
 */
export function pips(s: PomodoroState): PipState[] {
  return Array.from({ length: ROUNDS_IN_SET }, (_, i) => {
    const r = i + 1;
    if (r < s.round || (r === s.round && s.mode !== 'focus')) return 'done';
    return r === s.round ? 'current' : 'todo';
  });
}

export interface PomodoroStore {
  /** The timer as stored; a stable object until it changes (useSyncExternalStore). */
  getSnapshot(): PomodoroState;
  getServerSnapshot(): PomodoroState;
  /** Changes in this tab and, through the `storage` event, in other tabs (R11). */
  subscribe(onChange: () => void): () => void;
  /** The store's clock. */
  now(): number;
  /** Settle against the clock: a mode that ran out advances and counts once (R13, R14). */
  refresh(): void;
  /** Play/Pause (R12). */
  toggle(): void;
  /** The current mode back to full time, idle; round and count unchanged (R12). */
  reset(): void;
  /** Advance by R9 as if the mode ended, idle, without counting (R12). */
  skip(): void;
  /** The on-hidden action: a running timer pauses at its remaining time (R16). */
  pause(): void;
}

const BLOCKED = Symbol('blocked');

/**
 * A Pomodoro over one storage and one clock. Two stores over the same storage
 * behave as two tabs. With storage blocked the timer works for the life of
 * the store and remembers nothing (R6).
 */
export function createPomodoroStore(deps: {
  storage: () => Storage;
  now: () => number;
}): PomodoroStore {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null = null;
  let cached: PomodoroState | null = null;
  /** Set once storage fails; from then on the page's memory is the timer. */
  let memoryOnly = false;

  function readRaw(): string | null | typeof BLOCKED {
    if (memoryOnly) return BLOCKED;
    try {
      return deps.storage().getItem(POMODORO_KEY);
    } catch {
      memoryOnly = true;
      return BLOCKED;
    }
  }

  function load(): PomodoroState {
    const raw = readRaw();
    if (raw === BLOCKED) return (cached ??= freshState(deps.now()));
    if (cached && raw === cachedRaw) return cached;
    cachedRaw = raw;
    cached = settle(parsePomodoro(raw) ?? freshState(deps.now()), deps.now());
    return cached;
  }

  function notify() {
    listeners.forEach((fn) => fn());
  }

  /** One read-modify-write: read fresh, settle, apply, write if it changed. */
  function update(change: (s: PomodoroState, now: number) => PomodoroState) {
    const now = deps.now();
    const next = change(settle(load(), now), now);
    const raw = JSON.stringify(next);
    if (raw === cachedRaw) return;
    if (!memoryOnly) {
      try {
        deps.storage().setItem(POMODORO_KEY, raw);
      } catch {
        memoryOnly = true;
      }
    }
    cachedRaw = raw;
    cached = next;
    notify();
  }

  function followOtherTabs(event: StorageEvent) {
    if (event.key === POMODORO_KEY || event.key === null) notify();
  }

  return {
    getSnapshot: load,
    getServerSnapshot: () => SERVER_STATE,
    subscribe(onChange) {
      listeners.add(onChange);
      if (listeners.size === 1) window.addEventListener('storage', followOtherTabs);
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) window.removeEventListener('storage', followOtherTabs);
      };
    },
    now: deps.now,
    refresh: () => update((s) => s),
    toggle: () =>
      update((s, now) =>
        s.status === 'running'
          ? pauseAt(s, now)
          : { ...s, status: 'running', endsAt: now + s.remainingMs, note: null }
      ),
    reset: () =>
      update((s) => ({ ...s, status: 'idle', endsAt: null, remainingMs: MODE_MS[s.mode], note: null })),
    skip: () => update((s) => advance(s, null)),
    pause: () => update((s, now) => (s.status === 'running' ? pauseAt(s, now) : s)),
  };
}

/** This browser's one timer. */
export const pomodoro = createPomodoroStore({
  storage: () => window.localStorage,
  now: () => Date.now(),
});
