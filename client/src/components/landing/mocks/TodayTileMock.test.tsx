import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { DATABASE_MILESTONE, DAY_PLAN, MICROSERVICES_MILESTONE } from './content';
import TodayTileMock from './TodayTileMock';

const entries = DAY_PLAN.flatMap((group) => group.entries);
const tickedAtStart = entries.filter((e) => e.ticked).length;

function rows(container: HTMLElement) {
  return Array.from(container.querySelectorAll<HTMLElement>('[data-entry]'));
}

/** Present at start: not inside a part that only arrives on reveal. */
function atStart(el: Element) {
  return !el.closest('[data-reveal-part="enter"]');
}

describe('TodayTileMock', () => {
  it('should draw every entry from an open step in content.ts, under its milestone', () => {
    const open = new Map(
      [DATABASE_MILESTONE, MICROSERVICES_MILESTONE].flatMap((m) =>
        m.steps.filter((s) => !s.done).map((s) => [s.label, m.title] as const)
      )
    );
    expect(entries.length).toBeGreaterThanOrEqual(3);

    const { container } = render(<TodayTileMock />);
    const shown = rows(container);

    expect(shown).toHaveLength(entries.length);
    entries.forEach((entry, i) => {
      expect(open.get(entry.step)).toBe(entry.milestone);
      expect(shown[i]).toHaveAttribute('data-entry', entry.step);
      expect(shown[i]).toHaveTextContent(entry.milestone);
    });
  });

  it('should open on a partly filled day: some entries ticked, the count and meter to match', () => {
    expect(tickedAtStart).toBeGreaterThan(0);
    expect(tickedAtStart).toBeLessThan(entries.length);

    const { container, getByText } = render(<TodayTileMock />);

    const ticks = rows(container).filter((row) =>
      Array.from(row.querySelectorAll('[data-tick]')).some(atStart)
    );
    expect(ticks).toHaveLength(tickedAtStart);
    expect(atStart(getByText(`${tickedAtStart} of ${entries.length} done today`))).toBe(true);
  });
});
