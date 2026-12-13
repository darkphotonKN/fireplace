import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

vi.mock('next/navigation', () => ({ usePathname: () => '/plan/plan-1/d/item-1' }));
vi.mock('./ThemeToggle', () => ({ default: () => null }));
vi.mock('./UserProfile', () => ({ default: () => null }));

import AccountIsland, { BOARD_HINT } from './AccountIsland';

/**
 * The plan drawing's account island (variant C): the board item is still the way to `/board`
 * (FS-KP5R3 R25), and it says it is a separate canvas, since the page under it is a drawing too.
 */
describe('AccountIsland', () => {
  it('should link the board, saying it is a separate canvas from the plan drawing on screen', () => {
    render(<AccountIsland />);

    const board = screen.getByRole('link', { name: 'Drawing board' });
    expect(board).toHaveAttribute('href', '/board');
    expect(board).not.toHaveAttribute('aria-current');
    expect(board).toHaveAccessibleDescription(new RegExp(BOARD_HINT));
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  });
});
