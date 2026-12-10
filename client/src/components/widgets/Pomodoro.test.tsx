import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { POMODORO_KEY } from '@/lib/pomodoro';
import WidgetFrame from './WidgetFrame';

/**
 * The Pomodoro as the layout mounts it, through the widget frame (FS-7VZMC
 * R12–R18). The state rules live in lib/pomodoro.test.ts; these are the flows
 * only the widget has: the ticking clock, the tab coming back, a remount.
 */
const MIN = 60_000;

const mount = (planId = 'plan-a') => render(<WidgetFrame id="pomodoro" planId={planId} />);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const time = () => screen.getByRole('timer').textContent;
const seconds = (mmss: string) => {
  const [m, s] = mmss.split(':').map(Number);
  return m * 60 + s;
};

describe('Pomodoro widget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('should show a fresh timer in its frame', () => {
    mount();

    expect(screen.getByRole('region', { name: 'Pomodoro' })).toBeInTheDocument();
    expect(screen.getByText('Focus · round 1 of 4').closest('[aria-live]')).toHaveAttribute(
      'aria-live',
      'polite'
    );
    expect(time()).toBe('25:00');
    expect(screen.getByText('0 today')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Skip to next' })).toBeInTheDocument();
  });

  it('should count down while running, hold while paused, and wait at the break when it runs out', () => {
    mount();

    click('Start');
    advance(MIN);
    expect(time()).toBe('24:00');

    click('Pause');
    advance(5 * MIN);
    expect(time()).toBe('24:00');

    click('Start');
    advance(24 * MIN);

    expect(screen.getByText('Short break')).toBeInTheDocument();
    expect(screen.getByText(/Focus done/)).toBeInTheDocument();
    expect(time()).toBe('05:00');
    expect(screen.getByText('1 today')).toBeInTheDocument();
    advance(10 * MIN); // idle: the break doesn't auto-start
    expect(time()).toBe('05:00');
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
  });

  it('should show the right time and count once when a background tab is seen again', () => {
    mount();
    click('Start');

    // Background tabs throttle timers: the clock moves on, no tick runs.
    vi.setSystemTime(Date.now() + 40 * MIN);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(screen.getByText('Short break')).toBeInTheDocument();
    expect(screen.getByText('1 today')).toBeInTheDocument();
    advance(MIN); // later ticks don't count it again
    expect(screen.getByText('1 today')).toBeInTheDocument();
  });

  it('should read 0 today once local midnight passes, even while idle and visible', () => {
    vi.setSystemTime(new Date(2026, 11, 11, 23, 0));
    mount();
    click('Start');
    advance(25 * MIN);
    expect(screen.getByText('1 today')).toBeInTheDocument();

    advance(40 * MIN); // idle at the break, no tick, no visibilitychange

    expect(screen.getByText('0 today')).toBeInTheDocument();
  });

  describe('a timer that starts after a long idle', () => {
    /** Every time the timer showed while `fn` ran, the final one last. */
    const paintedTimes = (fn: () => void): string[] => {
      const timer = screen.getByRole('timer');
      const observer = new MutationObserver(() => {});
      observer.observe(timer, {
        subtree: true,
        childList: true,
        characterData: true,
        characterDataOldValue: true,
      });
      fn();
      const records = observer.takeRecords();
      observer.disconnect();
      const before = records.flatMap((r) =>
        r.type === 'characterData'
          ? [r.oldValue ?? '']
          : Array.from(r.removedNodes, (n) => n.textContent ?? '')
      );
      return [...before, time() ?? ''];
    };

    it('should never paint more than the time left when Start is pressed', () => {
      mount();
      click('Start');
      advance(5 * MIN);
      click('Pause');
      vi.setSystemTime(Date.now() + 2 * 60 * MIN); // idle: nothing ticks

      const painted = paintedTimes(() => click('Start'));

      expect(painted.filter((t) => t !== '20:00')).toEqual([]);
    });

    it('should never paint more than the full time when another tab starts it', () => {
      mount();
      vi.setSystemTime(Date.now() + 2 * 60 * MIN);
      const stored = JSON.parse(localStorage.getItem(POMODORO_KEY)!); // written on mount
      const running = JSON.stringify({
        ...stored,
        status: 'running',
        endsAt: Date.now() + 25 * MIN,
        remainingMs: 25 * MIN,
      });

      const painted = paintedTimes(() =>
        act(() => {
          localStorage.setItem(POMODORO_KEY, running);
          window.dispatchEvent(new StorageEvent('storage', { key: POMODORO_KEY }));
        })
      );

      expect(painted.filter((t) => seconds(t) > 25 * 60)).toEqual([]);
      expect(time()).toBe('25:00');
    });
  });

  it('should show the same timer after switching plans', () => {
    const { unmount } = mount('plan-a');
    click('Start');
    advance(3 * MIN);
    unmount();

    mount('plan-b');
    advance(MIN);

    expect(time()).toBe('21:00');
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });
});
