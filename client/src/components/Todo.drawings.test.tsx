import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ApiError, type Problem } from '@/api/client';
import { ThumbnailError } from '@/drawing/thumbnail';
import {
  api,
  chooseAction,
  counter,
  drawing,
  item,
  nextPage,
  order,
  renderTodo,
  router,
  setItemAreaWidth,
  toast,
  typeFilter,
} from '@/test/todoHarness';

/** The blank paper's thumbnail; jsdom has no canvas to make one (FS-KP5R3 R223). */
const makeThumbnail = vi.hoisted(() => vi.fn());
vi.mock('@/drawing/thumbnail', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  makeThumbnail: (...a: unknown[]) => makeThumbnail(...a),
}));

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

describe('the Margin toggle', () => {
  const marginButton = () => screen.queryByRole('button', { name: 'Margin' });

  it('should sit after collapse-all under All on a plan with a drawing, and nowhere else (R217)', async () => {
    const { unmount } = await renderTodo(
      [item('M1'), item('S1', { parentId: 'M1' }), drawing('D1')],
      { view: 'grid' }
    );
    const button = marginButton()!;
    expect(button).toHaveAttribute('aria-pressed', 'true');
    expect(button).toHaveAttribute('title', 'Hide the margin');
    expect(button.previousElementSibling).toHaveTextContent('Collapse all');
    expect(button.nextElementSibling).toHaveAccessibleName('Archived tasks');

    fireEvent.click(typeFilter('Drawings 1'));
    expect(marginButton()).toBeNull();
    fireEvent.click(typeFilter('Notes'));
    expect(marginButton()).toBeNull();
    fireEvent.click(typeFilter('All'));
    fireEvent.click(screen.getByRole('button', { name: 'Archived tasks' }));
    expect(marginButton()).toBeNull();
    unmount();

    await renderTodo([item('M1')], { view: 'grid' });
    expect(marginButton()).toBeNull();
  });

  it('should hide every drawing from All in the margin reading, remember it, and fetch no thumbnail (R218, R219)', async () => {
    setItemAreaWidth(1000, 800);
    const { unmount } = await renderTodo(sample(), { view: 'grid' });

    fireEvent.click(marginButton()!);

    expect(marginButton()).toHaveAttribute('aria-pressed', 'false');
    expect(marginButton()).toHaveAttribute('title', 'Show the margin');
    expect(document.querySelector('[data-plan-margin]')).toBeNull();
    expect(document.querySelector('[data-drawing-tile]')).toBeNull();
    expect(document.querySelectorAll('[data-checklist-card]')).toHaveLength(3);
    expect(window.localStorage.getItem('planMargin')).toBe('hidden');
    unmount();

    // A reload: still hidden, and no thumbnail asked for (another plan reads the same key).
    api.getPlanDrawingThumbnail.mockClear();
    await renderTodo(sample(), { view: 'grid' });
    await act(async () => {});
    expect(marginButton()).toHaveAttribute('aria-pressed', 'false');
    expect(document.querySelector('[data-drawing-tile]')).toBeNull();
    expect(api.getPlanDrawingThumbnail).not.toHaveBeenCalled();

    // The Drawings filter ignores the toggle (R70).
    fireEvent.click(typeFilter('Drawings 3'));
    expect(document.querySelectorAll('[data-drawing-tile]')).toHaveLength(3);
  });

  it('should hide drawings from the narrow fold, the list and the search under All (R218)', async () => {
    window.localStorage.setItem('planMargin', 'hidden');
    const area = setItemAreaWidth(700, 800);
    const { unmount } = await renderTodo(sample(), { view: 'grid' });
    await act(async () => {});
    expect(document.querySelector('[data-drawing-tile]')).toBeNull();
    // Offered at any width (R217), so the fold can bring them back.
    expect(marginButton()).toHaveAttribute('aria-pressed', 'false');
    area.resize(1000, 800);
    expect(document.querySelector('[data-drawing-tile]')).toBeNull();
    unmount();

    await renderTodo([item('M1'), drawing('D1', { description: 'Worker pool sketch' })], { view: 'list' });
    expect(screen.queryByText('Worker pool sketch')).toBeNull();
    // Offered in either reading (R217).
    expect(marginButton()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.change(screen.getByLabelText('Search items'), { target: { value: 'worker' } });
    expect(screen.getByText(/No items match/)).toBeInTheDocument();
  });

  it("should keep a row's drawings beside it when the row moves while hidden (R218, R57)", async () => {
    setItemAreaWidth(1000, 800);
    window.localStorage.setItem('planMargin', 'hidden');
    await renderTodo(sample(), { view: 'grid' });

    chooseAction('item M1', 'Move down');

    expect(api.reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['N1', 'D2', 'M1', 'D1', 'M2', 'D3'],
    });
    fireEvent.click(marginButton()!);
    expect(marginRows()).toEqual([
      ['N1', ['D2']],
      ['M1', ['D1']],
      ['M2', ['D3']],
    ]);
  });

  it('should leave drawings shown where the toggle is not offered, whatever is stored (R217, R218)', async () => {
    // The plan route without the filter strip: no toggle, so a stored "hidden" can't apply.
    setItemAreaWidth(1000, 800);
    window.localStorage.setItem('planMargin', 'hidden');
    await renderTodo(sample(), { view: 'grid', props: { enableTypeFilter: false } });
    await act(async () => {});

    expect(marginButton()).toBeNull();
    expect(marginRows()).toEqual([
      ['M1', ['D1']],
      ['N1', ['D2']],
      ['M2', ['D3']],
    ]);
  });

  it('should show the margin, and the toggle still work, when storage throws (R219)', async () => {
    setItemAreaWidth(1000, 800);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    // No view option: it would be stored, and the grid is the default anyway.
    await renderTodo(sample());
    expect(document.querySelector('[data-plan-margin]')).not.toBeNull();

    fireEvent.click(marginButton()!);
    expect(document.querySelector('[data-plan-margin]')).toBeNull();
  });

  it('should show the margin and run the arrival for #drawing-<id> while hidden (R220)', async () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    window.localStorage.setItem('planMargin', 'hidden');
    window.location.hash = '#drawing-D2';
    try {
      setItemAreaWidth(1000, 800);
      await renderTodo(sample(), { view: 'grid' });

      const tile = await waitFor(() => {
        const el = document.querySelector('[data-drawing-tile="D2"]');
        expect(el).not.toBeNull();
        return el;
      });
      expect(tile).toHaveAttribute('data-highlighted', 'true');
      expect(scrolled).toHaveBeenCalled();
      expect(marginButton()).toHaveAttribute('aria-pressed', 'true');
      expect(window.localStorage.getItem('planMargin')).toBeNull();
    } finally {
      window.location.hash = '';
    }
  });
});

