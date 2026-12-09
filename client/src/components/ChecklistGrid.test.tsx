import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { ChecklistItem } from '@/services/api';

import ChecklistGrid from './ChecklistGrid';
import { clampClass, NOTE_ROW_LINES } from '@/lib/noteText';

/**
 * The blocks view: one card per top-level item, its steps inside it, and a
 * meter over the task children. A prototype, so what is pinned here is what
 * the card is FOR — progress at a glance and a step composer that needs no
 * Tab gesture — not its styling.
 */

const mk = (
  id: string,
  description: string,
  extra: Partial<ChecklistItem> = {}
) =>
  ({
    id,
    description,
    done: false,
    scope: 'longterm',
    type: 'task',
    parentId: null,
    planId: 'plan-1',
    ...extra,
  }) as ChecklistItem;

const GROUPS = [
  {
    item: mk('p1', 'Learn Go'),
    children: [
      mk('c1', 'goroutines', { done: true, parentId: 'p1' }),
      mk('c2', 'channels', { parentId: 'p1' }),
      mk('c3', 'a thought', { type: 'note', parentId: 'p1' }),
    ],
  },
  { item: mk('p2', 'Book flights'), children: [] },
  {
    item: mk('p3', 'Reading list', { type: 'note' }),
    children: [
      mk('c4', 'DDIA', { type: 'note', parentId: 'p3' }),
      mk('c5', 'APOSD', { type: 'note', parentId: 'p3' }),
    ],
  },
];

const handlers = () => ({
  onToggleCollapsed: vi.fn(),
  onToggleDone: vi.fn(),
  onRename: vi.fn(),
  onDelete: vi.fn(),
  onAddChild: vi.fn(async () => {}),
  onToggleType: vi.fn(),
  onArchive: vi.fn(),
  onSetDates: vi.fn(),
  onOutdent: vi.fn(),
  // The grid is handed its move actions rather than working them out: the set
  // it can see is one page of one filter, and what counts as an end of the set
  // belongs to whoever holds every item.
  moveProps: vi.fn(() => ({})),
  // Same reason: whether an item has anywhere to be dragged is a question
  // about its whole sibling set, which the grid never sees.
  canDrag: vi.fn(() => true),
});

type GridProps = Partial<React.ComponentProps<typeof ChecklistGrid>>;

/**
 * Renders the grid over GROUPS with fresh handlers, returned alongside the
 * view. `redraw` re-renders with the same handlers and props, `next` on top.
 */
function renderGrid(props: GridProps = {}) {
  const h = handlers();
  const ui = (p: GridProps) => (
    <ChecklistGrid groups={GROUPS} collapsedIds={new Set()} {...h} {...p} />
  );
  const view = render(ui(props));
  const redraw = (next: GridProps) => view.rerender(ui({ ...props, ...next }));
  return { ...view, ...h, redraw };
}

const card = (id: string) =>
  document.querySelector(`[data-checklist-card="${id}"]`) as HTMLElement;
const meter = (id: string) => card(id).querySelector('[data-progress-fill]');

