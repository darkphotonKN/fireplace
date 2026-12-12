import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Profile editing for a guest (FS-Y3QMN R33): a client rule only, since no
 * gateway feature gates `updateProfile`. A guest sees the profile with every
 * field disabled and the members-only line; nothing opens, nothing saves. A
 * member edits as before.
 */

const getProfile = vi.fn();
const updateProfile = vi.fn();
vi.mock('@/services/api', () => ({
  getProfile: (...a: unknown[]) => getProfile(...a),
  updateProfile: (...a: unknown[]) => updateProfile(...a),
}));
vi.mock('@/components/ui/use-toast', () => ({ useToast: () => ({ toast: vi.fn() }) }));
let role: 'guest' | 'member' = 'member';
vi.mock('@/context/EntitlementsContext', () => ({ useEntitlements: () => ({ role }) }));

import ProfilePage from './page';

beforeEach(() => {
  getProfile.mockReset().mockResolvedValue({
    email: '',
    name: 'Guest',
    displayName: '',
    bio: '',
    createdAt: '2026-12-12T00:00:00Z',
  });
  updateProfile.mockReset();
});

describe('Profile', () => {
  it('should open a field for editing for a member', async () => {
    role = 'member';
    const user = userEvent.setup();
    render(<ProfilePage />);

    await user.click(await screen.findByRole('button', { name: 'Guest' }));

    expect(screen.getByRole('button', { name: 'Save' })).toBeInTheDocument();
    expect(screen.queryByText(/Members only/)).toBeNull();
    expect(screen.getByText(/Member since/)).toBeInTheDocument();
  });

  it('should not tell a guest it is a member since a date', async () => {
    role = 'guest';
    render(<ProfilePage />);

    await screen.findByRole('button', { name: 'Guest' });

    expect(screen.queryByText(/Member since/)).toBeNull();
  });

  it('should disable every field for a guest, with the members-only line, and save nothing', async () => {
    role = 'guest';
    const user = userEvent.setup();
    render(<ProfilePage />);

    const name = await screen.findByRole('button', { name: 'Guest' });
    expect(name).toBeDisabled();
    expect(screen.getByRole('button', { name: /How you want to be called/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Tell us about yourself/ })).toBeDisabled();
    await user.click(name);

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
    expect(updateProfile).not.toHaveBeenCalled();
  });
});
