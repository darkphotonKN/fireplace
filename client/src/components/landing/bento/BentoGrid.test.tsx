import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';
import BentoGrid from './BentoGrid';

describe('BentoGrid', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    mockIntersectionObserver();
  });

  it('should hold the five tiles in order, each a sign-up link, with TODAY carrying the hero badge anchor', () => {
    const { container } = render(<BentoGrid />);
    const names = ['Plan Try it', 'Today Try it', 'Review Try it', 'Milestones Try it', 'Calendar Try it'];
    const tiles = names.map((name) => screen.getByRole('link', { name }));

    expect(Array.from(container.querySelectorAll('[data-bento-grid] > a'))).toEqual(tiles);
    tiles.forEach((tile) => expect(tile).toHaveAttribute('href', '/auth?tab=signup'));
    expect(tiles[1]).toHaveAttribute('id', 'today');
  });
});
