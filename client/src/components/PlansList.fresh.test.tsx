import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

/**
 * The shell's plan list outlives every page, so it must follow the user's own
 * changes to their plans. It once fetched exactly once per shell: a plan
 * created afterwards was on My Plans but missing from the panel until a full
 * reload, and a deleted one stayed.
 *
 * Driven through the real `@/api/plans` over a stubbed HTTP client, so the
 * seam under test is the one a page actually crosses.
 */

const api = vi.hoisted(() => ({
  GET: vi.fn(),
  POST: vi.fn(),
  PATCH: vi.fn(),
  DELETE: vi.fn(),
}));

vi.mock('@/api/client', () => ({
  api,
  apiErrorFrom: (_error: unknown, status: number) =>
    new Error(`request failed with ${status}`),
  ApiError: class ApiError extends Error {},
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));

import PlansPanel from './PlansPanel';
import { PlansListProvider } from './PlansList';
import { createPlan, deletePlan, updatePlan } from '@/api/plans';

const ok = (data: unknown) => ({ data, error: undefined, response: { status: 200 } });

const old = { id: 'a', name: 'Old plan', planType: 'project' };
const added = { id: 'b', name: 'Fresh plan', planType: 'project' };

function renderPanel() {
  render(
    <PlansListProvider>
      <PlansPanel />
    </PlansListProvider>,
  );
}

describe('PlansListProvider freshness', () => {
  beforeEach(() => {
    for (const verb of Object.values(api)) verb.mockReset();
    api.GET.mockResolvedValue(ok([old]));
  });

  it('should show a plan created after the list loaded', async () => {
    renderPanel();
    await screen.findByRole('link', { name: /Old plan/ });

    api.POST.mockResolvedValue(ok(added));
    api.GET.mockResolvedValue(ok([added, old]));
    await createPlan({ name: 'Fresh plan', focus: '', description: '', planType: 'project' });

    expect(await screen.findByRole('link', { name: /Fresh plan/ })).toBeInTheDocument();
  });

  it('should drop a plan deleted after the list loaded', async () => {
    renderPanel();
    await screen.findByRole('link', { name: /Old plan/ });

    api.DELETE.mockResolvedValue(ok(undefined));
    api.GET.mockResolvedValue(ok([]));
    await deletePlan('a');

    await waitFor(() => expect(screen.queryByRole('link', { name: /Old plan/ })).toBeNull());
  });

  it('should show a rename made after the list loaded', async () => {
    renderPanel();
    await screen.findByRole('link', { name: /Old plan/ });

    api.PATCH.mockResolvedValue(ok({ ...old, name: 'Renamed plan' }));
    api.GET.mockResolvedValue(ok([{ ...old, name: 'Renamed plan' }]));
    await updatePlan('a', { name: 'Renamed plan' });

    expect(await screen.findByRole('link', { name: /Renamed plan/ })).toBeInTheDocument();
  });

  it('should not fetch on a change before any panel has shown', async () => {
    render(<PlansListProvider>closed drawer</PlansListProvider>);

    api.POST.mockResolvedValue(ok(added));
    await createPlan({ name: 'Fresh plan', focus: '', description: '', planType: 'project' });

    expect(api.GET).not.toHaveBeenCalled();
  });
});