describe('saying when a drawing is clipped to a new card', () => {
  it('should toast "Clipped ‹drawing› to ‹card›" once the move is saved, and highlight it 2 s in its new place (R215)', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo(sample(), { view: 'grid' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      // D1 is the last drawing beside M1: one step down carries it to N1.
      chooseAction('item D1', 'Move down');
      await act(async () => {});

      expect(toast).toHaveBeenCalledWith({ title: 'Clipped item D1 to item N1' });
      expect(marginRows()).toEqual([
        ['M1', []],
        ['N1', ['D1', 'D2']],
        ['M2', ['D3']],
      ]);
      const tile = () => document.querySelector('[data-drawing-tile="D1"]');
      expect(tile()).toHaveAttribute('data-highlighted', 'true');
      // Read out in the same words, not as a position (R213).
      expect(screen.getByTestId('move-live')).toHaveTextContent('Clipped item D1 to item N1');

      await act(async () => {
        vi.advanceTimersByTime(2100);
      });
      expect(tile()).not.toHaveAttribute('data-highlighted');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should say "Moved ‹drawing› to the top of the margin" for the lead row, and nothing for a move within a row or a row\'s move (R215)', async () => {
    setItemAreaWidth(1000, 800);
    await renderTodo([item('M1'), drawing('D1'), drawing('D2'), item('M2')], { view: 'grid' });

    chooseAction('item D1', 'Move down');
    chooseAction('item M2', 'Move up');
    await act(async () => {});
    expect(api.reorderChecklistItems).toHaveBeenCalledTimes(2);
    expect(toast).not.toHaveBeenCalled();
    expect(document.querySelector('[data-highlighted]')).toBeNull();

    // M2, then M1 with D2 and D1: D2 steps up beside M2, then before it into the lead row.
    chooseAction('item D2', 'Move up');
    await act(async () => {});
    expect(toast).toHaveBeenLastCalledWith({ title: 'Clipped item D2 to item M2' });
    chooseAction('item D2', 'Move up');
    await act(async () => {});
    expect(toast).toHaveBeenLastCalledWith({ title: 'Moved item D2 to the top of the margin' });
  });
});

describe('creating a drawing from a card', () => {
  const blank = { base64: 'BLANK', type: 'image/webp', bytes: 44 };
  /** plan-service's answer: the drawing, placed last, at version 1 (R224). */
  const createsAs = (id: string) =>
    api.createPlanDrawing.mockImplementation(async (...args: unknown[]) => {
      const { title } = args[1] as { title: string };
      return { item: drawing(id, { description: title }), version: 1 };
    });
  const refusal = (code: string, status: number) => new ApiError({ code, status } as Problem, status);

  it('should make a blank drawing, clip it last beside the card with one reorder, then open it (R223, R226, R227)', async () => {
    setItemAreaWidth(1000, 800);
    makeThumbnail.mockResolvedValue(blank);
    createsAs('NEW');
    await renderTodo(sample(), { view: 'grid' });

    chooseAction('item M1', 'Create drawing');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/plan/plan-1/d/NEW'));
    expect(makeThumbnail).toHaveBeenCalledWith([]);
    expect(api.createPlanDrawing).toHaveBeenCalledTimes(1);
    expect(api.createPlanDrawing).toHaveBeenCalledWith('plan-1', {
      title: 'Drawing for item M1',
      document: { version: 3, shapes: [] },
      thumbnail: 'BLANK',
    });
    // The whole top-level set, D1 kept before it: after the card's last drawing (R211, G28).
    expect(api.reorderChecklistItems).toHaveBeenCalledTimes(1);
    expect(api.reorderChecklistItems).toHaveBeenCalledWith('plan-1', {
      scope: 'longterm',
      parentId: null,
      ids: ['M1', 'D1', 'NEW', 'N1', 'D2', 'M2', 'D3'],
    });
    expect(api.reorderChecklistItems.mock.invocationCallOrder[0]).toBeLessThan(
      router.push.mock.invocationCallOrder[0]
    );
    expect(toast).toHaveBeenCalledWith({ title: 'Clipped Drawing for item M1 to item M1' });
    expect(marginRows()[0]).toEqual(['M1', ['D1', 'NEW']]);
  });

  it("should send no reorder from the plan's last row, cut a long title to 200 code points, and offer it on no step (R223, R226)", async () => {
    // Astral characters: a UTF-16 cut would keep 94 of them, not 188.
    const long = '\u{1F525}'.repeat(250);
    makeThumbnail.mockResolvedValue(blank);
    createsAs('NEW');
    await renderTodo([item('M1'), item('S1', { parentId: 'M1' }), item('M2', { description: long })], {
      view: 'list',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Actions for item S1' }));
    expect(screen.queryByRole('menuitem', { name: 'Create drawing' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });

    chooseAction(long, 'Create drawing');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/plan/plan-1/d/NEW'));
    const { title } = api.createPlanDrawing.mock.calls[0][1] as { title: string };
    expect(title).toBe(`Drawing for ${'\u{1F525}'.repeat(188)}`);
    expect(api.reorderChecklistItems).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ title: `Clipped ${title} to ${long}` });
  });

  it("should leave it last in the plan when the reorder fails, say so, and still open it (R226)", async () => {
    makeThumbnail.mockResolvedValue(blank);
    createsAs('NEW');
    api.reorderChecklistItems.mockRejectedValue(new Error('conflict'));
    await renderTodo([item('M1'), item('M2')], { view: 'list' });

    chooseAction('item M1', 'Create drawing');

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/plan/plan-1/d/NEW'));
    expect(toast).toHaveBeenCalledWith({
      title: "Created Drawing for item M1, but couldn't put it beside item M1. It's at the end of the plan.",
    });
    expect(order()).toEqual(['item M1', 'item M2', 'Drawing for item M1']);
  });

  it("should say it couldn't put it beside a card archived while the create was in flight, and still open it (R226)", async () => {
    makeThumbnail.mockResolvedValue(blank);
    let answer!: (created: unknown) => void;
    api.createPlanDrawing.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await renderTodo([item('M1'), item('M2')], { view: 'list' });

    chooseAction('item M1', 'Create drawing');
    await waitFor(() => expect(api.createPlanDrawing).toHaveBeenCalledTimes(1));
    chooseAction('item M1', 'Archive');
    await waitFor(() => expect(order()).toEqual(['item M2']));
    await act(async () => answer({ item: drawing('NEW', { description: 'Drawing for item M1' }), version: 1 }));

    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/plan/plan-1/d/NEW'));
    expect(toast).toHaveBeenCalledWith({
      title: "Created Drawing for item M1, but couldn't put it beside item M1. It's at the end of the plan.",
    });
    expect(api.reorderChecklistItems).not.toHaveBeenCalled();
    expect(order()).toEqual(['item M2', 'Drawing for item M1']);
  });

  it.each([
    ['403 FEATURE_NOT_IN_ROLE', refusal('FEATURE_NOT_IN_ROLE', 403), 'Members only. Sign up free to use it.'],
    ['404 NOT_FOUND', refusal('NOT_FOUND', 404), "Couldn't create the drawing. Please try again."],
    ['a network failure', new TypeError('Failed to fetch'), "Couldn't create the drawing. Please try again."],
  ])('should open nothing and change nothing on %s (R229)', async (_, err, words) => {
    makeThumbnail.mockResolvedValue(blank);
    api.createPlanDrawing.mockRejectedValue(err);
    await renderTodo([item('M1'), item('M2')], { view: 'list' });

    chooseAction('item M1', 'Create drawing');

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: words }));
    expect(router.push).not.toHaveBeenCalled();
    expect(api.reorderChecklistItems).not.toHaveBeenCalled();
    expect(order()).toEqual(['item M1', 'item M2']);
  });

  it('should send nothing when no thumbnail can be made (R223)', async () => {
    makeThumbnail.mockRejectedValue(new ThumbnailError('not-encoded'));
    await renderTodo([item('M1')], { view: 'list' });

    chooseAction('item M1', 'Create drawing');

    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: "Couldn't create the drawing. Please try again." }));
    expect(api.createPlanDrawing).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('should run one create at a time on the plan page (R228)', async () => {
    makeThumbnail.mockResolvedValue(blank);
    let answer!: (created: unknown) => void;
    api.createPlanDrawing.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await renderTodo([item('M1'), item('N1', { type: 'note' })], { view: 'list' });

    chooseAction('item M1', 'Create drawing');
    await waitFor(() => expect(api.createPlanDrawing).toHaveBeenCalledTimes(1));
    chooseAction('item N1', 'Create drawing');
    chooseAction('item M1', 'Create drawing');
    await act(async () => {});
    expect(api.createPlanDrawing).toHaveBeenCalledTimes(1);

    await act(async () => answer({ item: drawing('NEW', { description: 'Drawing for item M1' }), version: 1 }));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
  });
});
