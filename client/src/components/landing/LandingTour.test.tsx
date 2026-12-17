import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';

// The chrome bar reuses the app's ThemeToggle; the rest renders provider-free.
vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

import LandingTour from './LandingTour';

/** The four feature sections (R47–R49, R60), each heading over its tiles in tab order (R50, R63). */
const SECTIONS = [
  { heading: 'The whole road.', tiles: ['Plan', 'Milestones', 'Search', 'Calendar'] },
  { heading: 'Then just today.', tiles: ['Today', 'Focus mode', 'My day'] },
  { heading: "When the day's done.", tiles: ['Review', 'Notes'] },
  { heading: 'Sketch it out.', tiles: ['Drawing board', 'Plan drawings'] },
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

  it('should render chrome, hero, the four feature sections and the close, in that order', () => {
    const { container } = render(<LandingTour />);
    const [chrome, hero, ...rest] = Array.from(container.querySelector('main')!.children) as HTMLElement[];
    const features = rest.slice(0, SECTIONS.length);
    const close = rest[SECTIONS.length];

    expect(rest).toHaveLength(SECTIONS.length + 1);
    expect(within(chrome).getByRole('link', { name: 'Start your project' })).toBeInTheDocument();
    expect(within(hero).getByRole('heading', { level: 1 })).toBeInTheDocument();
    features.forEach((section, i) =>
      expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent(SECTIONS[i].heading)
    );
    expect(within(close).getByRole('heading', { level: 2 })).toHaveTextContent(
      "Come back tomorrow. The fire's still lit."
    );
    // R54: the old CTA wording is gone everywhere, the hidden (inert) chrome bar included.
    expect(screen.getAllByText(/start your project/i)).toHaveLength(3);
    expect(screen.queryByText(/start your plan/i)).toBeNull();
  });

  it('should tab from the badge through the hero CTAs and each section\'s tiles to the close CTAs', () => {
    const { container } = render(<LandingTour />);
    const [, hero, ...rest] = Array.from(container.querySelector('main')!.children) as HTMLElement[];
    const features = rest.slice(0, SECTIONS.length);
    const close = rest[SECTIONS.length];

    const expected = [
      within(hero).getByRole('link', { name: 'New · My day, Focus mode and Search ↗' }),
      within(hero).getByRole('link', { name: 'Start your project' }),
      within(hero).getByRole('link', { name: 'Sign in' }),
      within(hero).getByRole('link', { name: 'Try it free, no account' }),
      ...SECTIONS.flatMap(({ tiles }, i) =>
        tiles.map((label) => within(features[i]).getByRole('link', { name: `${label} Try it` }))
      ),
      within(close).getByRole('link', { name: 'Start your project' }),
      within(close).getByRole('link', { name: 'Sign in' }),
      within(close).getByRole('link', { name: 'Try it free, no account' }),
    ];

    // Headings are never tab stops; only links and buttons are.
    const stops = tabStops(container.querySelector('main')!);
    expect(stops).toHaveLength(expected.length);
    stops.forEach((stop, i) => expect(stop).toBe(expected[i]));
  });
});
