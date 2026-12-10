import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { chooseSidebarState, SIDEBAR_HEAD_SCRIPT } from '@/lib/sidebarState';

/**
 * The sidebar's remembered open/hidden choice, as the app sees it
 * (FS-S6WVY R1–R8).
 *
 * The toggle (`setIsCollapsed`) is the only thing that may write the choice.
 * Everything else, including another tab changing it, only reads.
 */

vi.mock('@/context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/context/ThemeContext', () => ({
  ThemeProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/ui/Toaster', () => ({ default: () => null }));

let pathname = '/';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

/** Puts the page on a route, for the head script (location) and React (usePathname). */
const visit = (path: string) => {
  pathname = path;
  window.history.replaceState(null, '', path);
};

import LayoutWrapper, { useSidebar } from './LayoutWrapper';

/** Shows the state and exposes the toggle, the way Sidebar uses them. */
function Probe() {
  const { isCollapsed, setIsCollapsed } = useSidebar();
  return (
    <>
      <p>{isCollapsed ? 'hidden' : 'open'}</p>
      <button onClick={() => setIsCollapsed(true)}>hide</button>
      <button onClick={() => setIsCollapsed(false)}>pin</button>
    </>
  );
}

/** A page load: the head script runs, then React renders. */
const tree = () => (
  <LayoutWrapper>
    <Probe />
  </LayoutWrapper>
);
const load = () => {
  new Function(SIDEBAR_HEAD_SCRIPT)();
  return render(tree());
};

const shown = () => screen.getByRole('paragraph').textContent;
const html = document.documentElement;

beforeEach(() => {
  // A blocked write leaves its choice held in the module for the page (R8),
  // and only a write that lands clears it. Land one, so no test inherits it.
  chooseSidebarState('open');
  localStorage.clear();
  visit('/');
  html.removeAttribute('data-sidebar');
  html.removeAttribute('data-sidebar-ready');
});

describe('LayoutWrapper: loading the remembered choice', () => {
  it.each([
    ['open with nothing stored (R1)', null, null, 'open'],
    ['hidden when hidden was stored', 'sidebar', 'hidden', 'hidden'],
    ['open, ignoring a legacy sidebarCollapsed=true (R4)', 'sidebarCollapsed', 'true', 'open'],
    ['open on an unknown stored value', 'sidebar', 'sideways', 'open'],
  ])('should load %s', (_why, key, value, expected) => {
    if (key) localStorage.setItem(key, value!);

    load();

    expect(shown()).toBe(expected);
  });

  it('should not write anything just by loading', () => {
    localStorage.setItem('sidebar', 'hidden');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    load();

    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });
});

describe('LayoutWrapper: the toggle is the only writer (R3)', () => {
  it('should remember hidden, and update the painted state', () => {
    load();

    fireEvent.click(screen.getByText('hide'));

    expect(shown()).toBe('hidden');
    expect(localStorage.getItem('sidebar')).toBe('hidden');
    expect(html.getAttribute('data-sidebar')).toBe('hidden');
  });

  it('should remove the legacy key on the first toggle (R4)', () => {
    localStorage.setItem('sidebarCollapsed', 'true');
    load();

    fireEvent.click(screen.getByText('hide'));

    expect(localStorage.getItem('sidebarCollapsed')).toBeNull();
  });

  it('should still toggle in-page when storage throws on read and write (R8)', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);

    load();
    expect(shown()).toBe('open');

    fireEvent.click(screen.getByText('hide'));
    expect(shown()).toBe('hidden');

    fireEvent.click(screen.getByText('pin'));
    expect(shown()).toBe('open');
  });
});

describe('LayoutWrapper: other tabs (R7)', () => {
  const fromAnotherTab = (key: string | null, newValue: string | null) =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    });

  it('should follow another tab hiding the sidebar, without writing', () => {
    load();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');

    fromAnotherTab('sidebar', 'hidden');

    expect(shown()).toBe('hidden');
    expect(html.getAttribute('data-sidebar')).toBe('hidden');
    expect(setItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });

  it('should ignore changes to other keys', () => {
    localStorage.setItem('sidebar', 'hidden');
    load();

    fromAnotherTab('theme', 'light');

    expect(shown()).toBe('hidden');
  });
});

describe('LayoutWrapper: the board keeps the rail (FS-3YT0H R18, R20)', () => {
  it('should show the rail on entering /board and the remembered open state on leaving, writing nothing', () => {
    localStorage.setItem('sidebar', 'open');
    const { rerender } = load();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');

    visit('/board');
    rerender(tree());
    expect(shown()).toBe('hidden');
    expect(html.getAttribute('data-sidebar')).toBe('hidden');

    visit('/');
    rerender(tree());
    expect(shown()).toBe('open');
    expect(html.getAttribute('data-sidebar')).toBe('open');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('should show the remembered state after a reload on /board', () => {
    localStorage.setItem('sidebar', 'open');
    visit('/board');
    const { rerender } = load();
    expect(shown()).toBe('hidden');

    visit('/plan/mine');
    rerender(tree());

    expect(shown()).toBe('open');
  });

  it('should keep an unsaved in-page choice across a visit to /board (R8)', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const { rerender } = load();
    fireEvent.click(screen.getByText('hide'));
    fireEvent.click(screen.getByText('pin'));
    fireEvent.click(screen.getByText('hide'));

    visit('/board');
    rerender(tree());
    visit('/');
    rerender(tree());

    expect(shown()).toBe('hidden');
  });
});
