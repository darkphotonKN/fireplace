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

    expect(screen.getByRole('link', { name: 'Start your project' })).toHaveAttribute(
      'href',
      '/auth?tab=signup'
    );
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute('href', '/auth');
  });

  it('should offer a quiet "Try it free, no account" link to /try beside the CTAs (FS-Y3QMN R28)', () => {
    render(<HeroSection />);

    expect(screen.getByRole('link', { name: 'Try it free, no account' })).toHaveAttribute('href', '/try');
  });

  it('should link the badge, verbatim, to the Today tile and tab from it to the two CTAs', async () => {
    const user = userEvent.setup();
    render(<HeroSection />);

    const badge = screen.getByRole('link', { name: 'New · My day, Focus mode and Search ↗' });
    expect(badge).toHaveAttribute('href', '#today');

    await user.tab();
    expect(badge).toHaveFocus();

    await user.tab();
    expect(screen.getByRole('link', { name: 'Start your project' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveFocus();
  });

  it('should keep the badge text verbatim while holding "Search ↗" together on one line', () => {
    render(<HeroSection />);

    const badge = screen.getByRole('link', { name: 'New · My day, Focus mode and Search ↗' });
    expect(badge).toHaveTextContent('New · My day, Focus mode and Search ↗', { normalizeWhitespace: false });
    // At 320–375px the copy wraps; the arrow must not end up alone on line 2.
    const tail = badge.querySelector('.whitespace-nowrap');
    expect(tail).not.toBeNull();
    expect(tail!.textContent).toBe('Search ↗');
  });

  it("should speak R41's headline, subhead and scroll hint verbatim, with only \"fire\" underlined", () => {
    render(<HeroSection />);

    const h1 = screen.getByRole('heading', { level: 1 });
    // Two lines with a spoken pause between them: `<br />` adds no text.
    expect(h1).toHaveTextContent("Get the most out of today. It's cozy by the fire.", {
      normalizeWhitespace: false,
    });
    expect(h1.querySelector('br')).not.toBeNull();
    const underlined = Array.from(h1.querySelectorAll('.underline'));
    expect(underlined.map((el) => el.textContent)).toEqual(['fire']);

    expect(
      screen.getByText(
        "Learning something new, or building the project you've been dreaming about? Fireplace shows you the whole road and the next few steps on it."
      )
    ).toBeInTheDocument();
    expect(screen.getByText('How a day here goes ↓')).toBeInTheDocument();
  });
});
