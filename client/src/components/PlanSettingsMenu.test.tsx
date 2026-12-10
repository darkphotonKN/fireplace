import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * The plan's settings behind the title card's cog (FS-QMRB1 §Change: Plan
 * settings cog): Customize layout (R23) and Sharing (FS-12ZMF R28, R31), the
 * two plan-wide settings. Which Sharing the viewer gets comes from `relation`
 * on getPlan, never from comparing user ids; with no relation it is hidden.
 */

const listPlanMembers = vi.fn();
vi.mock('@/api/plans', () => ({
  listPlanMembers: (...a: unknown[]) => listPlanMembers(...a),
  addPlanMember: vi.fn(),
  removePlanMember: vi.fn(),
}));

import PlanSettingsMenu from './PlanSettingsMenu';

const people = [
  { id: 'u-1', name: 'Kranti', email: 'kranti@example.com', relation: 'owner', since: '2026-10-01T00:00:00Z' },
  { id: 'u-2', name: 'Nick', email: 'nick@example.com', relation: 'member', since: '2026-10-02T00:00:00Z' },
];

beforeEach(() => {
  listPlanMembers.mockReset().mockResolvedValue(people);
});

function renderMenu(props: Partial<Parameters<typeof PlanSettingsMenu>[0]> = {}) {
  const onCustomize = vi.fn();
  const user = userEvent.setup();
  const view = render(
    <PlanSettingsMenu
      planId="plan-1"
      relation="owner"
      canCustomize
      onCustomize={onCustomize}
      {...props}
    />,
  );
  const cog = screen.getByRole('button', { name: 'Plan settings' });
  return { user, cog, onCustomize, ...view };
}

describe('PlanSettingsMenu — the cog', () => {
  it('should keep its panel shut until the cog is pressed, and say so', async () => {
    const { user, cog } = renderMenu();

    expect(cog).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();

    await user.click(cog);

    expect(cog).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Plan settings' })).toBeInTheDocument();
  });

  it('should show the cog only on hover or focus, unless the panel is open', async () => {
    const { user, cog } = renderMenu();

    expect(cog.className).toContain('opacity-0');
    expect(cog.className).toContain('group-hover/title:opacity-100');
    expect(cog.className).toContain('focus-visible:opacity-100');
    // A device with no hover always shows it.
    expect(cog.className).toContain('[@media(hover:none)]:opacity-100');

    await user.click(cog);
    expect(cog.className).not.toContain('opacity-0');
  });

  it('should close on Escape and give focus back to the cog', async () => {
    const { user, cog } = renderMenu();
    await user.click(cog);

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();
    expect(cog).toHaveFocus();
  });

  it('should close on a press outside, and stay open for one inside', async () => {
    const { user, cog } = renderMenu();
    await user.click(cog);

    await user.click(await screen.findByText('Nick'));
    expect(screen.getByRole('dialog', { name: 'Plan settings' })).toBeInTheDocument();

    await user.click(document.body);
    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();
  });

  it('should close when the plan changes', async () => {
    const { user, cog, rerender } = renderMenu();
    await user.click(cog);

    rerender(<PlanSettingsMenu planId="plan-2" relation="owner" canCustomize onCustomize={() => {}} />);

    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();
  });
});

describe('PlanSettingsMenu — Customize layout (FS-QMRB1 R23)', () => {
  it('should turn edit mode on and shut the panel', async () => {
    const { user, cog, onCustomize } = renderMenu();
    await user.click(cog);

    await user.click(screen.getByRole('button', { name: 'Customize layout' }));

    expect(onCustomize).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog', { name: 'Plan settings' })).toBeNull();
  });

  it('should be off with its reason when it cannot be used (R17)', async () => {
    const { user, cog, onCustomize } = renderMenu({
      canCustomize: false,
      customizeHint: "Your layout couldn't load.",
    });
    await user.click(cog);

    const button = screen.getByRole('button', { name: 'Customize layout' });
    expect(button).toBeDisabled();
    expect(button.closest('[title]')).toHaveAttribute('title', "Your layout couldn't load.");
    expect(onCustomize).not.toHaveBeenCalled();
  });
});

describe('PlanSettingsMenu — Sharing (FS-12ZMF R28, R31)', () => {
  it("should offer the owner an email field and a remove control for each member", async () => {
    const { user, cog } = renderMenu({ relation: 'owner' });
    await user.click(cog);
    await screen.findByText('Nick');

    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Nick' })).toBeInTheDocument();
  });

  it('should show a member who is on the plan with no controls', async () => {
    const { user, cog } = renderMenu({ relation: 'member' });
    await user.click(cog);
    await screen.findByText('Nick');

    expect(screen.getByText('owner')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });

  it('should hide Sharing when the relation is not known', async () => {
    const { user, cog } = renderMenu({ relation: null });
    await user.click(cog);

    expect(screen.getByRole('button', { name: 'Customize layout' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Sharing' })).toBeNull();
    expect(listPlanMembers).not.toHaveBeenCalled();
  });
});
