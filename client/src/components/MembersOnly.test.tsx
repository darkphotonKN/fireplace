import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import MembersOnly, { MembersOnlyHover, MembersOnlyLine } from './MembersOnly';

/**
 * The members-only line (FS-Y3QMN R33, D13): what a control off for the
 * caller's role shows instead of, or beside, itself. Slices 6–10 reuse it.
 */
beforeEach(() => {
  features = { plan_sharing: true };
});

const expectTheLine = () => {
  expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
  expect(screen.getByRole('link', { name: 'sign up free' })).toHaveAttribute('href', '/auth?tab=signup');
};

describe('MembersOnly', () => {
  it('should render the control alone when the role has the feature', () => {
    render(<MembersOnly feature="plan_sharing"><button>Share</button></MembersOnly>);

    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();
    expect(screen.queryByText(/Members only/)).toBeNull();
  });

  it('should show the line in place of the control when the role lacks the feature', () => {
    features = {};
    render(<MembersOnly feature="plan_sharing"><button>Share</button></MembersOnly>);

    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expectTheLine();
  });

  it('should hand a render child whether it is allowed, and add the line when it is not', () => {
    features = {};
    render(
      <MembersOnly feature="plan_sharing">
        {(allowed) => <button disabled={!allowed}>Share</button>}
      </MembersOnly>,
    );

    expect(screen.getByRole('button', { name: 'Share' })).toBeDisabled();
    expectTheLine();
  });
});

describe('MembersOnlyLine', () => {
  it('should say Members only and link sign up free to the sign-up tab', () => {
    render(<MembersOnlyLine />);
    expectTheLine();
  });
});

describe('MembersOnlyHover', () => {
  const control = (allowed: boolean, hintId?: string) =>
    allowed ? (
      <a href="/create-plan">New plan</a>
    ) : (
      <button type="button" aria-disabled="true" aria-describedby={hintId}>
        New plan
      </button>
    );

  it('should render the allowed control alone when the role has the feature', () => {
    features = { plan_create: true };
    render(<MembersOnlyHover feature="plan_create">{control}</MembersOnlyHover>);

    expect(screen.getByRole('link', { name: 'New plan' })).toHaveAttribute('href', '/create-plan');
    expect(screen.queryByText(/Members only/)).toBeNull();
  });

  it('should keep the control in place, not clickable, described by the members-only popup', () => {
    features = {};
    render(<MembersOnlyHover feature="plan_create">{control}</MembersOnlyHover>);

    const button = screen.getByRole('button', { name: 'New plan' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('link', { name: 'New plan' })).toBeNull();
    expect(button).toHaveAccessibleDescription('Members only · sign up free');
    expectTheLine();
  });
});
