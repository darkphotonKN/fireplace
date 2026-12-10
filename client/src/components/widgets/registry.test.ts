import { describe, it, expect } from 'vitest';
import { getWidget, isWidgetId, WIDGET_IDS } from './registry';
import { pomodoro } from '@/lib/pomodoro';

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
});
