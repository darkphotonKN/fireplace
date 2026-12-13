import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * The focus prompt's start action for a role without plan_create (FS-Y3QMN
 * R33): Start this plan is disabled with the members-only line, and a press
 * never reaches `/create-plan`.
 */

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { name: 'Sam' } }) }));
let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import FocusPrompt from './FocusPrompt';

const fillIn = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: /Project/ }));
  await user.type(screen.getByRole('textbox'), 'a garden');
};

beforeEach(() => {
  push.mockReset();
});

describe('FocusPrompt — Start this plan', () => {
  it('should start the plan for a role with plan_create', async () => {
    features = { plan_create: true };
    const user = userEvent.setup();
    render(<FocusPrompt onSkip={() => {}} />);

    await fillIn(user);
    await user.click(screen.getByRole('button', { name: 'Start this plan' }));

    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/create-plan\?/));
    expect(screen.queryByText(/Members only/)).toBeNull();
  });

  it('should show Start this plan, not clickable, with the members-only popup, and go nowhere, without plan_create', async () => {
    features = {};
    const user = userEvent.setup();
    render(<FocusPrompt onSkip={() => {}} />);

    await fillIn(user);
    const start = screen.getByRole('button', { name: 'Start this plan' });
    expect(start).toHaveAttribute('aria-disabled', 'true');
    expect(start).toHaveAccessibleDescription('Members only · sign up free');
    await user.click(start);

    expect(push).not.toHaveBeenCalled();
  });
});
