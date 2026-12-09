import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { api, item, renderTodo } from '@/test/todoHarness';

/**
 * The plan's Settings shift, for the owner and for a member (FS-12ZMF R28,
 * R31). Which one the viewer is comes from `relation` on getPlan, never from
 * comparing user ids. Sharing is shown to the owner and to a member as a list
 * only; when the relation is not known, it is hidden.
 */

const { getPlan, listPlanMembers } = api;

const people = [
  { id: 'u-1', name: 'Kranti', email: 'kranti@example.com', relation: 'owner', since: '2026-10-01T00:00:00Z' },
  { id: 'u-2', name: 'Nick', email: 'nick@example.com', relation: 'member', since: '2026-10-02T00:00:00Z' },
];

async function openSettingsAs(relation: 'owner' | 'member') {
  getPlan.mockResolvedValue({ id: 'plan-1', dailyReset: false, relation });
  await renderTodo([item('P0')], { props: { enableTypeFilter: false } });
  fireEvent.click(screen.getByTitle('Settings'));
  await screen.findByText('Nick');
}

beforeEach(() => {
  listPlanMembers.mockResolvedValue(people);
});

describe('Todo settings — as the owner', () => {
  it('should offer an email field and a remove control for each member', async () => {
    await openSettingsAs('owner');

    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Nick' })).toBeInTheDocument();
  });
});

describe('Todo settings — as a member', () => {
  it('should show who is on the plan with no controls', async () => {
    await openSettingsAs('member');

    expect(screen.getByText('owner')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });
});

describe('Todo settings — relation not known', () => {
  async function openSettingsWithPlan(plan: () => Promise<unknown>) {
    getPlan.mockReturnValue(plan());
    await renderTodo([item('P0')], { props: { enableTypeFilter: false } });
    fireEvent.click(screen.getByTitle('Settings'));
    await screen.findByRole('button', { name: /view archived tasks/i });
  }

  // A factory, so the rejection is made inside its test and not at collect time.
  it('should hide Sharing when getPlan fails', async () => {
    await openSettingsWithPlan(() => Promise.reject(new Error('boom')));

    expect(screen.queryByRole('textbox', { name: /email/i })).not.toBeInTheDocument();
  });
});
