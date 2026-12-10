import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import Toaster from '@/components/ui/Toaster';
import { BREAK_REMINDER_KEY } from '@/lib/breakReminder';
import { pomodoro } from '@/lib/pomodoro';
import WidgetFrame from './WidgetFrame';

/**
 * The Break reminder as the layout mounts it, beside the app's Toaster
 * (FS-7VZMC R43–R49). The clock's rules live in lib/breakReminder.test.ts;
 * these are the flows only the widget has: the ticking clock, the toast, the
 * hold read from the real Pomodoro.
 */
const MIN = 60_000;
const NUDGE = 'Time to stand up and stretch.';

const mount = () =>
  render(
    <>
      <WidgetFrame id="break_reminder" planId="plan-a" />
      <Toaster />
    </>
  );
const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const snoozeButtons = () => screen.queryAllByRole('button', { name: 'Snooze 10 min' });
const widget = () => within(screen.getByRole('region', { name: 'Break reminder' }));

describe('Break reminder widget', () => {
  let day = 1;
  beforeEach(() => {
    vi.useFakeTimers();
    // A new day per test: the reminder's one-toast-per-due-time memory is per tab.
    vi.setSystemTime(new Date(2026, 11, day++, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('should count down from 60 min, then pulse with both actions and toast once, staying due after the toast closes', () => {
    mount();
    expect(screen.getByRole('region', { name: 'Break reminder' })).toBeInTheDocument();
    expect(screen.getByText('Next break in 60 min')).toBeInTheDocument();

    advance(60 * MIN);

    expect(screen.getAllByText(NUDGE)).toHaveLength(2); // the widget and one toast
    expect(snoozeButtons()).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Dismiss' })).toHaveLength(2);

    advance(11_000); // the Toaster closes and removes its toast on its own timing
    expect(screen.getAllByText(NUDGE)).toHaveLength(1);
    expect(widget().getByRole('button', { name: 'Snooze 10 min' })).toBeInTheDocument();
  });

  it("should clear the due state from the toast's Snooze", () => {
    mount();
    advance(60 * MIN);

    const [inWidget, inToast] = snoozeButtons();
    expect(widget().getByRole('button', { name: 'Snooze 10 min' })).toBe(inWidget);

    fireEvent.click(inToast);

    expect(widget().getByText('Next break in 10 min')).toBeInTheDocument();
    expect(widget().queryByRole('button', { name: 'Snooze 10 min' })).toBeNull();
    advance(11_000); // let the toast go, for the next test
  });

  it('should restart a stale stored clock on arrival without drawing it due or toasting (R41)', () => {
    localStorage.setItem(
      BREAK_REMINDER_KEY,
      JSON.stringify({ version: 1, intervalMin: 60, dueAt: Date.now() - 2 * 60 * MIN, heldMs: null })
    );
    // The app's Toaster is up before the plan page mounts the widget.
    const page = (widget: boolean) => (
      <>
        <Toaster />
        {widget && <WidgetFrame id="break_reminder" planId="plan-a" />}
      </>
    );
    const { rerender } = render(page(false));
    rerender(page(true));

    expect(screen.queryAllByText(NUDGE)).toHaveLength(0);
    expect(snoozeButtons()).toHaveLength(0);
    expect(widget().getByText('Next break in 60 min')).toBeInTheDocument();
  });

  it('should hold during a Pomodoro break and restart on a new interval', () => {
    mount();
    act(() => {
      pomodoro.skip();
      pomodoro.toggle();
    });
    advance(1000);
    expect(screen.getByText('Held during your break')).toBeInTheDocument();
    act(() => pomodoro.reset());

    fireEvent.change(screen.getByLabelText('Remind every'), { target: { value: '30' } });

    expect(screen.getByText('Next break in 30 min')).toBeInTheDocument();
  });
});
