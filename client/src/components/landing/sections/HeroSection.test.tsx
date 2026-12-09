import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { mockMatchMedia, mockIntersectionObserver } from '@/test/motion';
import userEvent from '@testing-library/user-event';
import HeroSection from './HeroSection';

describe('HeroSection', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    mockIntersectionObserver();
  });

  it('should point its CTAs at the unchanged auth targets', () => {
    render(<HeroSection />);

    expect(screen.getByRole('link', { name: /start your plan/i })).toHaveAttribute(
      'href',
      '/auth?tab=signup'
    );
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/auth');
  });

  it('should link the badge, verbatim, to the Today tile and tab from it to the two CTAs', async () => {
    const user = userEvent.setup();
    render(<HeroSection />);

    const badge = screen.getByRole('link', { name: 'New · Day plan with AI moves ↗' });
    expect(badge).toHaveAttribute('href', '#today');

    await user.tab();
    expect(badge).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Start your plan' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveFocus();
  });
});