/** Opens the actions menu named for `description`. */
const openMenu = (description: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Actions for ${description}` }));
/** Opens the actions menu named for `description` and picks `label` from it. */
const chooseAction = (description: string, label: string) => {
  openMenu(description);
  fireEvent.click(screen.getByRole('menuitem', { name: label }));
};

/** Clicks an item's text to rename it inline, types `to` and presses `key`. */
const renameInline = (text: string, to: string, key = 'Enter') => {
  fireEvent.click(screen.getByText(text));
  const input = screen.getByRole('textbox', { name: `Rename ${text}` });
  fireEvent.change(input, { target: { value: to } });
  fireEvent.keyDown(input, { key });
};

describe('ChecklistGrid', () => {
  it('should meter the task children only, leaving notes out of the count', () => {
    renderGrid();
    // One of two tasks done; the note child is not progress.
    expect(within(card('p1')).getByText('1/2')).toBeTruthy();
    expect(meter('p1')!.getAttribute('style')).toContain('50%');
  });

  it('should say what a notes-only block holds, having no progress to show', () => {
    renderGrid();
    expect(within(card('p3')).getByText('2 notes')).toBeTruthy();
    expect(meter('p3')).toBeNull();
  });

  it('should give a block with no steps no meter and nothing to fold', () => {
    renderGrid();
    expect(meter('p2')).toBeNull();
    expect(
      within(card('p2')).queryByRole('button', { name: /^(Collapse|Expand)/ })
    ).toBeNull();
  });

  it('should fold a block to its head and meter when collapsed', () => {
    renderGrid({ collapsedIds: new Set(['p1']) });
    expect(screen.queryByText('goroutines')).toBeNull();
    // The meter stays: a folded block still says how far along it is.
    expect(within(card('p1')).getByText('1/2')).toBeTruthy();
  });

  it('should ask its parent to fold when the chevron is used', () => {
    const { onToggleCollapsed } = renderGrid();
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Learn Go' }));
    expect(onToggleCollapsed).toHaveBeenCalledWith('p1');
  });

  it('should add a step into the block it was typed in, no Tab needed', async () => {
    const { onAddChild } = renderGrid();
    fireEvent.click(within(card('p2')).getByRole('button', { name: /add step/i }));
    const input = within(card('p2')).getByRole('textbox', {
      name: 'Add a step to Book flights',
    });
    fireEvent.change(input, { target: { value: 'check passport' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(onAddChild).toHaveBeenCalledWith('p2', 'check passport')
    );
    // Cleared but still open, so steps can be entered back to back.
    await waitFor(() => expect((input as HTMLInputElement).value).toBe(''));
  });

  it('should offer no step composer on a note block', () => {
    renderGrid();
    expect(
      within(card('p3')).queryByRole('button', { name: /add step/i })
    ).toBeNull();
  });

  it.each([
    ['rename an item in place on Enter', 'Enter', [['c2', 'channels, buffered']]],
    ['drop a rename on Escape', 'Escape', []],
  ])('should %s', (_what, key, calls) => {
    const { onRename } = renderGrid();
    renameInline('channels', 'channels, buffered', key);
    expect(onRename.mock.calls).toEqual(calls);
  });

  it('should check a step off through the same handler the list uses', () => {
    const { onToggleDone } = renderGrid();
    fireEvent.click(screen.getByLabelText('Mark channels done'));
    expect(onToggleDone).toHaveBeenCalledWith('c2');
  });
});

/**
 * The completion nudge (FS-FSFEC R10–R14): a milestone whose task steps are
 * all done says so and offers to close itself. It is only ever an offer; the
 * milestone's `done` is set by a person, through the checkbox's own handler.
 */
describe('ChecklistGrid completion nudge', () => {
  const milestone = (
    done: boolean[],
    extra: Partial<ChecklistItem> = {},
    notes = 0
  ) => ({
    item: mk('m1', 'Ship v1', extra),
    children: [
      ...done.map((d, i) =>
        mk(`s${i}`, `step ${i}`, { done: d, parentId: 'm1' })
      ),
      ...Array.from({ length: notes }, (_, i) =>
        mk(`n${i}`, `note ${i}`, { type: 'note', parentId: 'm1' })
      ),
    ],
  });

  const nudge = () =>
    card('m1').querySelector('[data-completion-nudge]') as HTMLElement | null;
  const complete = () => card('m1').hasAttribute('data-complete');
  const notNow = () =>
    fireEvent.click(within(nudge()!).getByRole('button', { name: 'Not now, Ship v1' }));

  it('should offer to close a milestone whose task steps are all done', () => {
    const { onToggleDone } = renderGrid({
      groups: [milestone([true, true], {}, 1)],
    });

    // Full meter, a glow, and the offer.
    expect(within(card('m1')).getByText('2/2')).toBeTruthy();
    expect(meter('m1')!.getAttribute('style')).toContain('100%');
    expect(complete()).toBe(true);
    expect(nudge()).not.toBeNull();

    fireEvent.click(
      within(nudge()!).getByRole('button', { name: 'Close Ship v1' })
    );
    // The checkbox's own path: optimistic, reverting on failure upstream.
    expect(onToggleDone).toHaveBeenCalledTimes(1);
    expect(onToggleDone).toHaveBeenCalledWith('m1');
  });

  it('should hold a dismissal until the milestone\'s progress changes', () => {
    const { redraw, onToggleDone } = renderGrid({
      groups: [milestone([true, true])],
    });
    const draw = (groups: ReturnType<typeof milestone>[]) => redraw({ groups });

    notNow();
    expect(nudge()).toBeNull();
    // Still complete, just not nagging.
    expect(complete()).toBe(true);

    // Closed and reopened at the same progress: still dismissed.
    draw([milestone([true, true], { done: true })]);
    draw([milestone([true, true])]);
    expect(nudge()).toBeNull();

    // Untick, re-tick: the progress moved, so the offer comes back.
    draw([milestone([true, false])]);
    expect(nudge()).toBeNull();
    draw([milestone([true, true])]);
    expect(nudge()).not.toBeNull();
    expect(onToggleDone).not.toHaveBeenCalled();
  });

  it('should show a dismissed nudge again after a remount: dismissal is memory only', () => {
    const first = renderGrid({ groups: [milestone([true, true])] });
    notNow();
    expect(nudge()).toBeNull();
    first.unmount();

    renderGrid({ groups: [milestone([true, true])] });
    expect(nudge()).not.toBeNull();
  });

  // No task steps: no children at all, or only note children (R7).
  it.each([
    ['no children', 0],
    ['only note children', 2],
  ])('should never nudge a milestone with %s, which keeps its manual tick', (_what, notes) => {
    renderGrid({ groups: [milestone([], {}, notes)] });
    expect(nudge()).toBeNull();
    expect(complete()).toBe(false);
    expect(screen.getByLabelText('Mark Ship v1 done')).toBeTruthy();
  });

  it('should never nudge a note card, nor give it a checkbox', () => {
    renderGrid({
      groups: [
        {
          item: mk('m1', 'Ideas', { type: 'note' }),
          children: [mk('s0', 'done task', { done: true, parentId: 'm1' })],
        },
      ],
    });
    expect(nudge()).toBeNull();
    expect(screen.queryByLabelText('Mark Ideas done')).toBeNull();
  });

  it('should end the complete state when a step is added, and never close on its own', () => {
    const { redraw, onToggleDone } = renderGrid({
      groups: [milestone([true, true])],
    });
    expect(nudge()).not.toBeNull();

    redraw({ groups: [milestone([true, true, false])] });
    expect(nudge()).toBeNull();
    expect(complete()).toBe(false);
    expect(within(card('m1')).getByText('2/3')).toBeTruthy();
    expect(onToggleDone).not.toHaveBeenCalled();
  });

  it('should keep a closed milestone in place, faded, with no offer left to make', () => {
    renderGrid({
      groups: [
        { item: mk('a', 'First'), children: [] },
        milestone([true, true], { done: true }),
        { item: mk('z', 'Last'), children: [] },
      ],
    });
    const order = Array.from(
      document.querySelectorAll('[data-checklist-card]')
    ).map((el) => el.getAttribute('data-checklist-card'));
    expect(order).toEqual(['a', 'm1', 'z']);
    expect(nudge()).toBeNull();
    // Still hand-settable: reopening goes through the same checkbox (R9).
    expect(
      (screen.getByLabelText('Mark Ship v1 done') as HTMLElement).getAttribute(
        'data-state'
      )
    ).toBe('checked');
  });

  it('should still nudge a folded milestone: the offer is about the card, not its steps', () => {
    renderGrid({
      groups: [milestone([true, true])],
      collapsedIds: new Set(['m1']),
    });
    expect(nudge()).not.toBeNull();
  });
});

describe('ChecklistGrid traced milestone (FS-FSFEC R33)', () => {
  const traced = () =>
    Array.from(document.querySelectorAll('[data-traced]')).map((el) =>
      el.getAttribute('data-checklist-card')
    );

  it('should mark only the traced card, with a star', () => {
    renderGrid({ tracedId: 'p2' });

    expect(traced()).toEqual(['p2']);
    expect(card('p2').querySelector('[data-traced-mark]')?.textContent).toBe('✦');
    expect(card('p1').querySelector('[data-traced-mark]')).toBeNull();
  });

  it('should mark nothing when nothing is traced', () => {
    renderGrid();

    expect(traced()).toEqual([]);
    expect(document.querySelector('[data-traced-mark]')).toBeNull();
  });
});

describe('ChecklistGrid the way into a milestone (FS-043WP R5–R7)', () => {
  const href = (id: string) => `/plan/plan-1/m/${id}`;

  it('should give every milestone card a real link to its page, named for it', () => {
    renderGrid({ milestoneHref: href });
    expect(
      within(card('p1')).getByRole('link', { name: 'Open Learn Go' })
    ).toHaveAttribute('href', '/plan/plan-1/m/p1');
    expect(
      within(card('p2')).getByRole('link', { name: 'Open Book flights' })
    ).toHaveAttribute('href', '/plan/plan-1/m/p2');
  });

  it('should give a closed milestone its link too: it is still a milestone', () => {
    renderGrid({
      milestoneHref: href,
      groups: [{ item: mk('p4', 'Done thing', { done: true }), children: [] }],
    });
    expect(
      within(card('p4')).getByRole('link', { name: 'Open Done thing' })
    ).toBeInTheDocument();
  });

  it('should give note cards and steps no milestone link', () => {
    renderGrid({ milestoneHref: href });
    expect(within(card('p3')).queryByRole('link')).toBeNull();
    // p1's links are its own Open and, its done step being folded on the
    // bounded card, the done line to the same page (FS-FSFEC R53); its steps
    // carry none.
    expect(
      within(card('p1')).getAllByRole('link').map((a) => a.getAttribute('aria-label'))
    ).toEqual(['Open Learn Go', '1 done step: open Learn Go']);
  });

  it("should offer Open in a milestone card menu, handing the milestone to the caller's navigation", () => {
    const onOpenMilestone = vi.fn();
    renderGrid({ milestoneHref: href, onOpenMilestone });
    chooseAction('Learn Go', 'Open');
    expect(onOpenMilestone).toHaveBeenCalledWith('p1');
  });

  // An open step: on the bounded card p1's done step is folded and has no
  // menu at all (FS-FSFEC R53, R55).
  it.each([
    ['a step', 'channels'],
    ['a note card', 'Reading list'],
  ])('should not offer Open in %s menu', (_why, description) => {
    renderGrid({ milestoneHref: href });
    openMenu(description);
    expect(screen.queryByRole('menuitem', { name: 'Open' })).toBeNull();
  });

  it("should still rename when a card's title is clicked", () => {
    const onOpenMilestone = vi.fn();
    const { onRename } = renderGrid({ milestoneHref: href, onOpenMilestone });
    renameInline('Learn Go', 'Learn Go well');
    expect(onRename).toHaveBeenCalledWith('p1', 'Learn Go well');
    expect(onOpenMilestone).not.toHaveBeenCalled();
  });

  it('should never show why a milestone matters on its card (FS-043WP R25)', () => {
    renderGrid({
      milestoneHref: href,
      groups: [
        {
          item: mk('p1', 'Learn Go', { intention: 'to build the backend' }),
          children: [],
        },
      ],
    });
    expect(screen.queryByText(/to build the backend/)).toBeNull();
    expect(screen.queryByText(/why does this matter/i)).toBeNull();
  });
});

describe('ChecklistGrid duplicate (FS-F6AEE R14, R16)', () => {
  it.each([
    ['a milestone card', 'Learn Go', 'p1'],
    ['a note card', 'Reading list', 'p3'],
    ['a step in a milestone card', 'channels', 'c2'],
    ['a step in a note card', 'DDIA', 'c4'],
  ])('should hand %s to the caller to duplicate', (_why, description, id) => {
    const onDuplicate = vi.fn();
    renderGrid({ onDuplicate });
    chooseAction(description, 'Duplicate');
    expect(onDuplicate).toHaveBeenCalledWith(id);
  });

  it('should offer no Duplicate when the caller hands none over', () => {
    renderGrid();
    openMenu('Learn Go');
    expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).toBeNull();
  });

  it('should never offer Duplicate on an archived item (R15)', () => {
    renderGrid({
      onDuplicate: vi.fn(),
      groups: [
        {
          item: mk('p1', 'Learn Go', { archived: true }),
          children: [mk('c1', 'goroutines', { parentId: 'p1', archived: true })],
        },
      ],
    });
    openMenu('Learn Go');
    expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    openMenu('goroutines');
    expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).toBeNull();
  });

  it('should leave a copy card untraced: tracing follows only the composer', () => {
    const { redraw } = renderGrid({ tracedId: 'p1', onDuplicate: vi.fn() });
    const copy = {
      item: mk('d1', 'Learn Go'),
      children: [mk('dc1', 'goroutines', { parentId: 'd1' })],
    };
    redraw({ groups: [GROUPS[0], copy, ...GROUPS.slice(1)] });
    expect(card('p1').hasAttribute('data-traced')).toBe(true);
    expect(card('d1').hasAttribute('data-traced')).toBe(false);
  });
});

describe('ChecklistGrid notes on paper (FS-PGG2N R10, R11, R47, R48)', () => {
  const noteGroups = [
    {
      item: mk('n1', 'The whole long body\nwith a second line', {
        type: 'note',
        summary: 'The gist',
      }),
      children: [],
    },
    {
      item: mk('n2', 'First line\nsecond line', { type: 'note' }),
      children: [],
    },
    {
      item: mk('m1', 'Learn Go'),
      children: [
        mk('s1', 'a task step', { parentId: 'm1' }),
        mk('s2', 'a child note\nover two lines', {
          parentId: 'm1',
          type: 'note',
          summary: 'child gist',
        }),
      ],
    },
  ];

  const textOf = (id: string) =>
    document.querySelector(`[data-note-text="${id}"]`) as HTMLElement;

  it('should show the summary on a note card, not the body', () => {
    renderGrid({ groups: noteGroups });
    expect(within(card('n1')).getByText('The gist')).toBeInTheDocument();
    expect(within(card('n1')).queryByText(/whole long body/)).toBeNull();
  });

  it('should show the body, line breaks kept, when a note has no summary', () => {
    renderGrid({ groups: noteGroups });
    expect(textOf('n2').textContent).toBe('First line\nsecond line');
  });

  it("should show a child note row's summary, not its body", () => {
    renderGrid({ groups: noteGroups });
    expect(textOf('s2').textContent).toBe('child gist');
  });

  it("should name a note's menu by its card text's first line (R11)", () => {
    renderGrid({ groups: noteGroups });
    expect(
      screen.getByRole('button', { name: 'Actions for First line' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Actions for The gist' })
    ).toBeInTheDocument();
  });
});

describe('ChecklistGrid ways into a note (FS-PGG2N R12–R14)', () => {
  const noteHref = (id: string) => `/plan/p/n/${id}`;
  const milestoneHref = (id: string) => `/plan/p/m/${id}`;
  const groups = [
    { item: mk('n1', 'Launch ideas\nA waitlist', { type: 'note' }), children: [] },
    {
      item: mk('m1', 'Learn Go'),
      children: [
        mk('s1', 'a task step', { parentId: 'm1' }),
        mk('s2', 'a child note', { parentId: 'm1', type: 'note', summary: 'child gist' }),
      ],
    },
  ];

  it('should make the whole note card a link named for its first line', () => {
    renderGrid({ groups, noteHref, milestoneHref });
    const link = within(card('n1')).getByRole('link', { name: 'Open note: Launch ideas' });
    expect(link.getAttribute('href')).toBe('/plan/p/n/n1');
  });

  it("should keep the card's menu and its entries clear of the link", () => {
    const onEditNote = vi.fn();
    renderGrid({ groups, noteHref, onEditNote });
    const menu = screen.getByRole('button', { name: 'Actions for Launch ideas' });
    expect(menu.closest('a')).toBeNull();
    fireEvent.click(menu);
    expect(screen.getAllByRole('menuitem').map((r) => r.textContent)).toEqual([
      'Set dates',
      'Rename',
      'Make a task',
      'Archive',
      'Delete',
    ]);
  });

  it("should open the note page in writing mode from a note's menu Rename (R14)", () => {
    const onEditNote = vi.fn();
    const { onRename } = renderGrid({ groups, noteHref, onEditNote });
    chooseAction('Launch ideas', 'Rename');
    expect(onEditNote).toHaveBeenCalledWith('n1');
    expect(screen.queryByRole('textbox', { name: /^Rename/ })).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
  });

  it('should never rename a note inline when its text is clicked', () => {
    renderGrid({ groups, noteHref });
    fireEvent.click(screen.getByText(/Launch ideas/));
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it("should make a child note row's text a link to its page (R13)", () => {
    renderGrid({ groups, noteHref, milestoneHref });
    const link = within(card('m1')).getByRole('link', { name: 'child gist' });
    expect(link.getAttribute('href')).toBe('/plan/p/n/s2');
  });

  it('should still rename task steps and milestone titles inline', () => {
    const { onRename } = renderGrid({ groups, noteHref, milestoneHref });
    renameInline('a task step', 'a better step');
    expect(onRename).toHaveBeenCalledWith('s1', 'a better step');

    fireEvent.click(screen.getByText('Learn Go'));
    expect(screen.getByRole('textbox', { name: 'Rename Learn Go' })).toBeInTheDocument();
  });

  it("should keep a task's menu Rename inline", () => {
    const onEditNote = vi.fn();
    renderGrid({ groups, noteHref, onEditNote, milestoneHref });
    chooseAction('a task step', 'Rename');
    expect(onEditNote).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Rename a task step' })).toBeInTheDocument();
  });
});

describe('ChecklistGrid bounded milestone card (FS-FSFEC §Change: bounded milestone card)', () => {
  const href = (id: string) => `/plan/plan-1/m/${id}`;
  const STEP_CLAMP = clampClass(NOTE_ROW_LINES);

  /** A milestone `m` whose steps are `steps`, each `[id, done | 'note']`, in plan order. */
  const milestone = (steps: Array<[string, boolean | 'note']>, title = 'Learn Go') => [
    {
      item: mk('m', title),
      children: steps.map(([id, kind]) =>
        mk(id, `step ${id}`, {
          parentId: 'm',
          ...(kind === 'note' ? { type: 'note' as const } : { done: kind }),
        })
      ),
    },
  ];
  /** 14 done and 8 open task steps, interleaved: every third one is open. */
  const BIG = milestone(
    Array.from({ length: 22 }, (_, i): [string, boolean] => [`s${i}`, i % 3 !== 0])
  );
  const OPEN = ['s0', 's3', 's6', 's9', 's12', 's15', 's18', 's21'];

  const stepTexts = () =>
    Array.from(card('m').querySelectorAll('li'))
      .map((li) => li.textContent ?? '')
      .filter((t) => t.startsWith('step '));
  const doneLink = () => within(card('m')).queryByRole('link', { name: /done steps?: open/ });
  const moreLink = () => within(card('m')).queryByRole('link', { name: /more steps?: open/ });

  it('should fold the done steps, draw the first five open ones and link the rest', () => {
    renderGrid({ groups: BIG, milestoneHref: href });

    expect(stepTexts()).toEqual(OPEN.slice(0, 5).map((id) => `step ${id}`));
    const done = within(card('m')).getByRole('link', { name: '14 done steps: open Learn Go' });
    const more = within(card('m')).getByRole('link', { name: '3 more steps: open Learn Go' });
    expect(done).toHaveTextContent('✓ 14 done');
    expect(more).toHaveTextContent('+3 more →');
    expect(done).toHaveAttribute('href', '/plan/plan-1/m/m');
    expect(more).toHaveAttribute('href', '/plan/plan-1/m/m');

    // Done line, then the rows, then the overflow, then the composer.
    const order = [done, screen.getByText('step s0'), screen.getByText('step s12'), more,
      screen.getByRole('button', { name: 'add step' })];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy();
    }
  });

  it('should name the done line and the overflow link in the singular at one (R53, R54)', () => {
    // 1 done, then 6 open: one folded, one past the window.
    renderGrid({
      groups: milestone([['d', true], ...['a', 'b', 'c', 'e', 'f', 'g'].map(
        (id): [string, boolean] => [id, false])]),
      milestoneHref: href,
    });
    expect(within(card('m')).getByRole('link', { name: '1 done step: open Learn Go' }))
      .toHaveTextContent('✓ 1 done');
    expect(within(card('m')).getByRole('link', { name: '1 more step: open Learn Go' }))
      .toHaveTextContent('+1 more →');
  });

  it('should render no checkbox, menu or grip for a step it does not draw', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    for (const hidden of ['step s1', 'step s15']) {
      expect(screen.queryByRole('checkbox', { name: `Mark ${hidden} done` })).toBeNull();
      expect(screen.queryByRole('button', { name: `Actions for ${hidden}` })).toBeNull();
      expect(screen.queryByRole('button', { name: `Reorder ${hidden}` })).toBeNull();
    }
    expect(screen.getByRole('button', { name: 'Reorder step s0' })).toBeInTheDocument();
  });

  it('should count note steps as open rows', () => {
    renderGrid({
      groups: milestone([
        ['t1', false], ['n1', 'note'], ['t2', false], ['n2', 'note'],
        ['n3', 'note'], ['t3', false], ['n4', 'note'],
      ]),
      milestoneHref: href,
    });
    expect(stepTexts()).toEqual(['step t1', 'step n1', 'step t2', 'step n2', 'step n3']);
    expect(moreLink()).toHaveTextContent('+2 more →');
    expect(doneLink()).toBeNull();
  });

  it('should draw the done line alone when five or fewer rows are open', () => {
    renderGrid({
      groups: milestone([['a', true], ['b', false], ['c', true], ['d', false]]),
      milestoneHref: href,
    });
    expect(stepTexts()).toEqual(['step b', 'step d']);
    expect(doneLink()).toHaveTextContent('✓ 2 done');
    expect(moreLink()).toBeNull();
  });

  it('should draw the overflow link alone when nothing is done', () => {
    renderGrid({
      groups: milestone(Array.from({ length: 7 }, (_, i): [string, boolean] => [`o${i}`, false])),
      milestoneHref: href,
    });
    expect(stepTexts()).toHaveLength(5);
    expect(moreLink()).toHaveTextContent('+2 more →');
    expect(doneLink()).toBeNull();
  });

  it('should draw every step of a small card, as today', () => {
    renderGrid({
      groups: milestone([['a', false], ['b', 'note'], ['c', false], ['d', false], ['e', false]]),
      milestoneHref: href,
    });
    expect(stepTexts()).toEqual(['step a', 'step b', 'step c', 'step d', 'step e']);
    expect(doneLink()).toBeNull();
    expect(moreLink()).toBeNull();
  });

  it("should clamp a task step's text to two lines, and rename it in full", () => {
    const long = 'a long step that runs on well past what two lines of a card can hold';
    renderGrid({
      groups: [{ item: mk('m', 'Learn Go'), children: [mk('s', long, { parentId: 'm' })] }],
      milestoneHref: href,
    });
    const text = within(card('m')).getByText(/a long step/);
    expect(text).toHaveClass(STEP_CLAMP, 'whitespace-pre-line', 'break-words');
    // The milestone's own title is not clamped.
    expect(within(card('m')).getByText('Learn Go')).not.toHaveClass(STEP_CLAMP);

    fireEvent.click(text);
    expect(screen.getByRole('textbox', { name: `Rename ${long}` })).toHaveValue(long);
  });

  it('should meter every task step, folded and hidden ones included', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    expect(within(card('m')).getByText('14/22')).toBeInTheDocument();
  });

  it('should fold every step of an all-done milestone and still offer to close it', () => {
    renderGrid({ groups: milestone([['a', true], ['b', true]]), milestoneHref: href });
    expect(stepTexts()).toEqual([]);
    expect(doneLink()).toHaveTextContent('✓ 2 done');
    expect(meter('m')!.getAttribute('style')).toContain('100%');
    expect(card('m').querySelector('[data-completion-nudge]')).not.toBeNull();
  });

  it('should draw no done line or overflow on a collapsed card', () => {
    renderGrid({ groups: BIG, milestoneHref: href, collapsedIds: new Set(['m']) });
    expect(stepTexts()).toEqual([]);
    expect(doneLink()).toBeNull();
    expect(moreLink()).toBeNull();
  });

  it('should draw every step of a milestone card given no page link', () => {
    renderGrid({ groups: BIG });
    expect(stepTexts()).toHaveLength(22);
    expect(doneLink()).toBeNull();
    expect(moreLink()).toBeNull();
  });

  it('should draw every step of a note card', () => {
    const steps = Array.from({ length: 8 }, (_, i) =>
      mk(`n${i}`, `step n${i}`, { type: 'note', parentId: 'm' })
    );
    renderGrid({
      groups: [{ item: mk('m', 'Reading list', { type: 'note' }), children: steps }],
      milestoneHref: href,
    });
    expect(stepTexts()).toHaveLength(8);
    expect(moreLink()).toBeNull();
  });

  it("should draw today's card with the flag off: every step, no lines, no clamp", () => {
    const { unmount } = renderGrid({ groups: BIG, milestoneHref: href, boundedCards: false });
    expect(stepTexts()).toHaveLength(22);
    expect(doneLink()).toBeNull();
    expect(moreLink()).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Mark step s1 done' })).toBeInTheDocument();
    for (const id of BIG[0].children.map((c) => c.id)) {
      const text = screen.getByText(`step ${id}`);
      expect(text).not.toHaveClass(STEP_CLAMP);
      expect(text).not.toHaveClass('whitespace-pre-line');
      expect(text).not.toHaveClass('break-words');
    }
    // Row for row, the steps match a card with no page link, which draws as
    // today (R48): the flag changes nothing on them.
    const steps = card('m').querySelector('ul')!.outerHTML;
    unmount();
    renderGrid({ groups: BIG });
    expect(card('m').querySelector('ul')!.outerHTML).toBe(steps);
  });

  describe('kept steps (R56, R57)', () => {
    /** BIG with `id`'s done state set to `done`, as the caller's tick would. */
    const bigWith = (id: string, done: boolean) => [
      { ...BIG[0], children: BIG[0].children.map((c) => (c.id === id ? { ...c, done } : c)) },
    ];
    const tick = (id: string) =>
      fireEvent.click(screen.getByRole('checkbox', { name: `Mark step ${id} done` }));

    it('should keep a step ticked in the window drawn, struck through, and let the next open row in', () => {
      const { redraw, onToggleDone } = renderGrid({ groups: BIG, milestoneHref: href });

      tick('s0');
      expect(onToggleDone).toHaveBeenCalledWith('s0');
      redraw({ groups: bigWith('s0', true) });

      expect(stepTexts()).toEqual(['s0', 's3', 's6', 's9', 's12', 's15'].map((id) => `step ${id}`));
      expect(screen.getByText('step s0')).toHaveClass('line-through');
      expect(moreLink()).toHaveTextContent('+2 more →');
      // s0 is drawn, so the done line does not count it twice (R53).
      expect(doneLink()).toHaveTextContent('✓ 14 done');
    });

    it('should keep a step drawn, as an open row, when it is unticked again or its tick fails', () => {
      const { redraw } = renderGrid({ groups: BIG, milestoneHref: href });
      tick('s0');
      redraw({ groups: bigWith('s0', true) });
      // Unticked, or the tick failed and reverted: the caller's state is back
      // where it began, and nothing that joined the card leaves it.
      tick('s0');
      redraw({ groups: BIG });

      expect(stepTexts()).toEqual(['s0', 's3', 's6', 's9', 's12', 's15'].map((id) => `step ${id}`));
      expect(screen.getByRole('checkbox', { name: 'Mark step s0 done' })).not.toBeChecked();
      expect(screen.getByText('step s0')).not.toHaveClass('line-through');
      expect(moreLink()).toHaveTextContent('+2 more →');
      expect(doneLink()).toHaveTextContent('✓ 14 done');
    });

    it('should keep a step the caller marks as arriving: an add or a copy, even mid-window', () => {
      // A copy of s3 lands right after it, as Duplicate places it; the card's
      // composer and the new-milestone composer append theirs. All arrive the
      // same way, flagged for a moment in `arriving`.
      const copy = mk('s3c', 'step s3c', { parentId: 'm' });
      const children = [...BIG[0].children];
      children.splice(children.findIndex((c) => c.id === 's3') + 1, 0, copy);
      const withCopy = [{ ...BIG[0], children }];
      const { redraw } = renderGrid({ groups: BIG, milestoneHref: href });

      redraw({ groups: withCopy, arriving: { s3c: true } });
      redraw({ groups: withCopy, arriving: { s3c: false } });

      expect(stepTexts()).toEqual(
        ['s0', 's3', 's3c', 's6', 's9', 's12'].map((id) => `step ${id}`)
      );
      expect(moreLink()).toHaveTextContent('+3 more →');
    });

    it('should remember kept steps across pages, and forget them when the grid remounts', () => {
      // s0 ticked, and an open step appended during the visit (it arrives).
      const ticked = bigWith('s0', true)[0];
      const visited = [
        { ...ticked, children: [...ticked.children, mk('sx', 'step sx', { parentId: 'm' })] },
      ];
      const { redraw, unmount } = renderGrid({ groups: BIG, milestoneHref: href });
      tick('s0');
      redraw({ groups: bigWith('s0', true) });
      redraw({ groups: visited, arriving: { sx: true } });
      redraw({ groups: visited, arriving: { sx: false } });

      // Paging: another page's groups, then this one again, on the same grid.
      redraw({ groups: GROUPS });
      redraw({ groups: visited });
      expect(stepTexts()).toContain('step s0');
      expect(stepTexts()).toContain('step sx');
      expect(doneLink()).toHaveTextContent('✓ 14 done');
      expect(moreLink()).toHaveTextContent('+2 more →');

      // Reload, or list view and back: a new grid, which keeps nothing, the
      // arrived open step included: it hides behind "+N more" again.
      unmount();
      renderGrid({ groups: visited, milestoneHref: href });
      expect(stepTexts()).toEqual(['s3', 's6', 's9', 's12', 's15'].map((id) => `step ${id}`));
      expect(doneLink()).toHaveTextContent('✓ 15 done');
      expect(moreLink()).toHaveTextContent('+3 more →');
    });

    it('should not keep a step moved with Move down: it can leave the card (R61)', () => {
      const open = (ids: string[]) => milestone(ids.map((id): [string, boolean] => [id, false]));
      const onMoveDown = vi.fn();
      const { redraw } = renderGrid({
        groups: open(['o0', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6']),
        milestoneHref: href,
        moveProps: vi.fn((id: string) => (id === 'o4' ? { onMoveDown } : {})),
      });
      chooseAction('step o4', 'Move down');
      expect(onMoveDown).toHaveBeenCalled();

      // The caller swaps the window's last row with the hidden o5 below it.
      redraw({ groups: open(['o0', 'o1', 'o2', 'o3', 'o5', 'o4', 'o6']) });

      expect(stepTexts()).toEqual(['o0', 'o1', 'o2', 'o3', 'o5'].map((id) => `step ${id}`));
      expect(moreLink()).toHaveTextContent('+2 more →');
    });
  });
});
