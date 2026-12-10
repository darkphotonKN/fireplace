import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { dayTally } from '@/lib/dayTally';
import { pomodoro, POMODORO_KEY } from '@/lib/pomodoro';
import WidgetFrame from './WidgetFrame';

/**
 * The Today tally as the layout mounts it (FS-7VZMC R35–R39). The ticked set
 * and its de-duplication live in lib/dayTally.test.ts, and the section
 * publishing it as ticks land in DayPlanSection.test.tsx; these are the
 * widget's own figures and copy.
 */
const MIN = 60_000;
const PLAN = 'plan-a';

const mount = () => render(<WidgetFrame id="today_tally" planId={PLAN} />);
/** A figure whose number and label are styled apart but read as one ("3 ticked"). */
const figure = (text: string) =>
  screen.getByText(
    (_, el) =>
      el?.textContent === text && ![...(el?.children ?? [])].some((c) => c.textContent === text)
  );
const publish = (status: 'loading' | 'ready' | 'failed', ticked: string[] = []) =>
  act(() => dayTally.publish(PLAN, { status, date: '2026-12-11', ticked: new Set(ticked) }));

/** Another tab wrote the Pomodoro with `todayCount` rounds today. */
const otherTabCounts = (todayCount: number) =>
  act(() => {
    const stored = JSON.parse(localStorage.getItem(POMODORO_KEY)!);
    const raw = JSON.stringify({ ...stored, todayCount });
    localStorage.setItem(POMODORO_KEY, raw);
    window.dispatchEvent(new StorageEvent('storage', { key: POMODORO_KEY, newValue: raw }));
  });

describe('Today tally widget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11, 9, 0));
  });
  afterEach(() => {
    dayTally.clear(PLAN);
    vi.useRealTimers();
  });

  it('should show the ticked figure and focus rounds apart, under "Today"', () => {
    publish('ready', ['S1', 'S2', 'S4']);
    mount();

    expect(screen.getByRole('region', { name: 'Today' })).toBeInTheDocument();
    expect(figure('3 ticked')).toBeInTheDocument();
    expect(figure('0 focus rounds')).toBeInTheDocument();
  });

  it('should show "–" ticked while loading, failed or unpublished, with rounds still shown', () => {
    mount();
    expect(figure('– ticked')).toBeInTheDocument();
    expect(figure('0 focus rounds')).toBeInTheDocument();

    publish('loading');
    expect(figure('– ticked')).toBeInTheDocument();

    publish('ready', ['S1']);
    expect(figure('1 ticked')).toBeInTheDocument();

    publish('failed', ['S1']);
    expect(figure('– ticked')).toBeInTheDocument();
    expect(figure('0 focus rounds')).toBeInTheDocument();
  });

  it('should show "0 ticked" on an empty day', () => {
    publish('ready');
    mount();

    expect(figure('0 ticked')).toBeInTheDocument();
  });

  it('should read a tally published for another plan as none', () => {
    act(() =>
      dayTally.publish('plan-b', { status: 'ready', date: '2026-12-11', ticked: new Set(['S1']) })
    );
    mount();

    expect(figure('– ticked')).toBeInTheDocument();
    act(() => dayTally.clear('plan-b'));
  });

  it('should move focus rounds when a round is counted in this tab or another, "1 focus round" singular', () => {
    publish('ready');
    mount();

    act(() => {
      pomodoro.toggle();
      vi.setSystemTime(Date.now() + 25 * MIN);
      pomodoro.refresh();
    });
    expect(figure('1 focus round')).toBeInTheDocument();

    otherTabCounts(2);
    expect(figure('2 focus rounds')).toBeInTheDocument();
  });

  it('should count a round that ended with no Pomodoro shown, once the tab is seen again', () => {
    act(() => pomodoro.toggle());
    mount();
    expect(figure('0 focus rounds')).toBeInTheDocument();

    vi.setSystemTime(Date.now() + 30 * MIN);
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(figure('1 focus round')).toBeInTheDocument();
  });

  it("should drop yesterday's rounds at local midnight", () => {
    vi.setSystemTime(new Date(2026, 11, 11, 23, 0));
    mount();
    otherTabCounts(3);
    expect(figure('3 focus rounds')).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(61 * MIN));

    expect(figure('0 focus rounds')).toBeInTheDocument();
  });
});
