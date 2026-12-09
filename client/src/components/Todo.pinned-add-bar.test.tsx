import { describe, it, expect } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { item, renderTodo } from '@/test/todoHarness';

/**
 * FS-0008 R13–R14: the add bar is not drawn in the archived view. The pinning
 * itself is CSS, and jsdom computes no geometry, so it is checked by hand.
 */

// Long enough that the card would run off the screen without pinning.
const LONG = Array.from({ length: 24 }, (_, i) => item(`L${i}`));

describe('Todo pinned add bar (FS-0008 R13–R14)', () => {
  it('should leave no pinned strip when the archived view is open', async () => {
    await renderTodo(LONG, { view: 'list' });
    fireEvent.click(screen.getByTitle('Settings'));
    fireEvent.click(screen.getByText('View archived tasks'));
    // The back link naming settings is the archived view's own marker.
    await screen.findByText('Back to settings');
    expect(screen.queryByRole('textbox', { name: /^New (task|note)/ })).toBeNull();
  });
});
