import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, fireEvent, act } from '@testing-library/react';
import { mockMatchMedia } from '@/test/motion';

/**
 * FS-12ZMF R26: the sidebar lists shared plans beside owned ones, and only a
 * plan the caller is a member of carries the quiet "shared" mark.
 */

const listPlans = vi.fn();
const setIsCollapsed = vi.fn();
let isCollapsed = false;
let pathname = '/';

vi.mock('@/api/plans', () => ({ listPlans: (...a: unknown[]) => listPlans(...a) }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));
vi.mock('./LayoutWrapper', () => ({
  useSidebar: () => ({ isCollapsed, setIsCollapsed }),
}));

import Sidebar from './Sidebar';
import { PlansListProvider } from './PlansList';

/** The shell provides the plan list the panel reads (FS-49CQ2 R4). */
const renderDock = () => render(<Sidebar />, { wrapper: PlansListProvider });

describe('Sidebar', () => {
  beforeEach(() => {
    // The setup's matchMedia mock doesn't survive restoreAllMocks; the peek
    // asks `(hover: hover)` (FS-49CQ2 R11).
    mockMatchMedia({});
    isCollapsed = false;
    pathname = '/';
    setIsCollapsed.mockReset();
    listPlans.mockReset().mockResolvedValue([
      { id: 'mine', name: 'My garden', planType: 'project', relation: 'owner' },
      { id: 'theirs', name: 'Their kitchen', planType: 'project', relation: 'member' },
    ]);
  });

  it('should mark a shared plan and leave an owned plan unmarked', async () => {
    renderDock();

    const shared = await screen.findByRole('link', { name: /Their kitchen/ });
    const owned = screen.getByRole('link', { name: /My garden/ });
    expect(within(shared).getByText('shared')).toBeInTheDocument();
    expect(within(owned).queryByText('shared')).toBeNull();
  });

  describe('open (FS-S6WVY §Docked shell, §Look)', () => {
    it('should mark the plan being viewed as the current page, and only that one', async () => {
      pathname = '/plan/mine';
      renderDock();

      const active = await screen.findByRole('link', { name: /My garden/ });
      expect(active).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: /Their kitchen/ })).not.toHaveAttribute(
        'aria-current',
      );
    });

    it('should start on All, first of three, listing every plan in API order', async () => {
      listPlans.mockResolvedValue([
        { id: 'l', name: 'A course', planType: 'learning' },
        { id: 'p', name: 'A project', planType: 'project' },
      ]);
      renderDock();
      await screen.findByRole('link', { name: 'A project' });

      const filter = screen.getByRole('button', { name: 'All' }).parentElement!;
      const segments = within(filter).getAllByRole('button');
      expect(segments.map((s) => s.textContent)).toEqual(['All', 'Projects', 'Learning']);
      expect(segments.map((s) => s.getAttribute('aria-pressed'))).toEqual([
        'true',
        'false',
        'false',
      ]);

      const list = within(screen.getByRole('navigation', { name: 'Plans' }));
      expect(list.getAllByRole('link').map((r) => r.textContent)).toEqual(['A course', 'A project']);
    });

    it('should expose which plan type is selected, and switch it', async () => {
      listPlans.mockResolvedValue([
        { id: 'p', name: 'A project', planType: 'project' },
        { id: 'l', name: 'A course', planType: 'learning' },
      ]);
      renderDock();
      await screen.findByRole('link', { name: 'A project' });

      const all = screen.getByRole('button', { name: 'All' });
      const projects = screen.getByRole('button', { name: 'Projects' });
      const learning = screen.getByRole('button', { name: 'Learning' });
      expect(all).toHaveAttribute('aria-pressed', 'true');
      expect(projects).toHaveAttribute('aria-pressed', 'false');
      expect(learning).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(learning);
      expect(learning).toHaveAttribute('aria-pressed', 'true');
      expect(projects).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('link', { name: 'A course' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'A project' })).toBeNull();
    });

    describe('the All filter (FS-S6WVY §Change: All filter, on by default)', () => {
      const mixed = [
        { id: 'p', name: 'A project', planType: 'project' },
        { id: 'l', name: 'A course', planType: 'learning' },
        { id: 'x', name: 'An oddity', planType: 'habit' },
      ];
      const rowNames = () =>
        within(screen.getByRole('navigation', { name: 'Plans' }))
          .queryAllByRole('link')
          .map((r) => r.textContent);

      beforeEach(() => listPlans.mockResolvedValue(mixed));

      it('should hold a Learning pick when navigating onto a project plan', async () => {
        const { rerender } = renderDock();
        await screen.findByRole('link', { name: 'A project' });
        fireEvent.click(screen.getByRole('button', { name: 'Learning' }));

        pathname = '/plan/p';
        rerender(<Sidebar />);

        expect(screen.getByRole('button', { name: 'Learning' })).toHaveAttribute(
          'aria-pressed',
          'true',
        );
        expect(screen.queryByRole('link', { name: 'A project' })).toBeNull();
        expect(screen.queryByRole('link', { current: 'page' })).toBeNull();
      });

      it.each([['Projects'], ['Learning']])(
        'should list every plan again on All after %s',
        async (pick) => {
          renderDock();
          await screen.findByRole('link', { name: 'A project' });
          fireEvent.click(screen.getByRole('button', { name: pick }));
          fireEvent.click(screen.getByRole('button', { name: 'All' }));

          expect(rowNames()).toEqual(['A project', 'A course', 'An oddity']);
        },
      );

      it('should list a plan of an unknown type under All only', async () => {
        renderDock();
        expect(await screen.findByRole('link', { name: 'An oddity' })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Projects' }));
        expect(rowNames()).toEqual(['A project']);
        fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
        expect(rowNames()).toEqual(['A course']);
      });

      it('should start on All again after a remount, writing the choice nowhere', async () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        const pushState = vi.spyOn(window.history, 'pushState');
        const replaceState = vi.spyOn(window.history, 'replaceState');
        const { unmount } = renderDock();
        await screen.findByRole('link', { name: 'A project' });
        fireEvent.click(screen.getByRole('button', { name: 'Learning' }));
        unmount();

        renderDock();
        await screen.findByRole('link', { name: 'A project' });
        expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
        // Not local or session storage, the URL, or the API (the list call takes no filter).
        expect(setItem).not.toHaveBeenCalled();
        expect(pushState).not.toHaveBeenCalled();
        expect(replaceState).not.toHaveBeenCalled();
        expect(listPlans.mock.calls).toEqual([[], []]);
      });
    });
  });

  describe('hidden, and the peek (FS-S6WVY §Docked shell, §Peek)', () => {
    /** The plans panel, found by the id the toggle says it controls. */
    const panel = () =>
      document.getElementById(
        screen.getByRole('button', { name: /plans panel/ }).getAttribute('aria-controls')!,
      )!;
    /** The rail: the docked column the panel and toggle live in. */
    const rail = () => panel().parentElement!;
    const wait = (ms: number) =>
      act(() => {
        vi.advanceTimersByTime(ms);
      });

    const renderHidden = async () => {
      isCollapsed = true;
      renderDock();
      await act(async () => {}); // let the plan list settle
    };

    beforeEach(() => {
      vi.useFakeTimers();
      // A device with a real hover, e.g. a mouse (FS-49CQ2 R11).
      mockMatchMedia({ hover: true });
    });
    afterEach(() => vi.useRealTimers());

    it('should offer to show the panel, and keep its contents out of reach', async () => {
      await renderHidden();

      const toggle = screen.getByRole('button', { name: 'Show plans panel' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(panel()).toHaveAttribute('inert');
    });

    it('should peek after a short hover on the rail, without writing the choice', async () => {
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      await renderHidden();

      fireEvent.mouseEnter(rail());
      await wait(200);

      expect(panel()).not.toHaveAttribute('inert');
      expect(setIsCollapsed).not.toHaveBeenCalled();
      expect(setItem).not.toHaveBeenCalledWith('sidebar', expect.anything());
    });

    it('should not peek when the pointer only crosses the rail', async () => {
      await renderHidden();

      fireEvent.mouseEnter(rail());
      await wait(50);
      expect(panel()).toHaveAttribute('inert');
      fireEvent.mouseLeave(rail());
      await wait(300);

      expect(panel()).toHaveAttribute('inert');
    });

    it('should close the peek when focus leaves it', async () => {
      await renderHidden();
      fireEvent.mouseEnter(rail());
      await wait(200);
      const link = screen.getByRole('link', { name: /My garden/ });

      fireEvent.focus(link);
      fireEvent.blur(link, { relatedTarget: document.body });
      expect(panel()).toHaveAttribute('inert');
    });

    it('should keep the peek while focus moves within it', async () => {
      await renderHidden();
      fireEvent.mouseEnter(rail());
      await wait(200);

      fireEvent.blur(screen.getByRole('link', { name: /My garden/ }), {
        relatedTarget: screen.getByRole('link', { name: /Their kitchen/ }),
      });
      expect(panel()).not.toHaveAttribute('inert');
    });

    it('should close the peek on navigation', async () => {
      isCollapsed = true;
      const { rerender } = renderDock();
      await act(async () => {});
      fireEvent.mouseEnter(rail());
      await wait(200);

      pathname = '/plan/theirs';
      rerender(<Sidebar />);
      expect(panel()).toHaveAttribute('inert');
    });

    it('should still peek and pin when storage is blocked (R8)', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('SecurityError');
      });
      await renderHidden();

      fireEvent.mouseEnter(rail());
      await wait(200);
      expect(panel()).not.toHaveAttribute('inert');

      fireEvent.click(screen.getByRole('button', { name: 'Show plans panel' }));
      expect(setIsCollapsed).toHaveBeenCalledWith(false);
    });

    it.each([
      ['Escape', () => fireEvent.keyDown(document, { key: 'Escape' })],
      ['the pointer leaving', () => fireEvent.mouseLeave(rail())],
    ])('should hand focus to the toggle when %s closes a peek with focus inside', async (_how, close) => {
      await renderHidden();
      fireEvent.mouseEnter(rail());
      await wait(200);
      act(() => screen.getByRole('link', { name: /My garden/ }).focus());

      act(close);

      expect(panel()).toHaveAttribute('inert');
      expect(screen.getByRole('button', { name: 'Show plans panel' })).toHaveFocus();
    });

    describe('on a device that cannot hover (FS-49CQ2 §Peek needs a real hover)', () => {
      beforeEach(() => mockMatchMedia({ hover: false }));
      afterEach(() => vi.unstubAllGlobals());

      it('should not peek when a tap enters the rail', async () => {
        await renderHidden();

        fireEvent.mouseEnter(rail());
        await wait(200);

        expect(rail()).toHaveAttribute('data-peek', 'false');
        expect(panel()).toHaveAttribute('inert');
      });
    });
  });
});
