import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { api, item } from '@/test/todoHarness';
import Todo from './Todo';

/**
 * FS-02JBZ R91: the daily scope is retired. The legacy /plans/[planId] route
 * renders a bare <Todo />; it shows the long-term list and never fetches daily.
 */

const { fetchChecklist } = api;

// Served by scope, so a daily fetch would surface "Inbox zero".
beforeEach(() => {
  fetchChecklist.mockImplementation(async (_p, scope) =>
    scope === 'longterm'
      ? [item('L1', { description: 'Ship the beta' })]
      : [item('D1', { scope: 'daily', description: 'Inbox zero' })]
  );
});

describe('Todo on the legacy route (no fixedTaskType)', () => {
  it('should show the long-term list', async () => {
    render(<Todo />);

    expect(await screen.findByText('Ship the beta')).toBeTruthy();
    expect(screen.queryByText('Inbox zero')).toBeNull();
    const scopes = fetchChecklist.mock.calls.map((c) => c[1]);
    expect(scopes).not.toContain('daily');
  });
});
