import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, within } from '@testing-library/react';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';

// The chrome bar reuses the app's ThemeToggle; the rest renders provider-free.
vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

import LandingTour from './LandingTour';

const TILE_NAMES = [
  'Plan Try it',
  'Today Try it',
  'Review Try it',
  'Milestones Try it',
  'Calendar Try it',
  'Focus mode Try it',
  'My day Try it',
  'Search Try it',
  'Notes Try it',
];

/**
 * What Tab reaches, in sequential order: links and buttons in DOM order, minus
 * anything inside an `inert` subtree (the chrome bar while it is hidden).
 * jsdom does not implement inert, so the filter stands in for the browser.
 */
function tabStops(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('a[href], button')).filter(
    (el) => !el.closest('[inert]')
  );
}

describe('LandingTour', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    mockIntersectionObserver();
  });

  it('should tab from the badge through the hero CTAs and the tiles to the close CTAs', () => {
    const { container } = render(<LandingTour />);
    const [, hero, grid, close] = Array.from(container.querySelector('main')!.children) as HTMLElement[];

    const expected = [
      within(hero).getByRole('link', { name: 'New · Day plan with AI moves ↗' }),
      within(hero).getByRole('link', { name: 'Start your plan' }),
      within(hero).getByRole('link', { name: 'Sign in' }),
      ...TILE_NAMES.map((name) => within(grid).getByRole('link', { name })),
      within(close).getByRole('link', { name: 'Start your plan' }),
      within(close).getByRole('link', { name: 'Sign in' }),
    ];

    const stops = tabStops(container.querySelector('main')!);
    expect(stops).toHaveLength(expected.length);
    stops.forEach((stop, i) => expect(stop).toBe(expected[i]));
  });
});
