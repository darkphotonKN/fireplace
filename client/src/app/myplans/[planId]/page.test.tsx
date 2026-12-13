import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/client';

/**
 * A plan's details page: the owner edits its name, focus and description, a
 * member reads them. Only changed fields are sent, and neither the name nor
 * the focus can be emptied.
 */

const getPlan = vi.fn();
const updatePlan = vi.fn();

vi.mock('@/api/plans', () => ({
  getPlan: (...a: unknown[]) => getPlan(...a),
  updatePlan: (...a: unknown[]) => updatePlan(...a),
}));
vi.mock('next/navigation', () => ({ useParams: () => ({ planId: 'plan-1' }) }));

import PlanDetailsPage from './page';

const owned = {
  id: 'plan-1',
  name: 'Interview Roundoff',
  focus: 'Get interview-ready',
  description: 'Go and systems prep',
  relation: 'owner',
};

describe('Plan details', () => {
  beforeEach(() => {
    getPlan.mockReset().mockResolvedValue(owned);
    updatePlan.mockReset().mockImplementation((_id: string, body: object) =>
      Promise.resolve({ ...owned, ...body }),
    );
  });

  it("should show the plan's name, focus and description", async () => {
    render(<PlanDetailsPage />);

    expect(await screen.findByRole('heading', { name: 'Interview Roundoff' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Interview Roundoff');
    expect(screen.getByLabelText('Focus')).toHaveValue('Get interview-ready');
    expect(screen.getByLabelText('Description')).toHaveValue('Go and systems prep');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('should send only the changed field, trimmed, and say it saved', async () => {
    const user = userEvent.setup();
    render(<PlanDetailsPage />);
    const focus = await screen.findByLabelText('Focus');

    await user.clear(focus);
    await user.type(focus, '  Land a senior Go role  ');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(updatePlan).toHaveBeenCalledWith('plan-1', { focus: 'Land a senior Go role' });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('should rename the plan and show the new name in the heading once saved', async () => {
    const user = userEvent.setup();
    render(<PlanDetailsPage />);
    const name = await screen.findByLabelText('Name');

    await user.clear(name);
    await user.type(name, ' Go Interview Prep ');
    expect(screen.getByRole('heading', { name: 'Interview Roundoff' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(updatePlan).toHaveBeenCalledWith('plan-1', { name: 'Go Interview Prep' });
    expect(await screen.findByRole('heading', { name: 'Go Interview Prep' })).toBeInTheDocument();
  });

  it('should not save an empty name', async () => {
    const user = userEvent.setup();
    render(<PlanDetailsPage />);
    const name = await screen.findByLabelText('Name');

    await user.clear(name);

    expect(screen.getByText('A plan needs a name.')).toBeInTheDocument();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('should not save an empty focus', async () => {
    const user = userEvent.setup();
    render(<PlanDetailsPage />);
    const focus = await screen.findByLabelText('Focus');

    await user.clear(focus);

    expect(screen.getByText('A plan needs a focus.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('should keep the edits and say so when a save fails', async () => {
    updatePlan.mockRejectedValue(new ApiError(undefined, 500));
    const user = userEvent.setup();
    render(<PlanDetailsPage />);
    const description = await screen.findByLabelText('Description');

    await user.type(description, ' and more');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByText(/Couldn't save/)).toBeInTheDocument();
    expect(description).toHaveValue('Go and systems prep and more');
  });

  it('should show a member the fields read-only, with no Save', async () => {
    getPlan.mockResolvedValue({ ...owned, relation: 'member' });
    render(<PlanDetailsPage />);

    expect(await screen.findByLabelText('Name')).toBeDisabled();
    expect(screen.getByLabelText('Focus')).toBeDisabled();
    expect(screen.getByLabelText('Description')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    expect(screen.getByText("Only the plan's owner can change these.")).toBeInTheDocument();
  });

  it("should say the plan isn't here on a 404", async () => {
    getPlan.mockRejectedValue(new ApiError(undefined, 404));
    render(<PlanDetailsPage />);

    expect(await screen.findByRole('heading', { name: "This plan isn't here" })).toBeInTheDocument();
  });
});
