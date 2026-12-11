import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MilestoneRibbon from './MilestoneRibbon';
import { readMilestones, type MilestoneSourceItem } from '@/lib/milestones';

const item = (
  id: string,
  extra: Partial<MilestoneSourceItem> = {}
): MilestoneSourceItem => ({
  id,
  description: `Milestone ${id}`,
  done: false,
  scope: 'longterm',
  type: 'task',
  parentId: null,
  ...extra,
});

// A: 3 of 4 steps. B: closed with no steps. C: none of 2 steps.
const PLAN = readMilestones([
  item('A'),
  item('A1', { parentId: 'A', done: true }),
  item('A2', { parentId: 'A', done: true }),
  item('A3', { parentId: 'A', done: true }),
  item('A4', { parentId: 'A' }),
  item('B', { done: true }),
  item('C'),
  item('C1', { parentId: 'C' }),
  item('C2', { parentId: 'C' }),
]);

const segments = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-milestone-segment]'));
const toggle = () => screen.getByRole('button', { name: /milestone/ });

describe('MilestoneRibbon', () => {
  beforeEach(() => window.localStorage.clear());

  it('should fold to one line with the headline and a thumbnail of the ribbon', () => {
    render(<MilestoneRibbon reading={PLAN} />);

    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(toggle().textContent).toBe('1 of 3 milestones · 3 of 6 steps');
    expect(document.querySelectorAll('[data-milestone-track]').length).toBe(1);
    expect(toggle().querySelector('[data-milestone-track]')).not.toBeNull();
  });

  it('should give each milestone room for its steps, filled to its own progress', () => {
    render(<MilestoneRibbon reading={PLAN} />);

    expect(segments().map((s) => s.style.flex)).toEqual(['4 1 0%', '1 1 0%', '2 1 0%']);
    expect(
      segments().map((s) => s.querySelector<HTMLElement>('[data-milestone-fill]')!.style.width)
    ).toEqual(['75%', '100%', '0%']);
    expect(segments().map((s) => s.title)).toEqual([
      'Milestone A: 3/4 steps',
      'Milestone B: done',
      'Milestone C: 0/2 steps',
    ]);
  });

  it('should unfold the full ribbon under the line, and remember it', () => {
    const { unmount } = render(<MilestoneRibbon reading={PLAN} />);

    fireEvent.click(toggle());

    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(toggle().querySelector('[data-milestone-track]')).toBeNull();
    expect(segments().length).toBe(3);

    unmount();
    render(<MilestoneRibbon reading={PLAN} />);
    expect(toggle().getAttribute('aria-expanded')).toBe('true');

    fireEvent.click(toggle());
    expect(window.localStorage.getItem('milestoneRibbon:open')).toBe('0');
  });

  it('should leave the steps out of the headline when no milestone has any', () => {
    render(<MilestoneRibbon reading={readMilestones([item('A')])} />);
    expect(toggle().textContent).toBe('0 of 1 milestone');
  });

  it('should render nothing at all for a plan with no milestones', () => {
    const { container } = render(<MilestoneRibbon reading={readMilestones([])} />);
    expect(container.innerHTML).toBe('');
  });
});
