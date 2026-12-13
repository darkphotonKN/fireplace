import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { mockMatchMedia } from '@/test/motion';

/**
 * The sidebar discovery tip, and where it is allowed to fire (FS-KSJFR R46,
 * FS-S6WVY R10–R13).
 *
 * The tip tells the user their plans live in the side panel. On a plan page that
 * is news. On `/` it stopped being news when home grew Continue cards and Your
 * other plans — pointing at a panel that duplicates what is already on screen
 * reads as an unfinished redesign, so R46 takes the tip off that one route and
 * leaves it untouched everywhere else.
 *
 * It is also not news when the panel is already open (FS-S6WVY R12), so it only
 * fires when the remembered state is hidden on arrival.
 *
 * Home no longer forces the sidebar closed (FS-KSJFR R45, superseded by
 * FS-S6WVY R10): that collapse overwrote the user's remembered choice.
 */

const toast = vi.fn();
const replace = vi.fn();
let pathname = '/';
let isAuthenticated = true;

vi.mock('@/components/ui/use-toast', () => ({ toast: (...args: unknown[]) => toast(...args) }));
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace }),
}));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ isAuthenticated }) }));
vi.mock('./Sidebar', () => ({ default: () => <div data-testid="sidebar" /> }));
vi.mock('./UserProfile', () => ({ default: () => null }));
vi.mock('./Logo', () => ({ default: () => null }));
vi.mock('./ThemeToggle', () => ({ default: () => null }));

import LayoutContent from './LayoutContent';

/**
 * The remembered choice, as the head script would have painted it on arrival.
 * The toast reads this, never the sidebar context.
 */
const arriveWithSidebar = (state: 'open' | 'hidden') => {
  localStorage.setItem('sidebar', state);
  document.documentElement.setAttribute('data-sidebar', state);
};

/** The first-timer hint is behind a 1.5s timer; let it come due. */
const letTheHintFire = () =>
  act(() => {
    vi.advanceTimersByTime(2000);
  });

beforeEach(() => {
  // These cases are the docked widths' behaviour (md and up); below md the
  // plans panel is a drawer, covered in PlansDrawer.test.tsx.
  mockMatchMedia({ wide: true });
  vi.useFakeTimers();
  toast.mockReset();
  replace.mockReset();
  localStorage.clear();
  document.documentElement.removeAttribute('data-sidebar');
  isAuthenticated = true;
  arriveWithSidebar('hidden');
});
afterEach(() => vi.useRealTimers());

