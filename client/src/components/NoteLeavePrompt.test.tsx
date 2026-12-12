import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

let features: Record<string, boolean> = {};
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({ can: (feature: string) => features[feature] === true }),
}));

import NoteLeavePrompt from './NoteLeavePrompt';

/**
 * The leave prompt's Summarize with AI is gated on note_summaries
 * (FS-Y3QMN R33): a role without it sees Summarize disabled with the
 * members-only line, focus opens on Write a summary, and the line's link is
 * inside the focus trap.
 */

const onSummarize = vi.fn();
const renderPrompt = () =>
  render(
    <NoteLeavePrompt
      summarizing={false}
      problem={null}
      onSummarize={onSummarize}
      onWrite={vi.fn()}
      onLeave={vi.fn()}
      onStay={vi.fn()}
    />
  );

beforeEach(() => {
  onSummarize.mockReset();
});

describe('NoteLeavePrompt for a role without note_summaries', () => {
  beforeEach(() => {
    features = {};
  });

  it('should disable Summarize with the members-only line, and never summarize', async () => {
    const user = userEvent.setup();
    renderPrompt();

    const summarize = screen.getByRole('button', { name: 'Summarize with AI' });
    expect(summarize).toBeDisabled();
    expect(screen.getByText(/Members only ·/)).toHaveTextContent('Members only · sign up free');
    await user.click(summarize);

    expect(onSummarize).not.toHaveBeenCalled();
  });

  it('should open with focus on Write a summary, and let Tab reach the sign-up link', async () => {
    const user = userEvent.setup();
    renderPrompt();

    expect(screen.getByRole('button', { name: 'Write a summary' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Leave anyway' })).toHaveFocus();
    await user.tab();

    expect(screen.getByRole('link', { name: 'sign up free' })).toHaveFocus();
  });
});

describe('NoteLeavePrompt for a member', () => {
  beforeEach(() => {
    features = { note_summaries: true };
  });

  it('should open with focus on Summarize with AI, and summarize on click, with no line', async () => {
    const user = userEvent.setup();
    renderPrompt();

    const summarize = screen.getByRole('button', { name: 'Summarize with AI' });
    expect(summarize).toHaveFocus();
    expect(screen.queryByText(/Members only/)).toBeNull();
    await user.click(summarize);

    expect(onSummarize).toHaveBeenCalledTimes(1);
  });
});
