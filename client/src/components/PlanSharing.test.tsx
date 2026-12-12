import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/client';
import type { PlanMember } from '@/api/plans';

/**
 * The Sharing section of a plan's Settings (FS-12ZMF R28–R30). The owner adds
 * people by email and can remove them; a member sees who they're working with
 * and nothing to press. The list only changes once the server has answered.
 */

const listPlanMembers = vi.fn();
const addPlanMember = vi.fn();
const removePlanMember = vi.fn();
vi.mock('@/api/plans', () => ({
  listPlanMembers: (...a: unknown[]) => listPlanMembers(...a),
  addPlanMember: (...a: unknown[]) => addPlanMember(...a),
  removePlanMember: (...a: unknown[]) => removePlanMember(...a),
}));

let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import PlanSharing from './PlanSharing';

const person = (
  id: string,
  name: string,
  relation: PlanMember['relation'] = 'member',
): PlanMember => ({
  id,
  name,
  email: `${name.toLowerCase()}@example.com`,
  relation,
  since: '2026-10-01T00:00:00Z',
});

const kranti = person('u-1', 'Kranti', 'owner');
const nick = person('u-2', 'Nick');
const sam = person('u-3', 'Sam');

const refusal = (status: number, code?: string) =>
  new ApiError(code ? { code } as never : undefined, status);

/** The people list, read row by row in the order it is drawn. */
const rows = () => within(screen.getByRole('list', { name: /people on this plan/i })).getAllByRole('listitem');

beforeEach(() => {
  features = { plan_sharing: true };
  listPlanMembers.mockReset().mockResolvedValue([kranti, nick]);
  addPlanMember.mockReset();
  removePlanMember.mockReset();
});

describe('PlanSharing — as a member', () => {
  it('should list the people with the owner marked and offer no controls', async () => {
    render(<PlanSharing planId="plan-1" relation="member" />);

    await screen.findByText('Nick');
    expect(listPlanMembers).toHaveBeenCalledWith('plan-1');
    expect(within(rows()[0]).getByText('Kranti')).toBeInTheDocument();
    expect(within(rows()[0]).getByText(/owner/i)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
  });
});

describe('PlanSharing — as the owner', () => {
  it('should offer an email field and Remove on member rows only, owner first', async () => {
    render(<PlanSharing planId="plan-1" relation="owner" />);

    await screen.findByText('Nick');
    expect(screen.getByRole('textbox', { name: /email/i })).toBeInTheDocument();
    const [first, second] = rows();
    expect(within(first).getByText('Kranti')).toBeInTheDocument();
    expect(within(first).getByText('kranti@example.com')).toBeInTheDocument();
    expect(within(first).queryByRole('button', { name: /remove/i })).not.toBeInTheDocument();
    expect(within(second).getByText('nick@example.com')).toBeInTheDocument();
    expect(within(second).getByRole('button', { name: 'Remove Nick' })).toBeInTheDocument();
  });

  it('should show the new person and clear the field once the add succeeds', async () => {
    addPlanMember.mockResolvedValue(sam);
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    const field = screen.getByRole('textbox', { name: /email/i });
    await userEvent.type(field, '  sam@example.com ');
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }));

    await screen.findByText('Sam');
    expect(addPlanMember).toHaveBeenCalledWith('plan-1', 'sam@example.com');
    expect(rows().map((r) => within(r).getByText(/^(Kranti|Nick|Sam)$/).textContent)).toEqual([
      'Kranti',
      'Nick',
      'Sam',
    ]);
    expect(field).toHaveValue('');
  });

  it.each([
    ['the add is refused', refusal(400, 'NO_ACCOUNT_FOR_EMAIL')],
    ['the call never reaches the server', new TypeError('Failed to fetch')],
  ])('should keep the typed email and the list when %s', async (_how, err) => {
    addPlanMember.mockRejectedValue(err);
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    const field = screen.getByRole('textbox', { name: /email/i });
    await userEvent.type(field, 'who@example.com');
    await userEvent.click(screen.getByRole('button', { name: /^add$/i }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(field).toHaveValue('who@example.com');
    expect(rows()).toHaveLength(2);
  });

  it('should drop the row once the remove succeeds', async () => {
    removePlanMember.mockResolvedValue(undefined);
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    await userEvent.click(screen.getByRole('button', { name: 'Remove Nick' }));

    await waitFor(() => expect(screen.queryByText('Nick')).not.toBeInTheDocument());
    expect(removePlanMember).toHaveBeenCalledWith('plan-1', 'u-2');
    expect(rows()).toHaveLength(1);
  });

  it('should not drop the row before the server has answered', async () => {
    removePlanMember.mockReturnValue(new Promise(() => {}));
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    await userEvent.click(screen.getByRole('button', { name: 'Remove Nick' }));

    expect(screen.getByText('Nick')).toBeInTheDocument();
  });

  it('should keep the row and show the error when the remove fails', async () => {
    removePlanMember.mockRejectedValue(refusal(503, 'SERVICE_UNAVAILABLE'));
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    await userEvent.click(screen.getByRole('button', { name: 'Remove Nick' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByText('Nick')).toBeInTheDocument();
  });
});

/**
 * FS-Y3QMN R33, §Edge States "Policy file turns a feature off for members":
 * without plan_sharing the owner still sees who's on the plan, but Add and
 * Remove are disabled with the members-only line and never call.
 */
describe('PlanSharing — as the owner, without plan_sharing', () => {
  it('should disable adding and removing, show the line, and make no call', async () => {
    features = {};
    render(<PlanSharing planId="plan-1" relation="owner" />);
    await screen.findByText('Nick');

    const field = screen.getByRole('textbox', { name: /email/i });
    expect(field).toBeDisabled();
    expect(screen.getByRole('button', { name: /^add$/i })).toBeDisabled();
    const remove = screen.getByRole('button', { name: 'Remove Nick' });
    expect(remove).toBeDisabled();
    await userEvent.click(remove);

    expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
    expect(addPlanMember).not.toHaveBeenCalled();
    expect(removePlanMember).not.toHaveBeenCalled();
  });
});

describe('PlanSharing — loading the people', () => {
  it('should say so when the list cannot be loaded', async () => {
    listPlanMembers.mockRejectedValue(refusal(503, 'SERVICE_UNAVAILABLE'));
    render(<PlanSharing planId="plan-1" relation="owner" />);

    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
