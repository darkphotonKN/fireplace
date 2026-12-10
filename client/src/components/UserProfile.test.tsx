import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

/**
 * FS-3YT0H R5, N5: the account menu reads as "me", not as navigation. The
 * overview moved to the sidebar's Plans heading, so the menu holds Profile
 * then Sign out. R30: the control is a round initials avatar named with the
 * user's name, and the menu opens with that name as a plain line.
 */

const signOut = vi.fn();
const getProfile = vi.fn();

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ signOut }) }));
vi.mock('@/services/api', () => ({ getProfile: () => getProfile() }));

import UserProfile from './UserProfile';

beforeEach(() => {
  getProfile.mockReset().mockResolvedValue({ displayName: 'Bart Simpson', name: 'bart' });
});

describe('UserProfile — the account menu (FS-3YT0H R5, R30)', () => {
  it('should list the name as a plain line, then Profile then Sign out, and no My Plans', async () => {
    render(<UserProfile />);
    fireEvent.click(await screen.findByRole('button', { name: 'Bart Simpson' }));

    const menu = screen.getByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Profile', 'Sign out']);
    expect(items[0]).toHaveAttribute('href', '/profile');
    expect(screen.queryByRole('link', { name: /My Plans/i })).toBeNull();

    const nameLine = screen.getAllByText('Bart Simpson').find((el) => !el.closest('button'))!;
    expect(nameLine.closest('[role="menuitem"]')).toBeNull();
    expect(nameLine.compareDocumentPosition(items[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("should show the user's initials in the avatar, named with the whole name", async () => {
    render(<UserProfile />);
    const button = await screen.findByRole('button', { name: 'Bart Simpson' });
    expect(button).toHaveTextContent(/^Bart SimpsonBS$/);
  });

  it('should keep an empty avatar while the name loads', () => {
    getProfile.mockReturnValue(new Promise(() => {}));
    render(<UserProfile />);
    const button = screen.getByRole('button');
    expect(button).toHaveAccessibleName('...');
    expect(button.querySelector('[aria-hidden="true"]')).toHaveTextContent(/^$/);
  });
});
