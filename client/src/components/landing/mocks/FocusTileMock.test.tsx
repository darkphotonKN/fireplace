import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { shown } from './shown';
import { DAY_PLAN, FOCUS, focusOf, type MockDayGroup, type MockFocusState } from './content';
import FocusTileMock from './FocusTileMock';

const steps = (queue: readonly { step: string }[]) => queue.map((e) => e.step);

describe('FOCUS', () => {
  it("should read the focus queue and counter from the TODAY tile's Day plan", () => {
    expect(FOCUS.start).toEqual({
      eyebrow: 'Now',
      count: '2 of 4',
      queue: expect.anything(),
    });
    expect(steps(FOCUS.start.queue)).toEqual(['Advanced SQL Queries Practice', 'DLQ setup', 'Kafka review']);
    expect(FOCUS.end.count).toBe('3 of 4');
    expect(FOCUS.end.eyebrow).toBe('Now');
    expect(steps(FOCUS.end.queue)).toEqual(['DLQ setup', 'Kafka review']);
  });

  it('should follow the ticks: a Day plan with nothing ticked starts at "Start here", 1 of N', () => {
    const untouched: MockDayGroup[] = DAY_PLAN.map((g) => ({
      ...g,
      entries: g.entries.map((e) => ({ ...e, ticked: false })),
    }));
    const focus = focusOf(untouched);

    expect(focus.start.eyebrow).toBe('Start here');
    expect(focus.start.count).toBe('1 of 4');
    expect(steps(focus.start.queue)[0]).toBe('SQL Tools Drill Practice');
    expect(focus.end).toMatchObject({ eyebrow: 'Now', count: '2 of 4' });
  });

  it('should throw when the queue has no next to-do to slide in', () => {
    const almostDone: MockDayGroup[] = DAY_PLAN.map((g) => ({
      ...g,
      entries: g.entries.map((e) => ({ ...e, ticked: e.step !== 'Kafka review' })),
    }));
    expect(() => focusOf(almostDone)).toThrow();
  });
});

describe('FocusTileMock', () => {
  it.each([
    ['start', FOCUS.start],
    ['end', FOCUS.end],
  ] as const)('should show the %s of FOCUS: eyebrow, counter, current to-do and the next two', (phase, state: MockFocusState) => {
    const { container } = render(<FocusTileMock />);
    const one = (selector: string) => shown(container.querySelector(selector)!, phase);
    const [current, ...next] = state.queue;

    expect(one('[data-focus-counter]')).toBe(`${state.eyebrow} ${state.count}`);
    expect(one('[data-focus-current]')).toBe(`${current.milestone} ${current.step} ${current.reason}`);

    // Both rows stay drawn, so the list keeps the second row's space when it empties.
    const rows = Array.from(container.querySelectorAll('[data-focus-next]'));
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => shown(row, phase))).toEqual(
      [0, 1].map((i) => (next[i] ? `${i + 1} ${next[i].step}` : ''))
    );
  });

  // Beside the taller TODAY the slack falls inside the mock, between the actions
  // and the queue, never as a band under it (R74). jsdom has no layout: the classes are the seam.
  it('should fill its tile as a column with Up next on the floor', () => {
    const { container } = render(<FocusTileMock />);
    const mock = container.querySelector('[data-landing-mock]')!;
    const upNext = container.querySelector('[data-focus-up-next]')!;

    expect(mock).toHaveClass('flex', 'h-full', 'flex-col');
    expect(upNext.parentElement).toBe(mock);
    expect(upNext).toHaveClass('mt-auto');
  });
});
