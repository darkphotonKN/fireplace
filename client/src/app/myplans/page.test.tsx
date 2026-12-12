import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';

/**
 * FS-12ZMF R26, R27: My Plans lists shared plans beside owned ones, marks the
 * shared ones, and offers delete only on plans the caller owns.
 */

const listPlans = vi.fn();

vi.mock('@/api/plans', () => ({
  listPlans: (...a: unknown[]) => listPlans(...a),
  searchPlans: vi.fn(),
  deletePlan: vi.fn(),
}));
vi.mock('@/context/ThemeContext', () => ({ useTheme: () => ({ theme: 'light' }) }));

import MyPlans from './page';
import { recordLastOpenedPlan } from '@/lib/lastOpenedPlan';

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
