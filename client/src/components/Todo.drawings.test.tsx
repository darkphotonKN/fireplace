import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import {
  api,
  counter,
  drawing,
  item,
  nextPage,
  renderTodo,
  setItemAreaWidth,
  typeFilter,
} from '@/test/todoHarness';

/** A loaded member: the board link is read for a role with drawing_board_sync (FS-Y3QMN R36). */
vi.mock('@/context/EntitlementsContext', () => ({
  useEntitlements: () => ({
    role: 'member',
    loaded: true,
    can: () => true,
    limit: () => null,
    used: () => 0,
    refresh: async () => {},
  }),
}));

/**
 * Drawings in their plan (FS-KP5R3 R59, R67–R73, D16 "margin sketches"): the margin reading,
 * the narrow fold, the list reading, and what the page fetches for them.
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

// The sample plan: milestone, drawing, note, drawing, milestone, drawing.
const sample = () => [
  item('M1'),
  drawing('D1'),
  item('N1', { type: 'note' }),
  drawing('D2'),
  item('M2'),
  drawing('D3'),
];

/** Each margin row's plan card and the drawings beside it, read off the page. */
const marginRows = () =>
  Array.from(document.querySelectorAll('[data-margin-row]')).map((row) => [
    row.getAttribute('data-margin-row'),
    Array.from(row.querySelectorAll('[data-drawing-tile]')).map((t) => t.getAttribute('data-drawing-tile')),
  ]);

describe('the margin reading', () => {
  it('should put each drawing in the margin beside the item before it, under a header that links the board', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo(sample(), { view: 'grid' });

    expect(marginRows()).toEqual([
      ['M1', ['D1']],
      ['N1', ['D2']],
      ['M2', ['D3']],
    ]);
    const header = document.querySelector('[data-plan-margin]') as HTMLElement;
    expect(within(header).getByRole('link', { name: /Board/ })).toHaveAttribute('href', '/board');
    // A thumbnail per drawing shown, and never a document or the whole board (R59, R75).
    expect(api.getPlanDrawingThumbnail).toHaveBeenCalledTimes(3);
    expect(api.getPlanDrawing).not.toHaveBeenCalled();
    expect(api.getBoard).not.toHaveBeenCalled();
    expect(api.getBoardLink).toHaveBeenCalledTimes(1);
  });

  it('should put a drawing first in the order in the lead row, beside an empty plan cell', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo([drawing('D0'), item('M1')], { view: 'grid', ready: 'item M1' });
    expect(marginRows()).toEqual([
      ['lead', ['D0']],
      ['M1', []],
    ]);
  });

  it("should keep today's grid for a plan with no drawings, and fold drawings into it on a narrow item area", async () => {
    setItemAreaWidth(1000, 800);
    const { unmount } = await renderTodo([item('M1'), item('M2')], { view: 'grid' });
    expect(document.querySelector('[data-plan-margin]')).toBeNull();
    unmount();

    setItemAreaWidth(700, 800);
    await renderTodo(sample(), { view: 'grid' });
    expect(document.querySelector('[data-plan-margin]')).toBeNull();
    // Woven tiles: each drawing straight after the item it follows (R72).
    const grid = Array.from(document.querySelectorAll('[data-checklist-card], [data-drawing-tile]')).map(
      (el) => el.getAttribute('data-checklist-card') ?? el.getAttribute('data-drawing-tile')
    );
    expect(grid).toEqual(['M1', 'D1', 'N1', 'D2', 'M2', 'D3']);
  });
});

describe("a drawing's tile", () => {
  it("should keep a quiet placeholder, and no error, when its thumbnail can't be read (R59)", async () => {
    api.getPlanDrawingThumbnail.mockRejectedValue(new Error('down'));
    await renderTodo([item('M1'), drawing('D1')], { view: 'grid' });
    await act(async () => {});

    const tile = document.querySelector('[data-drawing-tile="D1"]') as HTMLElement;
    expect(tile.querySelector('[data-thumbnail]')).toHaveAttribute('data-thumbnail', 'failed');
    expect(within(tile).getByText('item D1')).toBeInTheDocument();
    expect(within(tile).getByRole('link', { name: 'Open drawing: item D1' })).toHaveAttribute('href', '/plan/plan-1/d/D1');
  });
});

