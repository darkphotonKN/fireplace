import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor, fireEvent } from '@testing-library/react';

/**
 * FS-12ZMF R26, R27: My Plans lists shared plans beside owned ones, marks the
 * shared ones, and offers delete only on plans the caller owns.
 */

const listPlans = vi.fn();
const deletePlan = vi.fn();

vi.mock('@/api/plans', () => ({
  listPlans: (...a: unknown[]) => listPlans(...a),
  searchPlans: vi.fn(),
  deletePlan: (...a: unknown[]) => deletePlan(...a),
}));
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: 'light' }) }));
const MEMBER = { plan_create: true, plan_delete: true };
let features: Record<string, boolean> = MEMBER;
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import MyPlans from './page';
import { recordLastOpenedPlan } from '@/lib/lastOpenedPlan';

beforeEach(() => {
  features = MEMBER;
  deletePlan.mockReset().mockResolvedValue(undefined);
});

/** The card wrapper around a plan's link: where its delete control lives. */
const cardOf = (name: RegExp) =>
  screen.getByRole('link', { name }).parentElement as HTMLElement;

describe('My Plans', () => {
  beforeEach(() => {
    listPlans.mockReset().mockResolvedValue([
      { id: 'theirs', name: 'Their kitchen', planType: 'project', relation: 'member' },
      { id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' },
    ]);
  });

  it('should mark a shared plan and leave an owned plan unmarked', async () => {
    render(<MyPlans />);
    await screen.findByRole('link', { name: /their kitchen/i });

    expect(within(cardOf(/their kitchen/i)).getByText('shared')).toBeInTheDocument();
    expect(within(cardOf(/my garden/i)).queryByText('shared')).toBeNull();
  });

  it("should link an owned plan's card to its details page, and offer a member none", async () => {
    render(<MyPlans />);
    await screen.findByRole('link', { name: /their kitchen/i });

    expect(
      within(cardOf(/my garden/i)).getByRole('link', { name: 'Edit plan details' }),
    ).toHaveAttribute('href', '/myplans/mine');
    expect(
      within(cardOf(/their kitchen/i)).queryByRole('link', { name: 'Edit plan details' }),
    ).toBeNull();
  });

  it('should offer delete on an owned plan only (R27)', async () => {
    render(<MyPlans />);
    await screen.findByRole('link', { name: /their kitchen/i });

    expect(
      within(cardOf(/their kitchen/i)).queryByRole('button', { name: 'Delete plan' }),
    ).toBeNull();
    expect(
      within(cardOf(/my garden/i)).getByRole('button', { name: 'Delete plan' }),
    ).toBeInTheDocument();
  });

  it('should delete an owned plan after the confirmation, for a member', async () => {
    render(<MyPlans />);
    await screen.findByRole('link', { name: /my garden/i });
    expect(within(cardOf(/my garden/i)).queryByText(/Members only/)).toBeNull();

    fireEvent.click(within(cardOf(/my garden/i)).getByRole('button', { name: 'Delete plan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(deletePlan).toHaveBeenCalledWith('mine'));
  });

  /** FS-Y3QMN D16, R43: a guest can't delete its one plan. */
  it('should show delete disabled with the members-only line, and never delete, without plan_delete', async () => {
    features = { plan_create: true };
    render(<MyPlans />);
    await screen.findByRole('link', { name: /my garden/i });

    const card = cardOf(/my garden/i);
    const del = within(card).getByRole('button', { name: 'Delete plan' });
    expect(del).toBeDisabled();
    expect(within(card).getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
    // The line names what is members-only, and the control points at it.
    expect(del).toHaveAccessibleDescription('Deleting a plan: Members only · sign up free');

    fireEvent.click(del);
    expect(screen.queryByText(/Are you sure you want to delete/)).toBeNull();
    expect(deletePlan).not.toHaveBeenCalled();
    // A plan's member still gets no control, and so no line.
    expect(within(cardOf(/their kitchen/i)).queryByText(/Members only/)).toBeNull();
  });
});

/**
 * FS-QMRB1 R34, R35: Customize layout opens the last-opened plan in edit mode.
 * Which plan that is (recorded, else latest-updated) is pinned in
 * lastOpenedPlan.test.ts; here, that the page links there and only when it can.
 */
describe('My Plans: Customize layout', () => {
  beforeEach(() => {
    window.localStorage.clear();
    listPlans.mockReset().mockResolvedValue([
      { id: 'older', name: 'Older', updatedAt: '2026-01-01T00:00:00Z', relation: 'owner' },
      { id: 'newer', name: 'Newer', updatedAt: '2026-02-01T00:00:00Z', relation: 'owner' },
    ]);
  });

  it('should link to the last-opened plan in edit mode', async () => {
    recordLastOpenedPlan('older');
    render(<MyPlans />);

    expect(await screen.findByRole('link', { name: 'Customize layout' })).toHaveAttribute(
      'href',
      '/plan/older?edit=1',
    );
  });

  it('should show no link while the list loads, with no plans, or after the list fails', async () => {
    listPlans.mockReturnValue(new Promise(() => {}));
    const loading = render(<MyPlans />);
    expect(screen.queryByRole('link', { name: 'Customize layout' })).toBeNull();
    loading.unmount();

    listPlans.mockResolvedValue([]);
    const empty = render(<MyPlans />);
    await screen.findByText(/no plans found/i);
    expect(screen.queryByRole('link', { name: 'Customize layout' })).toBeNull();
    empty.unmount();

    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    listPlans.mockRejectedValue(new Error('down'));
    render(<MyPlans />);
    await screen.findByText('Failed to load plans');
    expect(screen.queryByRole('link', { name: 'Customize layout' })).toBeNull();
    quiet.mockRestore();
  });
});

/**
 * FS-Y3QMN R33: without plan_create, both ways to /create-plan (the button
 * by the search and the empty state's) stay in place, aren't clickable, and
 * are described by the "Members only · sign up free" popup.
 */
describe('My Plans: New plan for a role without plan_create', () => {
  beforeEach(() => {
    features = {};
  });

  it.each([
    ['with plans', [{ id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' }], ['+ New Plan']],
    ['with none', [], ['+ New Plan', 'Create New Plan']],
  ])('should show the buttons, not clickable, with the members-only popup and no link to /create-plan, %s', async (_, list, names) => {
    listPlans.mockReset().mockResolvedValue(list);
    const { container } = render(<MyPlans />);

    await waitFor(() => expect(screen.queryByText('Loading plans...')).toBeNull());
    expect(container.querySelector('a[href="/create-plan"]')).toBeNull();
    for (const name of names) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).toHaveAccessibleDescription('Members only · sign up free');
      expect(button).not.toHaveAttribute('href');
    }
  });
});

/** With plan_create (a member), both ways to /create-plan stay, with no line. */
describe('My Plans: New plan for a member', () => {
  it.each([
    ['with plans', [{ id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' }], ['+ New Plan']],
    ['with none', [], ['+ New Plan', 'Create New Plan']],
  ])('should link to /create-plan and show no members-only line, %s', async (_, list, links) => {
    listPlans.mockReset().mockResolvedValue(list);
    render(<MyPlans />);

    await waitFor(() => expect(screen.queryByText('Loading plans...')).toBeNull());
    for (const name of links) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', '/create-plan');
    }
    expect(screen.queryByText(/Members only/)).toBeNull();
  });
});
