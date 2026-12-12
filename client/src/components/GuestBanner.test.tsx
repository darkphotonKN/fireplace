import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let role: 'guest' | 'member' = 'guest';
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ role }),
}));

import GuestBanner from './GuestBanner';

/**
 * The guest banner (FS-Y3QMN R32, D13): on every signed-in page for a guest,
 * never for a member. Its one link is the way to keep the trial's work.
 */
describe('GuestBanner', () => {
  it('should tell a guest they are trying Fireplace and link Sign up free to the sign-up tab', () => {
    role = 'guest';
    const { container } = render(<GuestBanner />);

    expect(container).toHaveTextContent("You're trying Fireplace · Sign up free to keep your work");
    expect(screen.getByRole('link', { name: 'Sign up free' })).toHaveAttribute('href', '/auth?tab=signup');
  });

  it('should render nothing for a member', () => {
    role = 'member';
    const { container } = render(<GuestBanner />);

    expect(container).toBeEmptyDOMElement();
  });
});