describe('the list reading', () => {
  it('should give each drawing its own indented row, a link to its page, and fetch no thumbnail', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo(sample(), { view: 'list' });

    const row = screen.getByRole('link', { name: 'item D2' });
    expect(row).toHaveAttribute('href', '/plan/plan-1/d/D2');
    expect(row.closest('li')).toHaveClass('ml-6');
    expect(api.getPlanDrawingThumbnail).not.toHaveBeenCalled();
  });
});

describe('the clip', () => {
  it("should clip only the viewer's own linked copy, saying it is from their board (G31)", async () => {
    api.getBoardLink.mockResolvedValue({ planId: 'plan-1', itemId: 'D2', copyVersion: 1, boardVersion: 1 });
    await renderTodo(sample(), { view: 'grid' });

    const clipped = await screen.findByText('from your board');
    expect(clipped.closest('[data-drawing-tile]')).toHaveAttribute('data-drawing-tile', 'D2');
    expect(document.querySelectorAll('[data-clip]')).toHaveLength(1);
  });

  it("should clip nothing for a link into another plan, or when the link can't be read", async () => {
    api.getBoardLink.mockResolvedValue({ planId: 'plan-2', itemId: 'D2', copyVersion: 1, boardVersion: 1 });
    const { unmount } = await renderTodo(sample(), { view: 'grid' });
    await act(async () => {});
    expect(document.querySelector('[data-clip]')).toBeNull();
    unmount();

    api.getBoardLink.mockRejectedValue(new Error('down'));
    await renderTodo(sample(), { view: 'grid' });
    await act(async () => {});
    expect(document.querySelector('[data-clip]')).toBeNull();
    expect(screen.queryByText(/couldn|failed/i)).toBeNull();
  });
});

describe('the Drawings filter', () => {
  it('should show only drawings, in plan order, each saying what it is beside, with the count on its pill (R70)', async () => {
    await renderTodo([drawing('D0'), ...sample()], { view: 'grid' });
    expect(typeFilter('Drawings 4')).toBeInTheDocument();

    fireEvent.click(typeFilter('Drawings 4'));

    const tiles = Array.from(document.querySelectorAll('[data-drawing-tile]'));
    expect(tiles.map((t) => t.getAttribute('data-drawing-tile'))).toEqual(['D0', 'D1', 'D2', 'D3']);
    expect(document.querySelector('[data-checklist-card]')).toBeNull();
    expect(within(tiles[0] as HTMLElement).getByText('at the top of the margin')).toBeInTheDocument();
    expect(within(tiles[2] as HTMLElement).getByText('beside item N1')).toBeInTheDocument();
  });

  it('should list drawings with a trailing "beside", and leave them out of Notes and Checklist', async () => {
    await renderTodo(sample(), { view: 'list' });

    fireEvent.click(typeFilter('Drawings 3'));
    expect(screen.getByRole('link', { name: 'item D3' }).closest('li')).toHaveTextContent('beside item M2');
    expect(screen.getByRole('link', { name: 'item D3' }).closest('li')).not.toHaveClass('ml-6');

    fireEvent.click(typeFilter('Notes'));
    expect(screen.queryByText('item D1')).toBeNull();
    fireEvent.click(typeFilter('Checklist'));
    expect(screen.queryByText('item D1')).toBeNull();
    expect(api.getPlanDrawingThumbnail).not.toHaveBeenCalled();
  });

  it.each(['grid', 'list'] as const)(
    'should trade the %s add bar for a way to the board, and give it back on leaving the filter',
    async (view) => {
      await renderTodo(sample(), { view });
      const addBar = () =>
        document.querySelector('[data-milestone-composer]') ??
        screen.queryByRole('button', { name: /^(Add|Adding…)$/ });
      expect(addBar()).not.toBeNull();

      fireEvent.click(typeFilter('Drawings 3'));
      expect(screen.getByRole('link', { name: 'Create drawing' })).toHaveAttribute('href', '/board');
      expect(addBar()).toBeNull();

      fireEvent.click(typeFilter('All'));
      expect(screen.queryByRole('link', { name: 'Create drawing' })).toBeNull();
      expect(addBar()).not.toBeNull();
    }
  );
});

