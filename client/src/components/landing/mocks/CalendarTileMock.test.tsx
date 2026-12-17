import { describe, it, expect, vi } from 'vitest';
import { renderToString } from 'react-dom/server';
import { render } from '@testing-library/react';
import {
  CALENDAR_AGENDA,
  CALENDAR_HIGHLIGHT,
  CALENDAR_ITEMS,
  CALENDAR_MONTH,
  DAY_LABEL,
  DAY_PLAN,
  agendaOf,
} from './content';
import { shown } from './shown';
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

  it("should agenda the highlighted Tuesday from the month's dated work first, then the Day plan, two or three rows", () => {
    const planned = DAY_PLAN.flatMap((g) => g.entries.map((e) => e.step));
    const datedThatDay = CALENDAR_ITEMS.filter((i) => i.start <= CALENDAR_HIGHLIGHT && CALENDAR_HIGHLIGHT <= i.end);

    expect(CALENDAR_AGENDA.label).toBe(`${DAY_LABEL.slice(0, 3)} ${CALENDAR_HIGHLIGHT}`);
    expect(CALENDAR_AGENDA.rows.length).toBeGreaterThanOrEqual(2);
    expect(CALENDAR_AGENDA.rows.length).toBeLessThanOrEqual(3);
    expect(CALENDAR_AGENDA.rows[0].step).toBe(datedThatDay[0].step);
    for (const row of CALENDAR_AGENDA.rows) {
      expect(datedThatDay.some((i) => i.step === row.step) || planned.includes(row.step)).toBe(true);
    }
    expect(new Set(CALENDAR_AGENDA.rows.map((r) => r.step)).size).toBe(CALENDAR_AGENDA.rows.length);
  });

  it.each([
    ['a day that is not the Day plan\'s weekday', CALENDAR_HIGHLIGHT - 1, CALENDAR_ITEMS, /is a Monday, not the Day plan's Tuesday/],
    ['a day with nothing dated on it', CALENDAR_HIGHLIGHT, [], /Nothing is dated on February 17/],
  ])('should refuse an agenda for %s', (_, day, items, why) => {
    expect(() => agendaOf(day, items)).toThrow(why);
  });

  it('should hold the month at fixed-height days and put the agenda on the floor, never stretching a week (R74)', () => {
    const { container } = render(<CalendarTileMock />);
    const mock = container.querySelector('[data-landing-mock]')!;
    const agenda = container.querySelector<HTMLElement>('[data-calendar-agenda]')!;

    expect(mock).toHaveClass('flex', 'h-full', 'flex-col');
    expect(agenda).toHaveClass('mt-auto');
    expect(mock.lastElementChild).toBe(agenda);
    container.querySelectorAll('[data-calendar-day]').forEach((cell) => {
      expect(cell).toHaveClass('h-11');
      expect(cell).not.toHaveClass('min-h-11');
    });
    // No week row grows to take the slack.
    expect(container.querySelector('.flex-1')).toBeNull();
    // Static: the agenda reads the same at start and end, so the tile's box holds.
    expect(agenda.querySelector('[data-reveal-part]')).toBeNull();
    expect(shown(agenda, 'start')).toBe(
      [CALENDAR_AGENDA.label, ...CALENDAR_AGENDA.rows.map((r) => r.step)].join(' ')
    );
  });
});
