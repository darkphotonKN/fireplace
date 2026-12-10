import { describe, it, expect } from 'vitest';
import { getWidget, isWidgetId, WIDGET_IDS } from './registry';
import { pomodoro } from '@/lib/pomodoro';
import { breakReminder } from '@/lib/breakReminder';

describe('the widget registry (FS-7VZMC R1, R3, R4)', () => {
  it('should know exactly the four fixed widget ids', () => {
    expect(WIDGET_IDS).toEqual(['pomodoro', 'scratchpad', 'today_tally', 'break_reminder']);
    expect(WIDGET_IDS.every(isWidgetId)).toBe(true);
    expect(isWidgetId('timer')).toBe(false);
    expect(isWidgetId('day_plan')).toBe(false);
  });

  it("should pause a running Pomodoro through the pomodoro entry's on-hidden action", () => {
    pomodoro.toggle();
    expect(pomodoro.getSnapshot().status).toBe('running');

    getWidget('pomodoro')?.onHidden?.();

    expect(getWidget('pomodoro')?.title).toBe('Pomodoro');
    expect(pomodoro.getSnapshot().status).toBe('paused');
  });

  it("should turn the Break reminder off through its on-hidden action, keeping the interval", () => {
    breakReminder.show();
    breakReminder.setInterval(45);

    getWidget('break_reminder')?.onHidden?.();

    expect(getWidget('break_reminder')?.title).toBe('Break reminder');
    expect(breakReminder.getSnapshot()).toMatchObject({ intervalMin: 45, dueAt: null, heldMs: null });
  });
});