describe('searching with drawings', () => {
  it("should show a matching drawing's row with its neighbour unwashed (G30)", async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo(
      [item('M1'), drawing('D1', { description: 'Worker pool sketch' }), item('M2')],
      { view: 'grid' }
    );

    fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'worker' } });

    expect(marginRows()).toEqual([['M1', ['D1']]]);
    const tile = document.querySelector('[data-drawing-tile="D1"]') as HTMLElement;
    expect(tile.querySelector('.bg-primary\\/20')).not.toBeNull();
    expect(document.querySelector('[data-checklist-card="M1"] .bg-primary\\/20')).toBeNull();
  });

  it('should keep the lead row its own row when an exact match puts another row before it (G25, G30)', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo(
      [drawing('D0', { description: 'Wo rker sketch' }), item('M1', { description: 'Worker pool' }), item('M2')],
      { view: 'grid', ready: 'Worker pool' }
    );

    // M1 matches exactly and D0 only fuzzily, so M1's row is drawn first.
    fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'worker' } });

    expect(marginRows()).toEqual([
      ['M1', []],
      ['lead', ['D0']],
    ]);
  });
});

describe('paging with drawings', () => {
  it("should count only milestones and notes, a drawing riding on its row's page (G27)", async () => {
    // Thirteen cards (one past a grid page) with a drawing after the twelfth.
    const cards = Array.from({ length: 13 }, (_, i) => item(`c${i + 1}`));
    await renderTodo([...cards.slice(0, 12), drawing('D12'), cards[12]], { view: 'grid', ready: 'item c1' });

    expect(counter()).toHaveTextContent('1 of 2');
    expect(document.querySelector('[data-drawing-tile="D12"]')).not.toBeNull();
    fireEvent.click(nextPage());
    expect(document.querySelector('[data-drawing-tile="D12"]')).toBeNull();
    expect(document.querySelector('[data-checklist-card="c13"]')).not.toBeNull();
  });
});

describe('arriving at a drawing', () => {
  it('should open the page holding it, scroll to it and highlight it briefly (G32)', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    window.location.hash = '#drawing-D13';
    const cards = Array.from({ length: 13 }, (_, i) => item(`c${i + 1}`));
    await renderTodo([...cards, drawing('D13')], { view: 'grid', ready: 'item c13' });

    expect(counter()).toHaveTextContent('2 of 2');
    const tile = document.querySelector('[data-drawing-tile="D13"]');
    expect(tile).toHaveAttribute('data-highlighted', 'true');
    expect(scrolled).toHaveBeenCalled();
  });

  it('should clear the highlight on time even when the reading changes under it (G32)', async () => {
    // The hash's own hashchange lands first, so it can't re-arrive mid-test.
    window.location.hash = '#drawing-D1';
    await new Promise((resolve) => setTimeout(resolve, 0));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      Element.prototype.scrollIntoView = vi.fn();
      const area = setItemAreaWidth(1000, 800);
      await renderTodo([item('M1'), drawing('D1'), item('M2')], { view: 'grid' });
      const tile = () => document.querySelector('[data-drawing-tile="D1"]');
      expect(tile()).toHaveAttribute('data-highlighted', 'true');

      // The area narrows mid-highlight: the margin folds into tiles.
      area.resize(500, 800);
      expect(document.querySelector('[data-margin-row]')).toBeNull();

      await act(async () => {
        vi.advanceTimersByTime(2500);
      });
      expect(tile()).not.toHaveAttribute('data-highlighted');
    } finally {
      vi.useRealTimers();
      window.location.hash = '';
    }
  });

  it('should not arrive at a drawing the filter hides, so it never lights up later unscrolled (G32)', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    try {
      await renderTodo(sample(), { view: 'grid' });
      fireEvent.click(typeFilter('Notes'));

      await act(async () => {
        window.location.hash = '#drawing-D1';
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      fireEvent.click(typeFilter('All'));

      expect(document.querySelector('[data-drawing-tile="D1"]')).not.toHaveAttribute('data-highlighted');
      expect(scrolled).not.toHaveBeenCalled();
    } finally {
      window.location.hash = '';
    }
  });

  it('should leave the plan at the top for a drawing that is not in it', async () => {
    window.location.hash = '#drawing-nope';
    const cards = Array.from({ length: 13 }, (_, i) => item(`c${i + 1}`));
    await renderTodo(cards, { view: 'grid' });
    expect(counter()).toHaveTextContent('1 of 2');
  });
});
