import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { shown } from './shown';
import { AI_NAME, DAY_PLAN, MY_DAY, myDayOf } from './content';
import MyDayTileMock from './MyDayTileMock';

const steps = (entries: readonly { step: string }[]) => entries.map((e) => e.step);

describe('MY_DAY', () => {
  it('should hold two picked steps at start and one more picked on reveal, each with its milestone', () => {
    expect(steps(MY_DAY.start)).toEqual(['DLQ setup', 'Migration strategies']);
    expect(MY_DAY.picked).toEqual({ step: 'Indexes and query plans', milestone: 'Database' });
    expect(MY_DAY.start.map((e) => e.milestone)).toEqual(['Microservices', 'Database']);
  });

  it.each([
    ['a done step', ['SQL Tools Drill Basics'], 'Indexes and query plans'],
    ['a step the plan does not have', ['Write the README'], 'Indexes and query plans'],
    ['a done step picked on reveal', ['DLQ setup'], 'Saga in microservices'],
    ['a step already in My day', ['DLQ setup'], 'DLQ setup'],
  ])('should throw for %s', (_, start, picked) => {
    expect(() => myDayOf(start, picked)).toThrow();
  });
});

describe('MyDayTileMock', () => {
  it("should show FireIntelligence's Day plan, with its day ticks as TODAY starts them, the same in both phases", () => {
    const { container } = render(<MyDayTileMock />);
    const ai = container.querySelector('[data-my-day-ai]')!;
    const entries = DAY_PLAN.flatMap((g) => g.entries);

    const text = [AI_NAME, ...DAY_PLAN.flatMap((g) => [g.label, ...steps(g.entries)])].join(' ');
    expect(shown(ai, 'start')).toBe(text);
    expect(shown(ai, 'end')).toBe(text);
    expect(Array.from(ai.querySelectorAll('[data-entry]'), (row) => row.querySelector('[data-tick]') !== null)).toEqual(
      entries.map((e) => e.ticked)
    );
  });

  it.each([
    ['start', MY_DAY.start],
    ['end', [...MY_DAY.start, MY_DAY.picked]],
  ] as const)('should show My day at %s: its heading, Add to-dos and the picked entries', (phase, picked) => {
    const { container } = render(<MyDayTileMock />);
    const card = container.querySelector('[data-my-day-card]')!;

    expect(shown(card, phase)).toBe(
      ['My day', 'Add to-dos', ...picked.flatMap((e) => [e.milestone, e.step])].join(' ')
    );
  });

  it("should hold the picked entry's row from the start, so the tile's box never changes", () => {
    const { container } = render(<MyDayTileMock />);
    const rows = container.querySelectorAll('[data-my-day-card] li');

    expect(rows).toHaveLength(MY_DAY.start.length + 1);
    // My day's compact list, as production's since 2a3844f (R72).
    expect(rows[0].parentElement).toHaveClass('space-y-2');
    expect(rows[rows.length - 1]).toHaveAttribute('data-reveal-part', 'enter');
  });
});
