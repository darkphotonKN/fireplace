import { describe, it, expect, vi } from 'vitest';
import {
  createPomodoroStore,
  isBreakRunning,
  MODE_MS,
  pips,
  remainingMs,
  todayRounds,
  POMODORO_KEY,
} from './pomodoro';

/** A clock the test moves by hand. Local-time dates keep the tests TZ-free. */
function fakeClock(start = new Date(2026, 11, 11, 9, 0).getTime()) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    set: (ms: number) => {
      t = ms;
    },
  };
}

const MIN = 60_000;

/** A store as one tab sees it, over the page's localStorage. */
const tab = (clock: ReturnType<typeof fakeClock>) =>
  createPomodoroStore({ storage: () => window.localStorage, now: clock.now });

describe('a finished focus round counts once (R14)', () => {
  it('should count once when two tabs process the same finished round', () => {
    const clock = fakeClock();
    const a = tab(clock);
    const b = tab(clock);
    a.toggle();
    clock.advance(26 * MIN);

    a.refresh();
    b.refresh();

    expect(todayRounds(a.getSnapshot(), clock.now())).toBe(1);
    expect(todayRounds(b.getSnapshot(), clock.now())).toBe(1);
  });

  it('should not recount on a reload', () => {
    const clock = fakeClock();
    const a = tab(clock);
    a.toggle();
    clock.advance(26 * MIN);
    a.refresh();

    const reloaded = tab(clock);
    reloaded.refresh();

    expect(todayRounds(reloaded.getSnapshot(), clock.now())).toBe(1);
  });

  it('should count a round that ended with no tab open, once, at the next load', () => {
    const clock = fakeClock();
    tab(clock).toggle();
    clock.advance(3 * 60 * MIN); // every tab closed, back hours later

    const next = tab(clock);
    const seen = next.getSnapshot();
    next.refresh();
    next.refresh();

    expect(todayRounds(seen, clock.now())).toBe(1);
    expect(todayRounds(next.getSnapshot(), clock.now())).toBe(1);
    expect(next.getSnapshot()).toMatchObject({ mode: 'short_break', status: 'idle' });
    expect(window.localStorage.getItem(POMODORO_KEY)).toContain('"todayCount":1');
  });
});

describe('a fresh timer', () => {
  it('should be focus round 1, idle at 25:00, the first pip marked, 0 today', () => {
    const clock = fakeClock();
    const s = tab(clock).getSnapshot();

    expect(s).toMatchObject({ mode: 'focus', round: 1, status: 'idle' });
    expect(remainingMs(s, clock.now())).toBe(25 * MIN);
    expect(pips(s)).toEqual(['current', 'todo', 'todo', 'todo']);
    expect(todayRounds(s, clock.now())).toBe(0);
  });
});

describe('the controls (R12)', () => {
  it('should resume from the remaining time after a pause', () => {
    const clock = fakeClock();
    const t = tab(clock);

    t.toggle();
    clock.advance(10 * MIN);
    t.toggle();
    expect(t.getSnapshot().status).toBe('paused');
    clock.advance(30 * MIN); // paused time doesn't run
    expect(remainingMs(t.getSnapshot(), clock.now())).toBe(15 * MIN);

    t.toggle();
    clock.advance(5 * MIN);
    expect(t.getSnapshot().status).toBe('running');
    expect(remainingMs(t.getSnapshot(), clock.now())).toBe(10 * MIN);
  });

  it('should reset the current mode to full time, idle, keeping round and count', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.toggle();
    clock.advance(26 * MIN); // round 1 counted, now a short break
    t.toggle();
    clock.advance(2 * MIN);

    t.reset();

    const s = t.getSnapshot();
    expect(s).toMatchObject({ mode: 'short_break', round: 1, status: 'idle', note: null });
    expect(remainingMs(s, clock.now())).toBe(5 * MIN);
    expect(todayRounds(s, clock.now())).toBe(1);
  });

  it('should skip through the set by R9 without counting', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.toggle(); // skipping a running round doesn't count it either
    const seen: string[] = [];
    for (let i = 0; i < 9; i++) {
      t.skip();
      const s = t.getSnapshot();
      seen.push(`${s.mode} ${s.round}`);
      expect(s.status).toBe('idle');
      expect(remainingMs(s, clock.now())).toBe(MODE_MS[s.mode]);
    }

    expect(seen).toEqual([
      'short_break 1',
      'focus 2',
      'short_break 2',
      'focus 3',
      'short_break 3',
      'focus 4',
      'long_break 4',
      'focus 1',
      'short_break 1',
    ]);
    expect(todayRounds(t.getSnapshot(), clock.now())).toBe(0);
  });
});

