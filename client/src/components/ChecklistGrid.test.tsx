import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import type { ChecklistItem } from '@/services/api';
import { clampClass, NOTE_ROW_LINES } from '@/lib/noteText';

import ChecklistGrid from './ChecklistGrid';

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
  });

  it('should fold a block to its head and meter when collapsed', () => {
    renderGrid({ collapsedIds: new Set(['p1']) });
    expect(screen.queryByText('goroutines')).toBeNull();
    // The meter stays: a folded block still says how far along it is.
    expect(within(card('p1')).getByText('1/2')).toBeTruthy();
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

  it('should rename an item in place on Enter', () => {
    const { onRename } = renderGrid();
    renameInline('channels', 'channels, buffered', 'Enter');
    expect(onRename).toHaveBeenCalledWith('c2', 'channels, buffered');
  });

  it('should drop a rename on Escape', () => {
    const { onRename } = renderGrid();
    renameInline('channels', 'channels, buffered', 'Escape');
    expect(onRename).not.toHaveBeenCalled();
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

  // No task steps, only note children: never an offer.
  it('should never nudge a milestone with only note children', () => {
    renderGrid({ groups: [milestone([], {}, 2)] });
    expect(nudge()).toBeNull();
    expect(complete()).toBe(false);
  });

  it('should never nudge a note card', () => {
    renderGrid({
      groups: [
        {
          item: mk('m1', 'Ideas', { type: 'note' }),
          children: [mk('s0', 'done task', { done: true, parentId: 'm1' })],
        },
      ],
    });
    expect(nudge()).toBeNull();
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

  it('should keep a closed milestone in place, with no offer left to make', () => {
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
  });
});

describe('ChecklistGrid traced milestone (FS-FSFEC R33)', () => {
  it('should mark only the traced card, with a star', () => {
    renderGrid({ tracedId: 'p2' });

    expect(card('p2').querySelector('[data-traced-mark]')?.textContent).toBe('✦');
    expect(card('p1').querySelector('[data-traced-mark]')).toBeNull();
  });
});

describe('ChecklistGrid match wash (FS-MKX8V R11)', () => {
  // The nearest washed box around a piece of text, if any.
  const washOf = (text: string) => screen.getByText(text).closest('[class~="bg-primary/20"]');

  it('should wash the matched step rows and a matched note card, never a card shown only for its step', () => {
    renderGrid({ matchedIds: new Set(['c2', 'p3']) });

    expect(washOf('channels')).not.toBeNull();
    expect(washOf('goroutines')).toBeNull();
    // Learn Go is shown for its step; its title row carries no wash, nor the card.
    expect(washOf('Learn Go')).toBeNull();
    expect(card('p1').className).not.toContain('bg-primary/20');
    expect(washOf('Reading list')).not.toBeNull();
    expect(washOf('DDIA')).toBeNull();
  });

  it("should wash a matched milestone's title row", () => {
    renderGrid({ matchedIds: new Set(['p1']) });
    expect(washOf('Learn Go')).not.toBeNull();
    expect(washOf('channels')).toBeNull();
  });
});

describe('ChecklistGrid the way into a milestone (FS-043WP R5–R7)', () => {
  const href = (id: string) => `/plan/plan-1/m/${id}`;
  // A click on the title is a click on a real <a>; jsdom cannot navigate and
  // says so later, under whichever test runs next. Stop it before it starts.
  const noNavigation = (e: MouseEvent) => e.preventDefault();
  beforeEach(() => document.addEventListener('click', noNavigation, true));
  afterEach(() => document.removeEventListener('click', noNavigation, true));

  it('should give every milestone card a real link to its page, named for it', () => {
    renderGrid({ milestoneHref: href });
    expect(
      within(card('p1')).getByRole('link', { name: 'Open Learn Go' })
    ).toHaveAttribute('href', '/plan/plan-1/m/p1');
    expect(
      within(card('p2')).getByRole('link', { name: 'Open Book flights' })
    ).toHaveAttribute('href', '/plan/plan-1/m/p2');
  });

  it('should give note cards and steps no milestone link', () => {
    renderGrid({ milestoneHref: href });
    expect(within(card('p3')).queryByRole('link')).toBeNull();
    // p1's only link is its own Open: it fits whole, so there is no chip
    // (FS-FSFEC R65), and its steps carry none.
    expect(
      within(card('p1')).getAllByRole('link').map((a) => a.getAttribute('aria-label'))
    ).toEqual(['Open Learn Go']);
  });

  it("should offer Open in a milestone card menu, handing the milestone to the caller's navigation", () => {
    const onOpenMilestone = vi.fn();
    renderGrid({ milestoneHref: href, onOpenMilestone });
    chooseAction('Learn Go', 'Open');
    expect(onOpenMilestone).toHaveBeenCalledWith('p1');
  });

  // Revised 2026-12-14 (R7, H2, H3): the title is the way in, never a rename.
  it("should open from the card's title and never rename on a click or double-click", () => {
    const { onRename } = renderGrid({ milestoneHref: href });
    const title = screen.getByText('Learn Go');
    expect(title.closest('a')).toHaveAttribute('aria-label', 'Open Learn Go');
    fireEvent.click(title);
    fireEvent.doubleClick(title);
    expect(screen.queryByRole('textbox', { name: 'Rename Learn Go' })).toBeNull();
    expect(onRename).not.toHaveBeenCalled();
  });

  it("should rename a milestone card inline from its menu, the input in the title's place (G21)", () => {
    const { onRename } = renderGrid({ milestoneHref: href });
    chooseAction('Learn Go', 'Rename');
    const input = within(card('p1')).getByRole('textbox', { name: 'Rename Learn Go' });
    expect(within(card('p1')).queryByRole('link', { name: 'Open Learn Go' })).toBeNull();
    fireEvent.change(input, { target: { value: 'Learn Go well' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onRename).toHaveBeenCalledWith('p1', 'Learn Go well');
  });

  it('should carry a decorative ↗ inside the title link, not a tab stop of its own (R42)', () => {
    renderGrid({ milestoneHref: href });
    const link = within(card('p1')).getByRole('link', { name: 'Open Learn Go' });
    const arrow = link.querySelector('svg');
    expect(arrow).toHaveAttribute('aria-hidden');
    expect(arrow).not.toHaveAttribute('tabindex');
  });

  // R42: the link keeps the done title's look. Its own classes must not
  // merge away the strike-through (tailwind-merge groups line-through with
  // no-underline and keeps the last).
  it("should keep a done milestone's strike-through and fade on its title link (R42)", () => {
    renderGrid({
      milestoneHref: href,
      groups: [{ item: mk('p1', 'Learn Go', { done: true }), children: [] }],
    });
    const link = within(card('p1')).getByRole('link', { name: 'Open Learn Go' });
    expect(link).toHaveClass('line-through', 'text-foreground/50');
  });

  // R47, H6: no page to open, so the click keeps its old job.
  it('should keep click-to-rename where there is no page: steps, archived cards, no address', () => {
    const { onRename, unmount } = renderGrid({ milestoneHref: href });
    renameInline('channels', 'channels, buffered');
    expect(onRename).toHaveBeenCalledWith('c2', 'channels, buffered');
    unmount();

    const noAddress = renderGrid();
    expect(within(card('p1')).queryByRole('link')).toBeNull();
    renameInline('Learn Go', 'Learn Go well');
    expect(noAddress.onRename).toHaveBeenCalledWith('p1', 'Learn Go well');
    noAddress.unmount();

    const archived = renderGrid({
      milestoneHref: href,
      groups: [{ item: mk('p1', 'Learn Go', { archived: true }), children: [] }],
    });
    expect(within(card('p1')).queryByRole('link')).toBeNull();
    renameInline('Learn Go', 'Learn Go well');
    expect(archived.onRename).toHaveBeenCalledWith('p1', 'Learn Go well');
  });
});

/**
 * The card head (FS-043WP R41–R46): checkbox, title, ✦, grip, then "..." last;
 * the collapse toggle moved off the head into the meter row.
 */
describe('ChecklistGrid card head (FS-043WP R41–R46)', () => {
  const href = (id: string) => `/plan/plan-1/m/${id}`;
  const head = (id: string) => card(id).firstElementChild as HTMLElement;
  const rowToggle = (id: string, name: RegExp) =>
    within(card(id)).queryByRole('button', { name });

  it('should end the head with the item menu, and carry no open icon or chevron there', () => {
    renderGrid({ milestoneHref: href, tracedId: 'p1' });
    const controls = [...head('p1').querySelectorAll('a, button, input')].map((el) =>
      el.getAttribute('aria-label')
    );
    expect(controls).toEqual([
      'Mark Learn Go done',
      'Open Learn Go',
      'Reorder Learn Go',
      'Actions for Learn Go',
    ]);
    // ✦ sits after the title, before the grip.
    const mark = head('p1').querySelector('[data-traced-mark]')!;
    const grip = within(head('p1')).getByRole('button', { name: 'Reorder Learn Go' });
    expect(mark.compareDocumentPosition(grip) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('should fold and unfold a card with steps from its meter row', () => {
    const { onToggleCollapsed, onToggleDone, onRename, redraw } = renderGrid({
      milestoneHref: href,
    });
    const row = rowToggle('p1', /^Collapse Learn Go$/)!;
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(within(row).getByText('1/2')).toBeInTheDocument();
    expect(row.querySelector('svg')).toHaveAttribute('aria-hidden');
    fireEvent.click(row);
    expect(onToggleCollapsed).toHaveBeenCalledWith('p1');
    expect(onToggleDone).not.toHaveBeenCalled();
    expect(onRename).not.toHaveBeenCalled();

    redraw({ collapsedIds: new Set(['p1']) });
    expect(rowToggle('p1', /^Expand Learn Go$/)).toHaveAttribute('aria-expanded', 'false');
  });

  // G19 names the row for its action, so the progress and the date it shows
  // are read out as its description instead of being lost under the name.
  it("should describe the meter row with its progress, and its date when there is one", () => {
    const year = new Date().getFullYear();
    renderGrid({
      milestoneHref: href,
      groups: [
        {
          item: mk('p1', 'Learn Go', { dueDate: `${year}-03-09` }),
          children: GROUPS[0].children,
        },
        GROUPS[2],
      ],
    });
    const row = rowToggle('p1', /^Collapse Learn Go$/)!;
    expect(row).toHaveAccessibleDescription('1/2 Mar 9');
    expect(rowToggle('p3', /^Collapse Reading list$/)).toHaveAccessibleDescription('2 notes');
  });

  it('should give a card with no steps no toggle, and no toggle at all while searching', () => {
    const { unmount } = renderGrid({ milestoneHref: href });
    expect(rowToggle('p2', /^(Collapse|Expand) /)).toBeNull();
    unmount();
    renderGrid({ milestoneHref: href, searching: true });
    expect(rowToggle('p1', /^(Collapse|Expand) /)).toBeNull();
    expect(within(card('p1')).getByText('1/2')).toBeInTheDocument();
  });

  it("should toggle a note card's row above its stretched link, the link unchanged (R46)", () => {
    const { onToggleCollapsed } = renderGrid({
      milestoneHref: href,
      noteHref: (id) => `/plan/plan-1/n/${id}`,
    });
    const row = rowToggle('p3', /^Collapse Reading list$/)!;
    expect(row.closest('a')).toBeNull();
    expect(row).toHaveClass('relative', 'z-10');
    fireEvent.click(row);
    expect(onToggleCollapsed).toHaveBeenCalledWith('p3');
    expect(
      within(card('p3')).getByRole('link', { name: 'Open note: Reading list' })
    ).toHaveAttribute('href', '/plan/plan-1/n/p3');
  });
});

describe('ChecklistGrid duplicate (FS-F6AEE R14, R16)', () => {
  it('should hand a milestone card to the caller to duplicate', () => {
    const onDuplicate = vi.fn();
    renderGrid({ onDuplicate });
    chooseAction('Learn Go', 'Duplicate');
    expect(onDuplicate).toHaveBeenCalledWith('p1');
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
});

describe('ChecklistGrid create drawing (FS-KP5R3 R221)', () => {
  it('should hand a milestone card and a note card to the caller, and offer it on no step or archived card', () => {
    const onCreateDrawing = vi.fn();
    const { unmount } = renderGrid({ onCreateDrawing });
    chooseAction('Learn Go', 'Create drawing');
    chooseAction('Reading list', 'Create drawing');
    expect(onCreateDrawing.mock.calls).toEqual([['p1'], ['p3']]);
    openMenu('goroutines');
    expect(screen.queryByRole('menuitem', { name: 'Create drawing' })).toBeNull();
    unmount();

    renderGrid({ onCreateDrawing, groups: [{ item: mk('p1', 'Learn Go', { archived: true }), children: [] }] });
    openMenu('Learn Go');
    expect(screen.queryByRole('menuitem', { name: 'Create drawing' })).toBeNull();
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

  it("should keep the card's menu clear of the link", () => {
    renderGrid({ groups, noteHref });
    const menu = screen.getByRole('button', { name: 'Actions for Launch ideas' });
    expect(menu.closest('a')).toBeNull();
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
});

describe('ChecklistGrid fit-first milestone card (FS-FSFEC §Change: fit-first milestone card)', () => {
  const href = (id: string) => `/plan/plan-1/m/${id}`;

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
  /** `done` done steps d0…, then `open` open ones o0…. */
  const counted = (done: number, open: number) =>
    milestone([
      ...Array.from({ length: done }, (_, i): [string, boolean] => [`d${i}`, true]),
      ...Array.from({ length: open }, (_, i): [string, boolean] => [`o${i}`, false]),
    ]);
  /** 14 done and 8 open task steps, interleaved: every third one is open. */
  const BIG = milestone(
    Array.from({ length: 22 }, (_, i): [string, boolean] => [`s${i}`, i % 3 !== 0])
  );
  const OPEN = ['s0', 's3', 's6', 's9', 's12', 's15', 's18', 's21'];
  /** BIG with `id` ticked, as the caller's tick would hand it back. */
  const bigTicked = (id: string) => [
    { ...BIG[0], children: BIG[0].children.map((c) => (c.id === id ? { ...c, done: true } : c)) },
  ];

  const STEP_CLAMP = clampClass(NOTE_ROW_LINES);

  /** The drawn steps' texts; a row folding out is not drawn. */
  const stepTexts = () =>
    Array.from(card('m').querySelectorAll('li:not([data-folding])'))
      .map((li) => li.textContent ?? '')
      .filter((t) => t.startsWith('step '));
  const folding = () =>
    Array.from(card('m').querySelectorAll('[data-folding]')).map((li) =>
      li.getAttribute('data-folding')
    );
  const chip = () => within(card('m')).queryByRole('link', { name: /done steps?: open/ });
  const moreLink = () => within(card('m')).queryByRole('link', { name: /more steps?: open/ });
  const toggle = () => within(card('m')).queryByRole('button', { name: /^(Show|Hide) done steps/ });

  it('should draw a card that fits whole, done steps crossed out in place', () => {
    renderGrid({ groups: counted(3, 4), milestoneHref: href });
    expect(stepTexts()).toEqual(['d0', 'd1', 'd2', 'o0', 'o1', 'o2', 'o3'].map((id) => `step ${id}`));
    expect(screen.getByText('step d0')).toHaveClass('line-through');
    expect(chip()).toBeNull();
    expect(moreLink()).toBeNull();
  });

  it('should fold the done steps only when that is what makes the card fit', () => {
    renderGrid({ groups: counted(3, 5), milestoneHref: href });
    expect(stepTexts()).toEqual(['o0', 'o1', 'o2', 'o3', 'o4'].map((id) => `step ${id}`));
    expect(chip()).toHaveTextContent('3 done');
    expect(moreLink()).toBeNull();
  });

  it('should fold, draw five open rows, fade the last and count the rest', () => {
    renderGrid({ groups: BIG, milestoneHref: href });

    expect(stepTexts()).toEqual(OPEN.slice(0, 5).map((id) => `step ${id}`));
    const done = within(card('m')).getByRole('link', { name: '14 done steps: open Learn Go' });
    const more = within(card('m')).getByRole('link', { name: '3 more steps: open Learn Go' });
    expect(done).toHaveTextContent('14 done');
    expect(more).toHaveTextContent('3 more');
    expect(done).toHaveAttribute('href', '/plan/plan-1/m/m');
    expect(more).toHaveAttribute('href', '/plan/plan-1/m/m');
    expect(screen.getByText('step s12').closest('div')).toHaveClass('opacity-40');
    expect(screen.getByText('step s9').closest('div')).not.toHaveClass('opacity-40');

    // Chip, then the rows, then the overflow, then the composer.
    const order = [done, screen.getByText('step s0'), screen.getByText('step s12'), more,
      screen.getByRole('button', { name: 'add step' })];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING)
        .toBeTruthy();
    }
  });

  it('should never fold a single done step', () => {
    renderGrid({ groups: counted(1, 6), milestoneHref: href });
    expect(stepTexts()).toHaveLength(7);
    cleanup();
    renderGrid({ groups: counted(1, 7), milestoneHref: href });
    expect(stepTexts()).toEqual(['d0', 'o0', 'o1', 'o2', 'o3', 'o4'].map((id) => `step ${id}`));
    expect(chip()).toBeNull();
    expect(within(card('m')).getByRole('link', { name: '2 more steps: open Learn Go' })).toBeInTheDocument();
  });

  it('should count note steps as open rows', () => {
    renderGrid({
      groups: milestone([
        ['d0', true], ['d1', true], ['n0', 'note'], ['t0', false], ['n1', 'note'],
        ['n2', 'note'], ['t1', false], ['n3', 'note'], ['n4', 'note'],
      ]),
      milestoneHref: href,
    });
    expect(stepTexts()).toEqual(['n0', 't0', 'n1', 'n2', 't1'].map((id) => `step ${id}`));
    expect(chip()).toHaveTextContent('2 done');
    expect(moreLink()).toHaveTextContent('2 more');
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

  it('should show every step under the chip, and hide them again', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    expect(toggle()).toHaveTextContent('Show');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(toggle()!);
    expect(stepTexts()).toHaveLength(22);
    expect(chip()).toHaveTextContent('14 done');
    expect(moreLink()).toBeNull();
    expect(toggle()).toHaveTextContent('Hide');
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(toggle()!);
    expect(stepTexts()).toEqual(OPEN.slice(0, 5).map((id) => `step ${id}`));
    expect(moreLink()).toHaveTextContent('3 more');
  });

  it('should keep the toggle out of sight until the chip is hovered or focused', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    expect(toggle()).toHaveClass('opacity-0', 'group-hover/chip:opacity-100', 'focus-visible:opacity-100');
  });

  it('should re-fold live when a step is ticked: it folds out and the next row joins', async () => {
    const { redraw } = renderGrid({ groups: BIG, milestoneHref: href });
    expect(folding()).toEqual([]);

    redraw({ groups: bigTicked('s0') });
    expect(stepTexts()).toEqual(['s3', 's6', 's9', 's12', 's15'].map((id) => `step ${id}`));
    expect(chip()).toHaveTextContent('15 done');
    expect(moreLink()).toHaveTextContent('2 more');
    // The ticked row folds out, inert, then goes; the counts pop once.
    expect(folding()).toEqual(['s0']);
    expect(card('m').querySelector('[data-folding="s0"]')).toHaveAttribute('inert');
    expect(screen.getByText('step s15').closest('li')).toHaveClass('animate-foldIn');
    expect(within(chip()!).getByText('15')).toHaveClass('animate-countPulse');
    await waitFor(() => expect(folding()).toEqual([]));
    expect(screen.getByText('step s15').closest('li')).not.toHaveClass('animate-foldIn');
  });

  it('should fold the done steps away live when an eighth row is added', async () => {
    const { redraw } = renderGrid({ groups: counted(3, 4), milestoneHref: href });
    redraw({ groups: counted(3, 5) });
    expect(chip()).toHaveTextContent('3 done');
    expect(folding()).toEqual(['d0', 'd1', 'd2']);
    await waitFor(() => expect(folding()).toEqual([]));
  });

  it('should draw at rest on first render, with nothing folding or pulsing', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    expect(folding()).toEqual([]);
    expect(card('m').querySelector('.animate-foldIn, .animate-countPulse')).toBeNull();
  });

  it("should clamp a task step's text to two lines, and rename it in full", () => {
    const long = 'a long step that runs on well past what two lines of a card can hold';
    renderGrid({
      groups: [{ item: mk('m', 'Learn Go'), children: [mk('s', long, { parentId: 'm' })] }],
      milestoneHref: href,
    });
    fireEvent.click(within(card('m')).getByText(/a long step/));
    expect(screen.getByRole('textbox', { name: `Rename ${long}` })).toHaveValue(long);
  });

  it('should meter every task step, folded and hidden ones included', () => {
    renderGrid({ groups: BIG, milestoneHref: href });
    expect(within(card('m')).getByText('14/22')).toBeInTheDocument();
  });

  it('should fold every step of a large all-done milestone and still offer to close it', () => {
    renderGrid({ groups: counted(8, 0), milestoneHref: href });
    expect(stepTexts()).toEqual([]);
    expect(chip()).toHaveTextContent('8 done');
    expect(meter('m')!.getAttribute('style')).toContain('100%');
    expect(card('m').querySelector('[data-completion-nudge]')).not.toBeNull();
  });

  it('should draw no chip or overflow on a collapsed card', () => {
    renderGrid({ groups: BIG, milestoneHref: href, collapsedIds: new Set(['m']) });
    expect(stepTexts()).toEqual([]);
    expect(chip()).toBeNull();
    expect(moreLink()).toBeNull();
  });

  // FS-MKX8V R12, R13: a match is never found and then hidden.
  // Drawing a collapsed card open is the caller's, through collapsedIds.
  it('should draw a bounded card whole while searching, with no chip, overflow or chevron', () => {
    renderGrid({ groups: BIG, milestoneHref: href, searching: true });
    expect(stepTexts()).toHaveLength(22);
    expect(chip()).toBeNull();
    expect(moreLink()).toBeNull();
    expect(within(card('m')).queryByRole('button', { name: /^(Collapse|Expand) Learn Go$/ })).toBeNull();
  });

  it('should draw every step of a milestone card given no page link', () => {
    renderGrid({ groups: BIG });
    expect(stepTexts()).toHaveLength(22);
    expect(chip()).toBeNull();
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
    expect(chip()).toBeNull();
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
});
