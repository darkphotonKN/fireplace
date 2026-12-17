import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { shown } from './shown';
import { MICROSERVICES_MILESTONE } from './content';
import MilestoneCard from './MilestoneCard';

describe('MilestoneCard', () => {
  it("should draw production's anatomy: head glyphs, meter with its open chevron, hairline, step rows, none of it moving", () => {
    const { container } = render(<MilestoneCard milestone={MICROSERVICES_MILESTONE} />);
    const card = container.querySelector('[data-milestone="Microservices"]')!;
    const glyphs = card.querySelector('[data-card-glyphs]')!;
    const chevron = card.querySelector('[data-card-chevron]')!;

    expect(glyphs.querySelectorAll('svg')).toHaveLength(2);
    expect(chevron.querySelector('svg')).toHaveClass('rotate-90');
    expect(card.querySelector('[data-card-steps]')).toHaveClass('border-t');
    expect(card.querySelectorAll('[data-step]')).toHaveLength(MICROSERVICES_MILESTONE.steps.length);
    // The glyphs and the chevron are static: no reveal part in or around them.
    [glyphs, chevron].forEach((el) => {
      expect(el.closest('[data-reveal-part]')).toBeNull();
      expect(el.querySelector('[data-reveal-part]')).toBeNull();
    });
  });

  it('should sum the steps it leaves out in an "N more" line when asked to trim', () => {
    const { container } = render(<MilestoneCard milestone={MICROSERVICES_MILESTONE} shown={3} more />);

    const first = MICROSERVICES_MILESTONE.steps.slice(0, 3).map((s) => s.label);

    expect(shown(container, 'start')).toBe(['Microservices', '6/8', ...first, '5 more'].join(' '));
  });
});