describe('a mode running out (R13)', () => {
  /** Start the current mode and let it run out. */
  const runOut = (t: ReturnType<typeof tab>, clock: ReturnType<typeof fakeClock>) => {
    t.toggle();
    clock.advance(MODE_MS[t.getSnapshot().mode]);
    t.refresh();
    return t.getSnapshot();
  };

  it('should wait idle at the next mode with a note, a long break after round 4', () => {
    const clock = fakeClock();
    const t = tab(clock);

    expect(runOut(t, clock)).toMatchObject({ mode: 'short_break', round: 1, status: 'idle', note: 'focus_done' });
    expect(pips(t.getSnapshot())).toEqual(['done', 'todo', 'todo', 'todo']);
    expect(runOut(t, clock)).toMatchObject({ mode: 'focus', round: 2, status: 'idle', note: 'break_over' });
    runOut(t, clock);
    runOut(t, clock);
    runOut(t, clock);
    runOut(t, clock);
    const afterFour = runOut(t, clock);

    expect(afterFour).toMatchObject({ mode: 'long_break', round: 4, note: 'focus_done' });
    expect(remainingMs(afterFour, clock.now())).toBe(15 * MIN);
    expect(pips(afterFour)).toEqual(['done', 'done', 'done', 'done']);
    expect(todayRounds(afterFour, clock.now())).toBe(4);
    expect(runOut(t, clock)).toMatchObject({ mode: 'focus', round: 1, note: 'break_over' });
  });

  it('should clear the note on the next Play', () => {
    const clock = fakeClock();
    const t = tab(clock);
    runOut(t, clock);

    t.toggle();

    expect(t.getSnapshot().note).toBeNull();
  });
});

describe("today's rounds roll over at local midnight (R15)", () => {
  it('should read a count from yesterday as 0 and keep the pips', () => {
    const clock = fakeClock(new Date(2026, 11, 10, 22, 0).getTime());
    const t = tab(clock);
    t.toggle();
    clock.advance(25 * MIN);
    t.refresh();

    clock.set(new Date(2026, 11, 11, 8, 0).getTime());

    const s = t.getSnapshot();
    expect(todayRounds(s, clock.now())).toBe(0);
    expect(pips(s)).toEqual(['done', 'todo', 'todo', 'todo']);
  });

  it('should count a round that ends after midnight on the new date', () => {
    const clock = fakeClock(new Date(2026, 11, 10, 23, 0).getTime());
    const t = tab(clock);
    t.toggle();
    clock.advance(25 * MIN);
    t.refresh(); // one on the 10th
    t.skip();
    clock.set(new Date(2026, 11, 10, 23, 50).getTime());
    t.toggle();
    clock.advance(25 * MIN); // ends 00:15 on the 11th

    t.refresh();

    expect(todayRounds(t.getSnapshot(), clock.now())).toBe(1);
    expect(t.getSnapshot().day).toBe('2026-12-11');
  });
});

describe('the on-hidden pause (R16)', () => {
  it('should pause a running timer at its remaining time', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.toggle();
    clock.advance(4 * MIN);

    t.pause();
    clock.advance(60 * MIN);

    expect(t.getSnapshot().status).toBe('paused');
    expect(remainingMs(t.getSnapshot(), clock.now())).toBe(21 * MIN);
  });

  it('should leave an idle or a paused timer as it is', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.pause();
    expect(t.getSnapshot()).toMatchObject({ status: 'idle', remainingMs: 25 * MIN });

    t.toggle();
    clock.advance(MIN);
    t.toggle();
    const paused = t.getSnapshot();
    t.pause();

    expect(t.getSnapshot()).toBe(paused);
  });
});

describe('storage (R6)', () => {
  it.each([
    ['not JSON', '{oops'],
    ['an unknown version', JSON.stringify({ version: 2, mode: 'focus' })],
    ['a bad field', JSON.stringify({ version: 1, mode: 'nap', round: 1 })],
  ])('should read %s as a fresh timer', (_label, raw) => {
    window.localStorage.setItem(POMODORO_KEY, raw);
    const clock = fakeClock();

    const s = tab(clock).getSnapshot();

    expect(s).toMatchObject({ mode: 'focus', round: 1, status: 'idle', todayCount: 0 });
  });

  it('should work for the page when storage is blocked', () => {
    const clock = fakeClock();
    const t = createPomodoroStore({
      storage: () => {
        throw new Error('SecurityError');
      },
      now: clock.now,
    });

    t.toggle();
    clock.advance(25 * MIN);
    t.refresh();

    expect(t.getSnapshot()).toMatchObject({ mode: 'short_break', note: 'focus_done' });
    expect(todayRounds(t.getSnapshot(), clock.now())).toBe(1);
  });
});

describe('one timer per browser (R11)', () => {
  it("should tell this tab's subscribers about a change made here", () => {
    const clock = fakeClock();
    const t = tab(clock);
    const onChange = vi.fn();
    const stop = t.subscribe(onChange);

    t.toggle();
    stop();
    t.toggle();

    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("should show another tab's change when its storage event arrives", () => {
    const clock = fakeClock();
    const here = tab(clock);
    const other = tab(clock);
    here.getSnapshot();
    const onChange = vi.fn();
    here.subscribe(onChange);

    other.toggle();
    window.dispatchEvent(new StorageEvent('storage', { key: POMODORO_KEY }));

    expect(onChange).toHaveBeenCalled();
    expect(here.getSnapshot().status).toBe('running');
  });
});

describe('isBreakRunning (R51)', () => {
  it('should be true only while a break is running', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.toggle();
    expect(isBreakRunning(t.getSnapshot(), clock.now())).toBe(false);
    clock.advance(25 * MIN);
    t.refresh();
    expect(isBreakRunning(t.getSnapshot(), clock.now())).toBe(false);

    t.toggle();
    expect(isBreakRunning(t.getSnapshot(), clock.now())).toBe(true);
    clock.advance(5 * MIN);
    expect(isBreakRunning(t.getSnapshot(), clock.now())).toBe(false);
  });
});
