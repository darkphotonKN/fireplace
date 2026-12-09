import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { CALENDAR_HIGHLIGHT, CALENDAR_ITEMS, CALENDAR_MONTH, DAY_LABEL, DAY_PLAN } from './content';
import CalendarTileMock from './CalendarTileMock';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** The weekday a day of the fixed month falls on, from the month's own first weekday. */
function weekdayOf(day: number) {
  return WEEKDAYS[(CALENDAR_MONTH.firstWeekday + day - 1) % 7];
}

/** Which grid row (0-based) a day of the month sits in. */
function weekOf(day: number) {
  return Math.floor((CALENDAR_MONTH.firstWeekday + day - 1) / 7);
}

describe('CalendarTileMock', () => {
  it('should render the same month whatever the clock says, server and client alike', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2020-02-29T23:59:00Z'));
      const leapDay = renderToString(<CalendarTileMock />);
      vi.setSystemTime(new Date('2031-07-04T12:00:00Z'));
      expect(renderToString(<CalendarTileMock />)).toBe(leapDay);
    } finally {
      vi.useRealTimers();
    }
  });

  it('should keep every dated item inside one week row of the month', () => {
    for (const item of CALENDAR_ITEMS) {
      expect(item.start).toBeGreaterThanOrEqual(1);
      expect(item.end).toBeLessThanOrEqual(CALENDAR_MONTH.days);
      expect(item.end).toBeGreaterThanOrEqual(item.start);
      expect(weekOf(item.end)).toBe(weekOf(item.start));
    }
  });

  it("should light up the Day plan's Tuesday, with a Day plan step starting there", () => {
    expect(weekdayOf(CALENDAR_HIGHLIGHT)).toBe(DAY_LABEL);
    const planned = new Set(DAY_PLAN.flatMap((g) => g.entries.map((e) => e.step)));
    expect(
      CALENDAR_ITEMS.some((item) => item.start === CALENDAR_HIGHLIGHT && planned.has(item.step))
    ).toBe(true);
  });
});
