import { describe, it, expect, vi } from 'vitest';
import { createPomodoroStore, isBreakRunning } from './pomodoro';
import { BREAK_REMINDER_KEY, createBreakReminderStore, reminderView } from './breakReminder';

/**
 * The Break reminder's clock (FS-7VZMC R40–R52): when it starts, holds, turns
 * due and restarts. The widget only draws it and forwards the actions.
 */
const MIN = 60_000;

/** A clock the test moves by hand. */
function fakeClock(start = new Date(2026, 11, 11, 9, 0).getTime()) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

type Clock = ReturnType<typeof fakeClock>;

/** One tab's Pomodoro and Break reminder over the page's localStorage. */
function tab(clock: Clock) {
  const pomodoro = createPomodoroStore({ storage: () => window.localStorage, now: clock.now });
  const reminder = createBreakReminderStore({
    storage: () => window.localStorage,
    now: clock.now,
    breakRunning: () => isBreakRunning(pomodoro.getSnapshot(), clock.now()),
  });
  return { pomodoro, reminder };
}

/** The clock moves on with the widget ticking, as a shown widget does (R49). */
function run(clock: Clock, reminder: ReturnType<typeof tab>['reminder'], ms: number) {
  for (let left = ms; left > 0; left -= 1000) {
    clock.advance(Math.min(1000, left));
    reminder.refresh();
  }
}

const view = (t: ReturnType<typeof tab>, clock: Clock) =>
  reminderView(t.reminder.getSnapshot(), clock.now());

describe('the clock starts when shown (R40, R41)', () => {
  it('should start a 60-minute clock on a first show, and keep the interval picked across a reload', () => {
    const clock = fakeClock();
    const t = tab(clock);
    expect(view(t, clock)).toEqual({ kind: 'off' });

    t.reminder.show();
    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 60 * MIN });

    t.reminder.setInterval(30);
    const reloaded = tab(clock);
    reloaded.reminder.show();
    expect(reloaded.reminder.getSnapshot().intervalMin).toBe(30);
    expect(view(reloaded, clock)).toEqual({ kind: 'running', leftMs: 30 * MIN });
  });

  it('should go on from a live stored clock rather than restart it', () => {
    const clock = fakeClock();
    tab(clock).reminder.show();
    clock.advance(20 * MIN);

    const other = tab(clock);
    other.reminder.show();

    expect(view(other, clock)).toEqual({ kind: 'running', leftMs: 40 * MIN });
  });

  it.each([
    ['more than one interval past: restarts', 60 * MIN + 1, { kind: 'running', leftMs: 60 * MIN }],
    ['less than one interval past: due at once', 59 * MIN, { kind: 'due' }],
  ])('should treat a stored due time %s', (_label, late, expected) => {
    const clock = fakeClock();
    tab(clock).reminder.show();
    clock.advance(60 * MIN + late); // every tab closed meanwhile

    const back = tab(clock);
    back.reminder.show();

    expect(view(back, clock)).toMatchObject(expected);
  });
});

describe('held during a Pomodoro break (R42)', () => {
  it('should not turn due while a break runs, and run on when it ends', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    run(clock, t.reminder, 55 * MIN);
    t.pomodoro.skip(); // to the short break
    t.pomodoro.toggle(); // running
    t.reminder.refresh();

    run(clock, t.reminder, 5 * MIN - 1000);
    expect(view(t, clock)).toEqual({ kind: 'held', leftMs: 5 * MIN });

    run(clock, t.reminder, 2000); // the break ran out a second ago
    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 5 * MIN - 1000 });
  });

  it.each([
    ['paused', (p: ReturnType<typeof tab>['pomodoro']) => p.toggle()],
    ['skipped', (p: ReturnType<typeof tab>['pomodoro']) => p.skip()],
    ['reset', (p: ReturnType<typeof tab>['pomodoro']) => p.reset()],
  ])('should run on once the break is %s', (_label, stop) => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    t.pomodoro.skip();
    t.pomodoro.toggle();
    t.reminder.refresh();
    run(clock, t.reminder, 2 * MIN);
    expect(view(t, clock)).toEqual({ kind: 'held', leftMs: 60 * MIN });

    stop(t.pomodoro);
    t.reminder.refresh();
    run(clock, t.reminder, MIN);

    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 59 * MIN });
  });

  it('should stay due through a break that starts while due', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    run(clock, t.reminder, 60 * MIN);
    t.pomodoro.skip();
    t.pomodoro.toggle();
    run(clock, t.reminder, MIN);

    expect(view(t, clock).kind).toBe('due');
  });
});

