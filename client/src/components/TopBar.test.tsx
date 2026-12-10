import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockMatchMedia } from '@/test/motion';

/**
 * The top bar at phone widths (FS-49CQ2 R16–R20): what stays reachable and
 * named once the title and the profile name go visual-only below `sm`. The
 * logo and title are brand only, and Home is the way home (FS-3YT0H R2, which
 * changes R16's "still linking home"). The layout itself (tap targets,
 * gutters) is checked in a browser (R22).
 */

let pathname = '/plan/abc';
const LONG_NAME = 'Bartholomew Montgomery-Fitzwilliam the Third';

vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, signOut: vi.fn() }),
}));
vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }),
}));
vi.mock('@/services/api', () => ({
  getProfile: () => Promise.resolve({ displayName: LONG_NAME, name: 'bart' }),
}));
vi.mock('@/components/ui/use-toast', () => ({ toast: vi.fn() }));
// The drawer's plan list; these tests only open and close it.
vi.mock('@/api/plans', () => ({
  listPlans: () =>
    Promise.resolve([{ id: 'abc', name: 'My garden', planType: 'project', relation: 'owner' }]),
}));
vi.mock('./Sidebar', () => ({ default: () => null }));
vi.mock('./Logo', () => ({ default: () => <svg data-testid="logo" /> }));
vi.mock('./AuthGuard', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import LayoutContent from './LayoutContent';

const topBar = () => screen.getByRole('banner');

/** Render the shell and let the profile's name arrive, so nothing updates after the test. */
async function shell() {
  render(<LayoutContent>page</LayoutContent>);
  await screen.findByText(LONG_NAME);
}

beforeEach(() => {
  mockMatchMedia({ wide: false });
  pathname = '/plan/abc';
});

describe('top bar — the brand is not a link (FS-3YT0H R2, R3, R7)', () => {
  it('should show the logo and title as brand only, so Tab goes from the menu button to Home', async () => {
    await shell();
    const user = userEvent.setup();

    const title = within(topBar()).getByRole('heading', { name: 'Fireplace' });
    const logo = within(topBar()).getByTestId('logo');
    expect(title.closest('a')).toBeNull();
    expect(logo.closest('a')).toBeNull();

    within(topBar()).getByRole('button', { name: /plans/i }).focus();
    await user.tab();
    expect(document.activeElement).toBe(within(topBar()).getByRole('link', { name: 'Home' }));
  });

  it('should make Home the one link to / and link no plan-shaped place', async () => {
    await shell();

    const links = within(topBar()).getAllByRole('link');
    const hrefs = links.map((link) => link.getAttribute('href'));

    expect(links.filter((link) => link.getAttribute('href') === '/')).toEqual([
      within(topBar()).getByRole('link', { name: 'Home' }),
    ]);
    expect(hrefs.filter((href) => /^\/(myplans|plan\/|calendar)/.test(href ?? ''))).toEqual([]);
  });
});

describe('top bar — the board item (FS-3YT0H R4, R6, R23)', () => {
  it('should run Home, the board item, the theme toggle, then the account, with the board item the one link to /board', async () => {
    await shell();

    const home = within(topBar()).getByRole('link', { name: 'Home' });
    const board = within(topBar()).getByRole('link', { name: 'Drawing board' });
    const theme = within(topBar()).getByRole('button', { name: /switch to (dark|light) mode/i });
    const account = within(topBar()).getByRole('button', { name: new RegExp(LONG_NAME) });

    const order = [home, board, theme, account];
    order.slice(1).forEach((next, i) => {
      expect(order[i].compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    const boardLinks = within(topBar())
      .getAllByRole('link')
      .filter((link) => link.getAttribute('href') === '/board');
    expect(boardLinks).toEqual([board]);
  });

  // jsdom can't follow a link; keep the tap, drop the navigation it would start.
  const stayOnPage = (event: Event) => event.preventDefault();
  afterEach(() => document.removeEventListener('click', stayOnPage));

  it('should close the open drawer on a tap on the board item (FS-49CQ2 R8)', async () => {
    await shell();
    document.addEventListener('click', stayOnPage);

    fireEvent.click(within(topBar()).getByRole('button', { name: /plans panel/ }));
    const drawer = screen.getByRole('complementary', { name: 'Plans panel' });
    await within(drawer).findByRole('link', { name: /My garden/ });

    fireEvent.click(within(topBar()).getByRole('link', { name: 'Drawing board' }));
    expect(screen.queryByRole('complementary', { name: 'Plans panel' })).toBeNull();
  });
});
