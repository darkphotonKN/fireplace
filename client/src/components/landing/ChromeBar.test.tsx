import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import { mockMatchMedia } from '@/test/motion';

vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'dark', toggleTheme: vi.fn() }),
}));

import ChromeBar from './ChromeBar';

async function scrollTo(y: number) {
  window.scrollY = y;
  await act(async () => {
    window.dispatchEvent(new Event('scroll'));
  });
}

describe('ChromeBar', () => {
  beforeEach(() => {
    mockMatchMedia({ wide: true });
    window.scrollY = 0;
  });

  it('should stay out of the way over the hero', () => {
    render(<ChromeBar />);

    const bar = screen.getByTestId('landing-chrome');
    expect(bar).toHaveAttribute('inert');
  });

  it('should appear and become interactive once the hero is scrolled past', async () => {
    render(<ChromeBar />);

    await scrollTo(window.innerHeight);

    await waitFor(() => expect(screen.getByTestId('landing-chrome')).not.toHaveAttribute('inert'));
  });

  it('should offer "Start your project" to sign-up beside "Sign in"', () => {
    render(<ChromeBar />);

    expect(screen.getByRole('link', { name: 'Start your project' })).toHaveAttribute('href', '/auth?tab=signup');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/auth');
  });
});