describe('due (R44, R47)', () => {
  it('should turn due at the due time and stay due, however long it waits', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    run(clock, t.reminder, 60 * MIN - 1000);
    expect(view(t, clock).kind).toBe('running');

    run(clock, t.reminder, 1000);
    const due = view(t, clock);
    expect(due).toEqual({ kind: 'due', dueAt: clock.now() });

    run(clock, t.reminder, 3 * 60 * MIN);
    expect(view(t, clock)).toEqual(due);
  });

  it('should let each tab claim a due time for its toast once', () => {
    const clock = fakeClock();
    const a = tab(clock);
    const b = tab(clock);
    a.reminder.show();
    run(clock, a.reminder, 60 * MIN);
    const first = clock.now();

    expect(a.reminder.claimNudge(first)).toBe(true);
    expect(a.reminder.claimNudge(first)).toBe(false);
    expect(b.reminder.claimNudge(first)).toBe(true);

    a.reminder.snooze();
    run(clock, a.reminder, 10 * MIN);
    expect(a.reminder.claimNudge(clock.now())).toBe(true);
  });

  it('should not claim a due time the stored clock is no longer due at (R41)', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    run(clock, t.reminder, 60 * MIN);
    const stale = clock.now();
    t.reminder.dismiss();

    expect(t.reminder.claimNudge(stale)).toBe(false);
    // Nor one the clock hasn't reached yet.
    expect(t.reminder.claimNudge(clock.now() + 60 * MIN)).toBe(false);
  });
});

describe('Snooze, Dismiss and the interval (R45, R46)', () => {
  function dueNow(clock: Clock) {
    const t = tab(clock);
    t.reminder.show();
    run(clock, t.reminder, 61 * MIN);
    return t;
  }

  it('should make it due again 10 minutes after a Snooze', () => {
    const clock = fakeClock();
    const t = dueNow(clock);

    t.reminder.snooze();

    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 10 * MIN });
  });

  it('should restart a full interval on Dismiss', () => {
    const clock = fakeClock();
    const t = dueNow(clock);

    t.reminder.dismiss();

    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 60 * MIN });
  });

  it('should clear the due state in another tab, and ignore that tab acting on it again', () => {
    const clock = fakeClock();
    const here = dueNow(clock);
    const other = tab(clock);
    expect(view(other, clock).kind).toBe('due');
    const onChange = vi.fn();
    other.reminder.subscribe(onChange);

    here.reminder.snooze();
    window.dispatchEvent(new StorageEvent('storage', { key: BREAK_REMINDER_KEY }));
    other.reminder.dismiss(); // a stale toast's button

    expect(onChange).toHaveBeenCalled();
    expect(view(other, clock)).toEqual({ kind: 'running', leftMs: 10 * MIN });
  });

  it('should do nothing on Snooze or Dismiss when not due', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    clock.advance(5 * MIN);

    t.reminder.snooze();
    t.reminder.dismiss();

    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 55 * MIN });
  });

  it('should restart from the new interval and clear due on an interval change', () => {
    const clock = fakeClock();
    const t = dueNow(clock);

    t.reminder.setInterval(45);

    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 45 * MIN });
  });
});

describe('hidden means off (R52)', () => {
  it('should clear the clock and due state, keep the interval, and start fresh when shown again', () => {
    const clock = fakeClock();
    const t = tab(clock);
    t.reminder.show();
    t.reminder.setInterval(90);
    run(clock, t.reminder, 91 * MIN);

    t.reminder.off();
    expect(view(t, clock)).toEqual({ kind: 'off' });
    expect(t.reminder.getSnapshot().intervalMin).toBe(90);

    clock.advance(5 * 60 * MIN);
    t.reminder.show();
    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 90 * MIN });
  });
});

describe('storage (R6)', () => {
  it('should keep its clock under the versioned key', () => {
    const clock = fakeClock();
    tab(clock).reminder.show();
    expect(JSON.parse(window.localStorage.getItem(BREAK_REMINDER_KEY)!)).toMatchObject({ version: 1 });
  });

  it.each([
    ['not JSON', '{oops'],
    ['an unknown version', JSON.stringify({ version: 2, intervalMin: 30, dueAt: null, heldMs: null })],
    ['an interval not offered', JSON.stringify({ version: 1, intervalMin: 20, dueAt: null, heldMs: null })],
  ])('should read %s as no state', (_label, raw) => {
    window.localStorage.setItem(BREAK_REMINDER_KEY, raw);
    const clock = fakeClock();
    const t = tab(clock);

    t.reminder.show();

    expect(t.reminder.getSnapshot().intervalMin).toBe(60);
    expect(view(t, clock)).toEqual({ kind: 'running', leftMs: 60 * MIN });
  });

  it('should work for the page when storage is blocked', () => {
    const clock = fakeClock();
    const r = createBreakReminderStore({
      storage: () => {
        throw new Error('SecurityError');
      },
      now: clock.now,
      breakRunning: () => false,
    });

    r.show();
    r.setInterval(30);
    clock.advance(30 * MIN);

    expect(reminderView(r.getSnapshot(), clock.now()).kind).toBe('due');
  });
});
