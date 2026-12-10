/**
 * The Break reminder's clock (FS-7VZMC R40–R52), one per browser.
 *
 * Like the Pomodoro, the state lives in localStorage under one versioned key
 * and storage is the source of truth, so every tab shares one clock (R41,
 * R48). The clock is a due time while it runs, or the time left while held
 * during a Pomodoro break (R42); it is never counted down in memory.
 *
 * Due is not stored: the clock is due once its due time has passed, and stays
 * due until Snooze or Dismiss moves the due time on (R44, R47). A stale due
 * time restarts only when the widget is shown (R41), never on a tick, so a
 * widget left due on screen stays due.
 */
import { isBreakRunning, pomodoro } from './pomodoro';

export const BREAK_REMINDER_KEY = 'fireplace:break-reminder';
const VERSION = 1;

/** The intervals the picker offers, in minutes (R40, charter default D9). */
export const INTERVALS = [30, 45, 60, 90] as const;
export type IntervalMin = (typeof INTERVALS)[number];
export const DEFAULT_INTERVAL: IntervalMin = 60;
/** Snooze makes it due again this much later (R45). */
export const SNOOZE_MS = 10 * 60_000;

export interface BreakReminderState {
  version: typeof VERSION;
  intervalMin: IntervalMin;
  /** Epoch ms the clock turns due at; set only while it runs. */
  dueAt: number | null;
  /** Time left while held during a Pomodoro break; set only while held. */
  heldMs: number | null;
}

/** What the widget draws. `off` is a clock not started yet (or turned off). */
export type ReminderView =
  | { kind: 'off' }
  | { kind: 'running'; leftMs: number }
  | { kind: 'held'; leftMs: number }
  | { kind: 'due'; dueAt: number };

const intervalMs = (s: BreakReminderState) => s.intervalMin * 60_000;

const FRESH: BreakReminderState = {
  version: VERSION,
  intervalMin: DEFAULT_INTERVAL,
  dueAt: null,
  heldMs: null,
};

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

/** A stored value, or null when it doesn't parse or carries another version (R6). */
export function parseBreakReminder(raw: string | null): BreakReminderState | null {
  if (raw === null) return null;
  let v: Partial<BreakReminderState>;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof v !== 'object' || v === null || v.version !== VERSION) return null;
  const valid =
    INTERVALS.includes(v.intervalMin as IntervalMin) &&
    (v.dueAt === null || isTime(v.dueAt)) &&
    (v.heldMs === null || isTime(v.heldMs)) &&
    (v.dueAt === null || v.heldMs === null);
  return valid ? (v as BreakReminderState) : null;
}

export function reminderView(s: BreakReminderState, now: number): ReminderView {
  if (s.heldMs !== null) return { kind: 'held', leftMs: s.heldMs };
  if (s.dueAt === null) return { kind: 'off' };
  if (now >= s.dueAt) return { kind: 'due', dueAt: s.dueAt };
  return { kind: 'running', leftMs: s.dueAt - now };
}

/** The clock from a full interval (R41, R45, R46). */
const restart = (s: BreakReminderState, now: number): BreakReminderState => ({
  ...s,
  dueAt: now + intervalMs(s),
  heldMs: null,
});

/**
 * Holds a running clock while a Pomodoro break runs, and runs a held one on
 * once it stops (R42). A due clock doesn't hold: it stays due (R47).
 */
function settle(s: BreakReminderState, now: number, breakRunning: boolean): BreakReminderState {
  if (breakRunning && s.dueAt !== null && now < s.dueAt) {
    return { ...s, dueAt: null, heldMs: s.dueAt - now };
  }
  if (!breakRunning && s.heldMs !== null) return { ...s, dueAt: now + s.heldMs, heldMs: null };
  return s;
}

export interface BreakReminderStore {
  /** The clock as stored; a stable object until it changes (useSyncExternalStore). */
  getSnapshot(): BreakReminderState;
  getServerSnapshot(): BreakReminderState;
  /** Changes in this tab and, through the `storage` event, in other tabs (R48). */
  subscribe(onChange: () => void): () => void;
  now(): number;
  /**
   * The widget is shown: start a full interval unless a live clock is stored.
   * A due time more than one interval past is stale and restarts (R41).
   */
  show(): void;
  /** The tick: hold or run on with the Pomodoro's break (R42, R49). */
  refresh(): void;
  /** While due: due again in 10 minutes (R45). */
  snooze(): void;
  /** While due: a full interval from now (R45). */
  dismiss(): void;
  /** A new interval restarts the clock and clears a due state (R40, R46). */
  setInterval(min: IntervalMin): void;
  /** The on-hidden action: the clock and any due state go, the interval stays (R52). */
  off(): void;
  /**
   * True the first time it is asked about a due time, in this tab: one toast
   * per due time per tab (R44, R48). Only the time the stored clock is due at
   * now can be claimed, so a render still holding a stale or moved-on due time
   * never toasts (R41).
   */
  claimNudge(dueAt: number): boolean;
}

