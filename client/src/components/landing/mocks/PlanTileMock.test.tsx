import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { shown } from './shown';
import { DATABASE_MILESTONE, MICROSERVICES_MILESTONE } from './content';
import PlanTileMock from './PlanTileMock';

const labels = (steps: readonly { label: string }[], to: number) => steps.slice(0, to).map((s) => s.label);

describe('PlanTileMock', () => {
  it('should tick the first open Database step, 1/5 → 2/5 with its bar, and bring one more step into each card', () => {
    const { container } = render(<PlanTileMock />);
    const database = container.querySelector('[data-milestone="Database"]')!;
    const microservices = container.querySelector('[data-milestone="Microservices"]')!;
    const fill = database.querySelector('[data-reveal-part="fill"]') as HTMLElement;

    expect(shown(database, 'start')).toBe(['Database', '1/5', ...labels(DATABASE_MILESTONE.steps, 3)].join(' '));
    expect(shown(database, 'end')).toBe(['Database', '2/5', ...labels(DATABASE_MILESTONE.steps, 4)].join(' '));
    expect(fill.style.getPropertyValue('--reveal-from')).toBe(String(1 / 5));
    expect(fill.style.getPropertyValue('--reveal-to')).toBe(String(2 / 5));
    // The tick lands on the first open step, and only on reveal.
    const rows = Array.from(database.querySelectorAll('[data-step]'));
    const tickAt = DATABASE_MILESTONE.steps.findIndex((s) => !s.done);
    expect(rows[tickAt].querySelector('[data-reveal-part="enter"] [data-tick]')).not.toBeNull();
    expect(rows[tickAt].querySelector('[data-reveal-part="leave"] [data-tick]')).toBeNull();

    const ms = MICROSERVICES_MILESTONE.steps;
    expect(shown(microservices, 'start')).toBe(['Microservices', '6/8', ...labels(ms, 3)].join(' '));
    expect(shown(microservices, 'end')).toBe(['Microservices', '6/8', ...labels(ms, 4)].join(' '));
  });
});
