import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import MilestoneStrip from './MilestoneStrip';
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

const segments = () =>
  Array.from(document.querySelectorAll<HTMLElement>('[data-milestone-segment]'));
const fills = () =>
  segments().map(
    (s) => s.querySelector<HTMLElement>('[data-milestone-fill]')!.style.width
  );

describe('MilestoneStrip', () => {
  it('should draw one segment per milestone, each filled to its own progress', () => {
    render(
      <MilestoneStrip
        reading={readMilestones([
          item('A'),
          item('A1', { parentId: 'A', done: true }),
          item('A2', { parentId: 'A', done: true }),
          item('A3', { parentId: 'A', done: true }),
          item('A4', { parentId: 'A' }),
          item('B', { done: true }),
          item('C'),
        ])}
      />
    );

    expect(fills()).toEqual(['75%', '100%', '0%']);
  });

  it('should render nothing at all for a plan with no milestones', () => {
    const { container } = render(
      <MilestoneStrip reading={readMilestones([])} />
    );
    expect(container.innerHTML).toBe('');
  });
});
