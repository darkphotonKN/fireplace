import { describe, it, expect, beforeEach } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  api,
  card,
  composer,
  composerState,
  echoCreate,
  item,
  renderTodo,
  typeFilter as filterTab,
} from '@/test/todoHarness';

/**
 * An empty plan invites its first milestone (FS-FSFEC R46, R47). A plan with
 * nothing in it shows "Start your first milestone" in the grid instead of a
 * lone resting bar under nothing; activating it opens the composer, the one
 * way in. A plan whose items the filter hides keeps the composer below it.
 */

const { createChecklistItem } = api;

const invitation = () =>
  screen.queryByRole('button', { name: 'Start your first milestone' });
// The resting bar, as distinct from the invitation: a button inside the bar.
const restingBar = () =>
  composerState() === 'resting'
    ? within(composer()!).queryByRole('button')
    : null;
const namingInput = () =>
  composer() &&
  (within(composer()!).queryByRole('textbox', {
    name: /^(Name a new milestone|New note)$/,
  }) as HTMLInputElement | null);
// Settled once the filter tabs are drawn, whatever the list holds.
const renderPlan = (items: unknown[] = []) => renderTodo(items, { ready: 'Notes' });

describe('Todo first-milestone invitation', () => {
  beforeEach(() => {
    createChecklistItem.mockImplementation((...a) =>
      echoCreate(...(a as Parameters<typeof echoCreate>))
    );
  });

  it('should invite the first milestone in an empty grid, with no resting bar', async () => {
    await renderPlan();

    expect(invitation()).toBeTruthy();
    expect(restingBar()).toBeNull();
    expect(screen.queryByRole('button', { name: 'New milestone' })).toBeNull();
  });

  it('should show a plan of only drawings, not invite into it as if it were empty (FS-KP5R3 R59)', async () => {
    await renderPlan([item('S', { type: 'drawing' })]);

    expect(invitation()).toBeNull();
    expect(screen.getByText('item S')).toBeInTheDocument();
    expect(restingBar()).toBeTruthy();
  });

  it('should give way to the grid once the first milestone is named, the composer filling', async () => {
    const user = userEvent.setup();
    await renderPlan();

    await user.click(invitation()!);
    await user.type(namingInput()!, 'Launch{Enter}');

    await screen.findByRole('textbox', { name: 'Add a step to Launch' });
    expect(invitation()).toBeNull();
    expect(card('new1')).toBeTruthy();
    expect(composerState()).toBe('filling');
    expect(createChecklistItem).toHaveBeenCalledTimes(1);
    expect(createChecklistItem.mock.calls[0].slice(0, 3)).toEqual([
      'Launch',
      'plan-1',
      'longterm',
    ]);

    // Esc rests on the bar now the plan has a milestone.
    await user.keyboard('{Escape}');
    expect(restingBar()).not.toBeNull();
  });

  describe('items the filter hides (R47)', () => {
    it('should invite nothing under Notes when only tasks exist, with the composer below', async () => {
      const user = userEvent.setup();
      await renderPlan([item('P0')]);
      await user.click(filterTab('Notes'));

      expect(invitation()).toBeNull();
      expect(restingBar()).not.toBeNull();
    });
  });
});