const BLOCKED = Symbol('blocked');

/**
 * A Break reminder over one storage, one clock and one Pomodoro. Two stores
 * over the same storage behave as two tabs. With storage blocked it works for
 * the life of the store and remembers nothing (R6).
 */
export function createBreakReminderStore(deps: {
  storage: () => Storage;
  now: () => number;
  /** Whether a Pomodoro break is running, read through the Pomodoro's module (R51). */
  breakRunning: () => boolean;
}): BreakReminderStore {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null = null;
  let cached: BreakReminderState | null = null;
  let memoryOnly = false;
  let nudged: number | null = null;

  function readRaw(): string | null | typeof BLOCKED {
    if (memoryOnly) return BLOCKED;
    try {
      return deps.storage().getItem(BREAK_REMINDER_KEY);
    } catch {
      memoryOnly = true;
      return BLOCKED;
    }
  }

  function load(): BreakReminderState {
    const raw = readRaw();
    if (raw === BLOCKED) return (cached ??= FRESH);
    if (cached && raw === cachedRaw) return cached;
    cachedRaw = raw;
    cached = parseBreakReminder(raw) ?? FRESH;
    return cached;
  }

  function notify() {
    listeners.forEach((fn) => fn());
  }

  /** One read-modify-write, settled against the Pomodoro before and after. */
  function update(change: (s: BreakReminderState, now: number) => BreakReminderState) {
    const now = deps.now();
    const breakRunning = deps.breakRunning();
    const next = settle(change(settle(load(), now, breakRunning), now), now, breakRunning);
    const raw = JSON.stringify(next);
    if (raw === cachedRaw) return;
    if (!memoryOnly) {
      try {
        deps.storage().setItem(BREAK_REMINDER_KEY, raw);
      } catch {
        memoryOnly = true;
      }
    }
    cachedRaw = raw;
    cached = next;
    notify();
  }

  function followOtherTabs(event: StorageEvent) {
    if (event.key === BREAK_REMINDER_KEY || event.key === null) notify();
  }

  const whileDue =
    (change: (s: BreakReminderState, now: number) => BreakReminderState) =>
    (s: BreakReminderState, now: number) =>
      reminderView(s, now).kind === 'due' ? change(s, now) : s;

  return {
    getSnapshot: load,
    getServerSnapshot: () => FRESH,
    subscribe(onChange) {
      listeners.add(onChange);
      if (listeners.size === 1) window.addEventListener('storage', followOtherTabs);
      return () => {
        listeners.delete(onChange);
        if (listeners.size === 0) window.removeEventListener('storage', followOtherTabs);
      };
    },
    now: deps.now,
    show: () =>
      update((s, now) => {
        const off = s.dueAt === null && s.heldMs === null;
        const stale = s.dueAt !== null && now - s.dueAt > intervalMs(s);
        return off || stale ? restart(s, now) : s;
      }),
    refresh: () => update((s) => s),
    snooze: () => update(whileDue((s, now) => ({ ...s, dueAt: now + SNOOZE_MS }))),
    dismiss: () => update(whileDue(restart)),
    setInterval: (intervalMin) => update((s, now) => restart({ ...s, intervalMin }, now)),
    off: () => update((s) => ({ ...s, dueAt: null, heldMs: null })),
    claimNudge(dueAt) {
      const current = reminderView(load(), deps.now());
      if (current.kind !== 'due' || current.dueAt !== dueAt || nudged === dueAt) return false;
      nudged = dueAt;
      return true;
    },
  };
}

/** This browser's one Break reminder, held by this browser's one Pomodoro. */
export const breakReminder = createBreakReminderStore({
  storage: () => window.localStorage,
  now: () => Date.now(),
  breakRunning: () => isBreakRunning(pomodoro.getSnapshot(), pomodoro.now()),
});
