import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/client';

/**
 * `/create-plan` for a role without plan_create (FS-Y3QMN R33, §Edge States
 * "Guest opens /create-plan directly"): the members-only state, and no form
 * to submit. A refusal by role from the server lands in the same state, read
 * from its code (ADR-0004).
 */

const createPlan = vi.fn();
vi.mock('@/api/plans', () => ({ createPlan: (...a: unknown[]) => createPlan(...a) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/components/ui/use-toast', () => ({ toast: vi.fn() }));
let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import CreatePlan from './page';

const expectMembersOnly = () => {
  expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
  expect(screen.queryByRole('button', { name: 'Create plan' })).toBeNull();
  expect(screen.queryByRole('textbox', { name: 'Plan name' })).toBeNull();
};

beforeEach(() => {
  createPlan.mockReset();
});

describe('Create plan', () => {
  it('should show the members-only state and no form when the role lacks plan_create', () => {
    features = {};
    render(<CreatePlan />);

    expectMembersOnly();
    expect(createPlan).not.toHaveBeenCalled();
  });

  it('should create the plan with the type chosen from the tabs', async () => {
    features = { plan_create: true };
    createPlan.mockResolvedValue({ id: 'p1' });
    const user = userEvent.setup();
    render(<CreatePlan />);

    const types = screen.getByRole('group', { name: 'Plan type' });
    expect(within(types).getByRole('button', { name: 'Project' })).toHaveAttribute('aria-pressed', 'true');

    await user.type(screen.getByRole('textbox', { name: 'Plan name' }), 'Sourdough');
    await user.type(screen.getByRole('textbox', { name: 'Focus' }), 'A good crumb');
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Weekend bakes');
    await user.click(within(types).getByRole('button', { name: 'Learning' }));
    expect(within(types).getByRole('button', { name: 'Learning' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: 'Create plan' }));

    expect(createPlan).toHaveBeenCalledWith({
      name: 'Sourdough',
      focus: 'A good crumb',
      description: 'Weekend bakes',
      planType: 'learning',
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Plan created');
  });

  it('should turn to the members-only state when the server refuses by role', async () => {
    features = { plan_create: true };
    createPlan.mockRejectedValue(new ApiError({ code: 'FEATURE_NOT_IN_ROLE' } as never, 403));
    const user = userEvent.setup();
    render(<CreatePlan />);

    await user.type(screen.getByRole('textbox', { name: 'Plan name' }), 'Garden');
    await user.type(screen.getByRole('textbox', { name: 'Focus' }), 'Beds');
    await user.type(screen.getByRole('textbox', { name: 'Description' }), 'Raised beds');
    await user.click(screen.getByRole('button', { name: 'Create plan' }));

    expect(createPlan).toHaveBeenCalledTimes(1);
    expectMembersOnly();
  });
});