describe('LayoutContent — the sidebar discovery tip (R46)', () => {
  it('should not fire on the authenticated home, even for a first-timer, and leave the flag unspent', () => {
    pathname = '/';

    render(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
    // Home must not quietly burn the one-time hint on the user's behalf.
    expect(localStorage.getItem('hasSeenSidebarHint')).toBeNull();
  });

  it('should still fire on a plan page for a first-timer', () => {
    pathname = '/plan/abc';

    render(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toMatchObject({
      title: expect.stringMatching(/side panel/i),
    });
  });

  it('should still fire the 24h reminder on a plan page', () => {
    pathname = '/plan/abc';
    localStorage.setItem('hasSeenSidebarHint', 'true');

    render(<LayoutContent>page</LayoutContent>);

    // No timer on this branch — it toasts during the effect.
    expect(toast).toHaveBeenCalledTimes(1);
  });


  it('should not fire anywhere when signed out', () => {
    pathname = '/plan/abc';
    isAuthenticated = false;

    render(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
  });
});

describe('LayoutContent — the tip only when the sidebar is hidden (FS-S6WVY R12–R13)', () => {
  it('should not fire on a plan page when the sidebar is open, and leave the first-timer flag unspent', () => {
    pathname = '/plan/abc';
    arriveWithSidebar('open');

    render(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem('hasSeenSidebarHint')).toBeNull();
  });

  it('should not fire as a reaction to hiding the sidebar on a plan page', () => {
    pathname = '/plan/abc';
    arriveWithSidebar('open');
    const { rerender } = render(<LayoutContent>page</LayoutContent>);

    arriveWithSidebar('hidden');
    rerender(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
  });
});

describe('LayoutContent — no tip below md (FS-49CQ2 R21)', () => {
  // The copy says "hover the left edge", and below md there is no edge to hover.
  beforeEach(() => mockMatchMedia({ wide: false }));

  it('should not fire on a plan page with the sidebar hidden, and leave the first-timer flag unspent', () => {
    pathname = '/plan/p1';

    render(<LayoutContent>page</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem('hasSeenSidebarHint')).toBeNull();
  });
});

describe('LayoutContent — blocked storage (FS-S6WVY R8)', () => {
  it.each(['getItem', 'setItem'] as const)(
    'should not throw on a plan page when storage %s throws',
    (method) => {
      pathname = '/plan/abc';
      arriveWithSidebar('hidden');
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error('SecurityError');
      });

      expect(() => {
        render(<LayoutContent>page</LayoutContent>);
        letTheHintFire();
      }).not.toThrow();
    },
  );
});

describe('LayoutContent — home respects the remembered choice (FS-S6WVY R10)', () => {
  it('should never write the choice while navigating between home, a plan and My Plans', () => {
    arriveWithSidebar('open');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    pathname = '/';
    const { rerender } = render(<LayoutContent>page</LayoutContent>);

    for (const next of ['/plan/abc', '/myplans', '/', '/plan/xyz', '/']) {
      pathname = next;
      rerender(<LayoutContent>page</LayoutContent>);
      letTheHintFire();
    }

    expect(setItem).not.toHaveBeenCalledWith('sidebar', expect.anything());
    expect(localStorage.getItem('sidebar')).toBe('open');
  });
});

describe('LayoutContent — the Drawing board keeps the chrome (FS-KP5R3 R19)', () => {
  it('should render /board under the top bar and beside the sidebar, outside the centred column', () => {
    pathname = '/board';

    const { getByRole, getByTestId, getByText } = render(<LayoutContent>the board</LayoutContent>);

    expect(getByRole('banner')).toBeTruthy();
    expect(getByTestId('sidebar')).toBeTruthy();
    expect(getByText('the board').closest('.max-w-7xl')).toBeNull();
  });
});

describe('LayoutContent — a plan drawing covers the sidebar (FS-KP5R3 R51)', () => {
  it('should render it edge to edge from the very top, with no top bar, no sidebar and no offset for one', () => {
    pathname = '/plan/abc/d/item-1';

    const { queryByRole, queryByTestId, getByText } = render(<LayoutContent>the drawing</LayoutContent>);

    // The page draws its own islands over the canvas instead (variant C).
    expect(queryByRole('banner')).toBeNull();
    expect(getByText('the drawing').closest('main')?.className).not.toMatch(/\bpt-16\b/);
    expect(queryByTestId('sidebar')).toBeNull();
    expect(getByText('the drawing').closest('.max-w-7xl')).toBeNull();
    expect(getByText('the drawing').closest('.fp-sidebar-offset')).toBeNull();
  });

  it('should not point a first-timer at a sidebar it covers', () => {
    pathname = '/plan/abc/d/item-1';

    render(<LayoutContent>the drawing</LayoutContent>);
    letTheHintFire();

    expect(toast).not.toHaveBeenCalled();
    expect(localStorage.getItem('hasSeenSidebarHint')).toBeNull();
  });
});

describe('LayoutContent — /try is open to a signed-out visitor (FS-Y3QMN R29)', () => {
  // The real AuthGuard is in play here: a guarded /try would send the visitor
  // to /auth, and the chrome's plan list would 401 before there is a session.
  it('should render the try page bare, with no redirect to /auth and no app chrome', () => {
    pathname = '/try';
    isAuthenticated = false;

    const { getByText, queryByRole, queryByTestId } = render(<LayoutContent>the try page</LayoutContent>);

    expect(getByText('the try page')).toBeTruthy();
    expect(replace).not.toHaveBeenCalledWith('/auth');
    expect(queryByRole('banner')).toBeNull();
    expect(queryByTestId('sidebar')).toBeNull();
  });
});
