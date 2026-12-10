import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

let pathname = '/board';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

const board = vi.hoisted(() => ({ getBoard: vi.fn(), saveBoard: vi.fn(), deleteBoard: vi.fn() }));
vi.mock('@/api/board', () => board);

import BoardButton from './BoardButton';

/**
 * The board item (FS-3YT0H R4, R27, R28): the top bar's way to `/board`. A
 * plain icon and its word, marked on `/board`, and never a preview.
 */
describe('BoardButton', () => {
  it.each([
    ['/board', 'page'],
    ['/plan/abc', null],
    ['/', null],
  ])('should link /board as "Drawing board" with a plain Shapes icon on %s', (route, current) => {
    pathname = route;
    render(<BoardButton />);

    const link = screen.getByRole('link', { name: 'Drawing board' });
    expect(link.getAttribute('href')).toBe('/board');
    expect(link.getAttribute('aria-current')).toBe(current);

    const icon = link.querySelector('svg.lucide-shapes');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.getAttribute('stroke-width')).toBe('1.5');
    expect(link.querySelector('img, picture, canvas')).toBeNull();
  });

  it('should make no request and touch no storage, on /board or anywhere else', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    for (const route of ['/board', '/plan/abc']) {
      pathname = route;
      render(<BoardButton />);
    }

    expect(board.getBoard).not.toHaveBeenCalled();
    expect(board.saveBoard).not.toHaveBeenCalled();
    expect(board.deleteBoard).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});
