import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { shown } from './shown';
import { PLAN_MILESTONES } from './content';
import MilestonesTileMock from './MilestonesTileMock';

const rowsOf = (container: Element) => Array.from(container.querySelectorAll('[data-milestone-row]'));
const isClosed = ({ done, total }: { done: number; total: number }) => done === total;
const styleOf = (el: Element | null, prop: string) => (el as HTMLElement).style.getPropertyValue(prop);

describe('MilestonesTileMock', () => {
  it.each(['start', 'end'] as const)('should list every milestone in plan order with its %s count', (phase) => {
    const { container } = render(<MilestonesTileMock />);

    expect(rowsOf(container).map((row) => shown(row, phase))).toEqual(
      PLAN_MILESTONES.map(({ title, done, total }) =>
        phase === 'start' ? `${title} ${done}/${total}` : `${title} ${total}/${total}`
      )
    );
  });

  it("should fill each open row, bar and count, with its strip segment's delay", () => {
    const { container } = render(<MilestonesTileMock />);
    const open = PLAN_MILESTONES.filter((m) => !isClosed(m));
    expect(open.length).toBeGreaterThan(1);

    open.forEach(({ title, done, total }) => {
      const row = container.querySelector(`[data-milestone-row="${title}"]`)!;
      const segment = container.querySelector(`[data-milestone-segment="${title}"] [data-reveal-part="fill"]`);
      const fill = row.querySelector('[data-reveal-part="fill"]');
      const count = row.querySelector('[data-reveal-part="enter"]');

      expect(styleOf(fill, '--reveal-from')).toBe(String(done / total));
      expect(styleOf(fill, '--reveal-to')).toBe('1');
      expect(styleOf(fill, '--reveal-delay')).toBe(styleOf(segment, '--reveal-delay'));
      expect(styleOf(count, '--reveal-delay')).toBe(styleOf(segment, '--reveal-delay'));
    });
    // The stagger reaches the list: not every open row starts at once.
    const delays = open.map(({ title }) =>
      styleOf(container.querySelector(`[data-milestone-row="${title}"] [data-reveal-part="fill"]`), '--reveal-delay')
    );
    expect(new Set(delays).size).toBe(open.length);
  });

  it('should draw closed rows full and still, with no reveal part', () => {
    const { container } = render(<MilestonesTileMock />);
    const closed = PLAN_MILESTONES.filter(isClosed);
    expect(closed.length).toBeGreaterThan(0);

    closed.forEach(({ title }) => {
      const row = container.querySelector(`[data-milestone-row="${title}"]`)!;
      expect(row.querySelector('[data-reveal-part]')).toBeNull();
    });
  });

  // Below md the tiles stack and the tile sizes to its content, so the list
  // would only make it tall (R57). jsdom ignores media queries: the classes are the seam.
  it('should show the list only from md, two columns read down each', () => {
    const { container } = render(<MilestonesTileMock />);
    const list = container.querySelector('[data-milestone-list]')!;

    expect(list).toHaveClass('hidden', 'md:grid', 'md:grid-flow-col', 'md:grid-cols-2');
    expect(list.className).not.toMatch(/(^|\s)sm:/);
  });

  // Summed from PLAN_MILESTONES, never typed: the counts R14 and R34 fix.
  const steps = PLAN_MILESTONES.reduce((sum, m) => ({ done: sum.done + m.done, total: sum.total + m.total }), {
    done: 0,
    total: 0,
  });
  const closed = PLAN_MILESTONES.filter(isClosed).length;

  it.each([
    ['start', `${closed} of 14 milestones · ${steps.done} of ${steps.total} steps`, '4 of 14 milestones · 24 of 64 steps'],
    ['end', `14 of 14 milestones · ${steps.total} of ${steps.total} steps`, '14 of 14 milestones · 64 of 64 steps'],
  ] as const)('should read the %s headline from the plan, under the title', (phase, computed, literal) => {
    const { container } = render(<MilestonesTileMock />);
    const mock = container.querySelector('[data-landing-mock]')!;

    expect(computed).toBe(literal);
    expect(shown(mock, phase)).toMatch(new RegExp(`^Learn microservices ${literal} `));
  });

  it('should draw the ribbon under the headline, before the list, each segment as wide as its steps', () => {
    const { container } = render(<MilestonesTileMock />);
    const track = container.querySelector('[data-milestone-track]')!;
    const list = container.querySelector('[data-milestone-list]')!;

    expect(track.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(
      Array.from(track.querySelectorAll<HTMLElement>('[data-milestone-segment]'), (s) => s.style.flexGrow)
    ).toEqual(PLAN_MILESTONES.map((m) => String(m.total)));
  });
});
