import { describe, it, expect } from 'vitest';
import { WIDGET_IDS as REGISTRY_WIDGET_IDS } from '@/components/widgets/registry';
import {
  DEFAULT_LAYOUT,
  WIDGETS,
  canMoveSection,
  canMoveWidget,
  hide,
  isHideable,
  show,
  showable,
  isValid,
  moveSection,
  moveWidget,
  newlyHidden,
  SECTIONS,
  normalize,
  placeLayout,
  type PlanLayout,
} from './planLayout';

/** FS-QMRB1 R1–R5 (the model), R14 (normalise on read), R18–R19 (placement). */

const ALL_BUILT = new Set<string>(WIDGETS);
const NONE_BUILT = new Set<string>();

const row = (section: string | undefined, widgets: string[] = [], side: 'left' | 'right' = 'right') =>
  section ? { section, widgets, side } : { widgets, side };

describe('ids', () => {
  it('should name the same widgets as the widget registry (R1, R22)', () => {
    expect([...WIDGETS]).toEqual([...REGISTRY_WIDGET_IDS]);
  });
});

describe('normalize', () => {
  it('should leave the default layout unchanged (R5)', () => {
    expect(normalize(DEFAULT_LAYOUT, ALL_BUILT)).toEqual(DEFAULT_LAYOUT);
    expect(normalize(DEFAULT_LAYOUT, NONE_BUILT)).toEqual(DEFAULT_LAYOUT);
  });

  it('should drop unknown ids from the rows and from hidden', () => {
    const stored: PlanLayout = {
      rows: [
        row('day_plan', ['pomodoro', 'clock']),
        row('banner'),
        row('items'),
        row('schedule'),
        row('videos'),
      ],
      hidden: ['scratchpad', 'today_tally', 'break_reminder', 'ticker'],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual({
      rows: [row('day_plan', ['pomodoro']), row('items'), row('schedule'), row('videos')],
      hidden: ['scratchpad', 'today_tally', 'break_reminder'],
    });
  });

  it('should keep a repeated id only where it first appears, rows before hidden', () => {
    const stored: PlanLayout = {
      rows: [
        row('schedule', ['pomodoro']),
        row('day_plan'),
        row('items', ['pomodoro', 'scratchpad']),
        row('schedule'),
        row('videos'),
      ],
      hidden: ['scratchpad', 'videos', 'today_tally', 'break_reminder'],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual({
      rows: [
        row('schedule', ['pomodoro']),
        row('day_plan'),
        row('items', ['scratchpad']),
        row('videos'),
      ],
      hidden: ['today_tally', 'break_reminder'],
    });
  });

  it('should take an always-on section out of hidden and give it its default place', () => {
    const stored: PlanLayout = {
      rows: [row('day_plan'), row('items'), row('videos')],
      hidden: ['schedule', ...WIDGETS],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual(DEFAULT_LAYOUT);
  });

  it('should keep the first two widgets of a row and hide the rest', () => {
    const stored: PlanLayout = {
      rows: [
        row('day_plan', ['today_tally', 'pomodoro', 'scratchpad'], 'left'),
        row('items'),
        row('schedule'),
        row('videos'),
      ],
      hidden: ['break_reminder'],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual({
      rows: [
        row('day_plan', ['today_tally', 'pomodoro'], 'left'),
        row('items'),
        row('schedule'),
        row('videos'),
      ],
      hidden: ['scratchpad', 'break_reminder'],
    });
  });

  it('should remove a row left empty', () => {
    const stored: PlanLayout = {
      rows: [row(undefined, ['clock']), row('day_plan'), row(undefined, []), row('items'), row('schedule'), row('videos')],
      hidden: [...WIDGETS],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual(DEFAULT_LAYOUT);
  });

  it('should place a missing section right after the nearest section before it in the default order', () => {
    const stored: PlanLayout = {
      rows: [row('schedule'), row(undefined, ['pomodoro']), row('day_plan')],
      hidden: ['scratchpad', 'today_tally', 'break_reminder'],
    };

    // items follows day_plan; videos follows schedule, wherever schedule is.
    expect(normalize(stored, ALL_BUILT)).toEqual({
      rows: [row('schedule'), row('videos'), row(undefined, ['pomodoro']), row('day_plan'), row('items')],
      hidden: ['scratchpad', 'today_tally', 'break_reminder'],
    });
  });

  it('should put a missing first section at the top', () => {
    const stored: PlanLayout = {
      rows: [row('items'), row('schedule')],
      hidden: ['videos', ...WIDGETS],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual({
      rows: [row('day_plan'), row('items'), row('schedule')],
      hidden: ['videos', ...WIDGETS],
    });
  });

  it('should leave a hidden videos hidden rather than place it', () => {
    const stored: PlanLayout = {
      rows: [row('day_plan'), row('items'), row('schedule')],
      hidden: ['videos', ...WIDGETS],
    };

    expect(normalize(stored, ALL_BUILT)).toEqual(stored);
  });

  it('should hide a widget missing everywhere', () => {
    const stored: PlanLayout = {
      rows: [row('day_plan'), row('items'), row('schedule'), row('videos')],
      hidden: ['scratchpad'],
    };

    expect(normalize(stored, ALL_BUILT).hidden).toEqual(['scratchpad', 'pomodoro', 'today_tally', 'break_reminder']);
  });

  it('should hide a visible widget with no registry entry, before trimming the row', () => {
    const stored: PlanLayout = {
      rows: [
        row('day_plan', ['scratchpad', 'pomodoro', 'today_tally'], 'left'),
        row('items'),
        row(undefined, ['break_reminder']),
        row('schedule'),
        row('videos'),
      ],
      hidden: [],
    };

    expect(normalize(stored, new Set(['pomodoro', 'today_tally']))).toEqual({
      rows: [row('day_plan', ['pomodoro', 'today_tally'], 'left'), row('items'), row('schedule'), row('videos')],
      hidden: ['scratchpad', 'break_reminder'],
    });
  });

  it('should store side as right on any row that is not a section with widgets (R3)', () => {
    const stored: PlanLayout = {
      rows: [
        row('day_plan', ['scratchpad'], 'left'),
        row('items', [], 'left'),
        row(undefined, ['pomodoro'], 'left'),
        row('schedule'),
        row('videos'),
      ],
      hidden: [],
    };

    expect(normalize(stored, new Set(['pomodoro'])).rows).toEqual([
      row('day_plan'),
      row('items'),
      row(undefined, ['pomodoro']),
      row('schedule'),
      row('videos'),
    ]);
  });

  it('should be idempotent and always give a valid layout', () => {
    const messy: PlanLayout = {
      rows: [
        row('items', ['pomodoro', 'pomodoro', 'x', 'scratchpad', 'today_tally'], 'left'),
        row('items'),
        row(undefined, []),
        row('videos', ['break_reminder']),
      ],
      hidden: ['day_plan', 'videos', 'nope'],
    };

    for (const built of [ALL_BUILT, NONE_BUILT, new Set(['scratchpad'])]) {
      const once = normalize(messy, built);
      expect(isValid(once)).toBe(true);
      expect(normalize(once, built)).toEqual(once);
    }
  });

  it('should not change the layout it is given', () => {
    const stored: PlanLayout = { rows: [row('items', ['pomodoro', 'x'])], hidden: ['day_plan'] };
    const copy = structuredClone(stored);
    normalize(stored, ALL_BUILT);
    expect(stored).toEqual(copy);
  });
});

describe('isValid', () => {
  // The gateway's validator, clause by clause (R4; planlayout.Validate).
  const valid = (rows: PlanLayout['rows'], hidden: string[] = []) => isValid({ rows, hidden });
  const base = [row('day_plan'), row('items'), row('schedule')];

  it.each([
    ['the default', DEFAULT_LAYOUT.rows, DEFAULT_LAYOUT.hidden, true],
    ['a section with two widgets', [row('day_plan', ['pomodoro', 'scratchpad']), row('items'), row('schedule')], [], true],
    ['a widget row', [...base, row(undefined, ['pomodoro'])], [], true],
    ['videos left out', base, [], true],
    ['(a) an empty row', [...base, row(undefined, [])], [], false],
    ['(a) three widgets', [row('day_plan', ['pomodoro', 'scratchpad', 'today_tally']), row('items'), row('schedule')], [], false],
    ['(a) a widget in the section slot', [...base, row('pomodoro')], [], false],
    ['(b) a section among the widgets', [row('day_plan', ['videos']), row('items'), row('schedule')], [], false],
    ['(c) a repeated id', [...base, row('items')], [], false],
    ['(c) an id in a row and hidden', [...base, row('videos')], ['videos'], false],
    ['(d) schedule missing', [row('day_plan'), row('items')], [], false],
    ['(d, e) schedule hidden', [row('day_plan'), row('items')], ['schedule'], false],
    ['(f) an unknown section', [...base, row('banner')], [], false],
    ['(f) an unknown widget', [...base, row(undefined, ['clock'])], [], false],
    ['(f) an unknown hidden id', base, ['clock'], false],
  ])('%s → %s', (_name, rows, hidden, want) => {
    expect(valid(rows as PlanLayout['rows'], hidden as string[])).toBe(want);
  });
});

describe('placeLayout', () => {
  // The md grid is four tracks, 300px 1fr 1fr 300px (R18). Below md it is one
  // column in the order returned (R19).
  it('should give each section of the default a full-width row of its own', () => {
    expect(placeLayout(DEFAULT_LAYOUT)).toEqual([
      { kind: 'section', id: 'day_plan', row: 1, column: '1 / -1' },
      { kind: 'section', id: 'items', row: 2, column: '1 / -1' },
      { kind: 'section', id: 'schedule', row: 3, column: '1 / -1' },
      { kind: 'section', id: 'videos', row: 4, column: '1 / -1' },
    ]);
  });

  it('should put a left widget column before its section at md and after it below md', () => {
    const [section, column] = placeLayout({
      rows: [row('items', ['pomodoro', 'scratchpad'], 'left')],
      hidden: [],
    });

    // Below md: returned (DOM) order, section first.
    expect(section).toEqual({ kind: 'section', id: 'items', row: 1, column: '2 / 5' });
    // At md: the first track, left of the section, its widgets stacked.
    expect(column).toEqual({ kind: 'widgets', key: 'beside:items', ids: ['pomodoro', 'scratchpad'], row: 1, column: '1 / 2' });
  });

  it('should put a right widget column in the last track', () => {
    expect(placeLayout({ rows: [row('items', ['pomodoro'], 'right')], hidden: [] })).toEqual([
      { kind: 'section', id: 'items', row: 1, column: '1 / 4' },
      { kind: 'widgets', key: 'beside:items', ids: ['pomodoro'], row: 1, column: '4 / 5' },
    ]);
  });

  it('should split a widget row in halves, a lone widget taking the left one', () => {
    expect(
      placeLayout({ rows: [row(undefined, ['pomodoro', 'scratchpad']), row(undefined, ['today_tally'])], hidden: [] })
    ).toEqual([
      { kind: 'widgets', key: 'widget:pomodoro', ids: ['pomodoro'], row: 1, column: '1 / 3' },
      { kind: 'widgets', key: 'widget:scratchpad', ids: ['scratchpad'], row: 1, column: '3 / 5' },
      { kind: 'widgets', key: 'widget:today_tally', ids: ['today_tally'], row: 2, column: '1 / 3' },
    ]);
  });
});

/** A layout of `rows`, everything not in them hidden (so it is valid). */
const layoutOf = (...rows: ReturnType<typeof row>[]): PlanLayout => {
  const placed = new Set(rows.flatMap((r) => [...('section' in r ? [r.section] : []), ...r.widgets]));
  return { rows, hidden: [...['videos', ...WIDGETS].filter((id) => !placed.has(id))] };
};

const ALWAYS = [row('day_plan'), row('items')];

describe('moveWidget (R27)', () => {
  it('should swap within a two-widget stack first: up on the lower widget, down on the upper', () => {
    const before = layoutOf(...ALWAYS, row('schedule', ['pomodoro', 'scratchpad'], 'left'));
    const swapped = layoutOf(...ALWAYS, row('schedule', ['scratchpad', 'pomodoro'], 'left'));

    expect(moveWidget(before, 'scratchpad', 'up')).toEqual(swapped);
    expect(moveWidget(before, 'pomodoro', 'down')).toEqual(swapped);
  });

  it('should join the next row up or down when it has room, at the end nearest the move', () => {
    // Up: the bottom of a stack, the right of a widget row.
    expect(
      moveWidget(layoutOf(row('day_plan', ['pomodoro']), row('items', ['scratchpad'])), 'scratchpad', 'up'),
    ).toEqual(layoutOf(row('day_plan', ['pomodoro', 'scratchpad']), row('items')));
    expect(moveWidget(layoutOf(row(undefined, ['pomodoro']), ...ALWAYS, row(undefined, ['today_tally'])), 'today_tally', 'up'))
      .toEqual(layoutOf(row(undefined, ['pomodoro']), row('day_plan'), row('items', ['today_tally'])));
    expect(moveWidget(layoutOf(row(undefined, ['pomodoro']), row('day_plan', ['scratchpad', 'today_tally']), row('items')), 'scratchpad', 'up'))
      .toEqual(layoutOf(row(undefined, ['pomodoro', 'scratchpad']), row('day_plan', ['today_tally']), row('items')));

    // Down: the top of a stack, the left of a widget row. A section alone keeps side right.
    expect(
      moveWidget(layoutOf(row('day_plan', ['pomodoro'], 'left'), row('items', ['scratchpad'], 'left')), 'pomodoro', 'down'),
    ).toEqual(layoutOf(row('day_plan'), row('items', ['pomodoro', 'scratchpad'], 'left')));
    expect(moveWidget(layoutOf(row('day_plan', ['pomodoro']), row(undefined, ['scratchpad']), row('items')), 'pomodoro', 'down'))
      .toEqual(layoutOf(row('day_plan'), row(undefined, ['pomodoro', 'scratchpad']), row('items')));
    expect(moveWidget(layoutOf(row('day_plan', ['pomodoro'], 'left'), row('items')), 'pomodoro', 'down'))
      .toEqual(layoutOf(row('day_plan'), row('items', ['pomodoro'], 'right')));
  });

  it('should give the widget a new row just past a full row, or at that end of the page', () => {
    const full = row(undefined, ['pomodoro', 'scratchpad']);
    expect(moveWidget(layoutOf(full, row('day_plan', ['today_tally']), row('items')), 'today_tally', 'up'))
      .toEqual(layoutOf(row(undefined, ['today_tally']), full, row('day_plan'), row('items')));
    expect(moveWidget(layoutOf(row('day_plan', ['today_tally']), full, row('items')), 'today_tally', 'down'))
      .toEqual(layoutOf(row('day_plan'), full, row(undefined, ['today_tally']), row('items')));

    // No row that way: the top or bottom of the page.
    expect(moveWidget(layoutOf(row('day_plan', ['pomodoro']), row('items')), 'pomodoro', 'up'))
      .toEqual(layoutOf(row(undefined, ['pomodoro']), row('day_plan'), row('items')));
    expect(moveWidget(layoutOf(...ALWAYS, full), 'scratchpad', 'down'))
      .toEqual(layoutOf(...ALWAYS, row(undefined, ['pomodoro']), row(undefined, ['scratchpad'])));
  });

  it('should drop a row the widget leaves empty', () => {
    const full = row('day_plan', ['pomodoro', 'scratchpad']);
    expect(moveWidget(layoutOf(full, row(undefined, ['today_tally']), row('items')), 'today_tally', 'up'))
      .toEqual(layoutOf(row(undefined, ['today_tally']), full, row('items')));
  });

  it('should disable up for a widget alone in the first row, and down alone in the last', () => {
    const layout = layoutOf(row(undefined, ['pomodoro']), ...ALWAYS, row(undefined, ['scratchpad']));

    expect(canMoveWidget(layout, 'pomodoro', 'up')).toBe(false);
    expect(moveWidget(layout, 'pomodoro', 'up')).toBe(layout);
    expect(canMoveWidget(layout, 'pomodoro', 'down')).toBe(true);
    expect(canMoveWidget(layout, 'scratchpad', 'down')).toBe(false);
    expect(canMoveWidget(layout, 'scratchpad', 'up')).toBe(true);
  });

  it('should put the widget column on the side pressed, beside a section, and disable the side it is on', () => {
    const right = layoutOf(...ALWAYS, row('schedule', ['pomodoro', 'scratchpad'], 'right'));
    const left = layoutOf(...ALWAYS, row('schedule', ['pomodoro', 'scratchpad'], 'left'));

    expect(moveWidget(right, 'scratchpad', 'left')).toEqual(left);
    expect(moveWidget(left, 'pomodoro', 'right')).toEqual(right);
    expect(canMoveWidget(right, 'pomodoro', 'right')).toBe(false);
    expect(canMoveWidget(left, 'scratchpad', 'left')).toBe(false);
  });

  it('should swap a widget pair with left on the right one and right on the left one, and never move a lone widget', () => {
    const pair = layoutOf(...ALWAYS, row(undefined, ['pomodoro', 'scratchpad']));
    const swappedPair = layoutOf(...ALWAYS, row(undefined, ['scratchpad', 'pomodoro']));

    expect(moveWidget(pair, 'scratchpad', 'left')).toEqual(swappedPair);
    expect(moveWidget(pair, 'pomodoro', 'right')).toEqual(swappedPair);
    expect(canMoveWidget(pair, 'pomodoro', 'left')).toBe(false);
    expect(canMoveWidget(pair, 'scratchpad', 'right')).toBe(false);

    const lone = layoutOf(...ALWAYS, row(undefined, ['pomodoro']));
    expect(canMoveWidget(lone, 'pomodoro', 'left')).toBe(false);
    expect(canMoveWidget(lone, 'pomodoro', 'right')).toBe(false);
  });
});

describe('moveSection (R26)', () => {
  it('should move the section\'s whole row up or down, widgets and side with it, and disable it at the ends', () => {
    const layout = layoutOf(row('day_plan'), row('schedule', ['pomodoro'], 'left'), row('items'));

    expect(moveSection(layout, 'schedule', 'up')).toEqual(
      layoutOf(row('schedule', ['pomodoro'], 'left'), row('day_plan'), row('items')),
    );
    expect(moveSection(layout, 'schedule', 'down')).toEqual(
      layoutOf(row('day_plan'), row('items'), row('schedule', ['pomodoro'], 'left')),
    );
    expect(canMoveSection(layout, 'day_plan', 'up')).toBe(false);
    expect(moveSection(layout, 'items', 'down')).toBe(layout);
  });

  it('should move the section to the side pressed, its widgets to the other, and disable it with no widgets or on that side', () => {
    const widgetsRight = layoutOf(...ALWAYS, row('schedule', ['pomodoro'], 'right'));
    const widgetsLeft = layoutOf(...ALWAYS, row('schedule', ['pomodoro'], 'left'));

    expect(moveSection(widgetsRight, 'schedule', 'right')).toEqual(widgetsLeft);
    expect(moveSection(widgetsLeft, 'schedule', 'left')).toEqual(widgetsRight);
    expect(canMoveSection(widgetsRight, 'schedule', 'left')).toBe(false);
    expect(canMoveSection(widgetsLeft, 'schedule', 'right')).toBe(false);
    expect(canMoveSection(widgetsLeft, 'day_plan', 'left')).toBe(false);
    expect(canMoveSection(widgetsLeft, 'day_plan', 'right')).toBe(false);
  });
});

describe('moves', () => {
  it('should always give a valid layout, every arrow on every block', () => {
    const start = layoutOf(
      row(undefined, ['pomodoro']),
      row('day_plan', ['scratchpad', 'today_tally'], 'left'),
      row('items'),
      row('schedule', ['break_reminder']),
    );
    const directions = ['up', 'down', 'left', 'right'] as const;
    // Three presses deep from the start: enough to reach every row shape.
    let frontier = [start];
    for (let depth = 0; depth < 3; depth++) {
      frontier = frontier.flatMap((layout) =>
        directions.flatMap((d) => [
          ...SECTIONS.map((id) => moveSection(layout, id, d)),
          ...WIDGETS.map((id) => moveWidget(layout, id, d)),
        ]),
      );
      for (const layout of frontier) expect(isValid(layout)).toBe(true);
    }
  });
});

describe('newlyHidden', () => {
  it('should give the widgets showing before and hidden after (R22, R29)', () => {
    const before = layoutOf(...ALWAYS, row('schedule', ['pomodoro']), row(undefined, ['scratchpad']));

    expect(newlyHidden(before, DEFAULT_LAYOUT)).toEqual(['pomodoro', 'scratchpad']);
    expect(newlyHidden(DEFAULT_LAYOUT, DEFAULT_LAYOUT)).toEqual([]);
  });
});

describe('hide (R28)', () => {
  it('should leave the widgets of a hidden section in its place as a widget row', () => {
    const before = layoutOf(...ALWAYS, row('videos', ['pomodoro', 'scratchpad'], 'left'), row('schedule'));

    const after = hide(before, 'videos');

    expect(after.rows).toEqual([...ALWAYS, row(undefined, ['pomodoro', 'scratchpad']), row('schedule')]);
    expect(after.hidden).toContain('videos');
  });

  it('should take a hidden widget out of its row, dropping a row it leaves empty', () => {
    const before = layoutOf(...ALWAYS, row('schedule', ['pomodoro'], 'left'), row(undefined, ['scratchpad']));

    const after = hide(hide(before, 'pomodoro'), 'scratchpad');

    expect(after.rows).toEqual([...ALWAYS, row('schedule')]);
    expect(after.hidden).toEqual(expect.arrayContaining(['pomodoro', 'scratchpad']));
  });

  it('should never hide an always-on section, nor hide twice', () => {
    for (const id of ['day_plan', 'items', 'schedule']) {
      expect(isHideable(id)).toBe(false);
      expect(hide(DEFAULT_LAYOUT, id)).toBe(DEFAULT_LAYOUT);
    }
    expect(hide(DEFAULT_LAYOUT, 'pomodoro')).toBe(DEFAULT_LAYOUT);
    expect(['videos', ...WIDGETS].every(isHideable)).toBe(true);
  });
});

describe('show (R28)', () => {
  it('should give a section a row of its own at the bottom, and a widget a widget row of its own', () => {
    const before = layoutOf(...ALWAYS, row('schedule', ['pomodoro']));

    const after = show(show(before, 'videos'), 'scratchpad');

    expect(after.rows).toEqual([...ALWAYS, row('schedule', ['pomodoro']), row('videos'), row(undefined, ['scratchpad'])]);
    expect(after.hidden).not.toContain('videos');
    expect(after.hidden).not.toContain('scratchpad');
  });

  it('should leave the layout as it is for an id that is not hidden', () => {
    expect(show(DEFAULT_LAYOUT, 'videos')).toBe(DEFAULT_LAYOUT);
    expect(show(DEFAULT_LAYOUT, 'items')).toBe(DEFAULT_LAYOUT);
  });
});

describe('showable (R22, R28)', () => {
  it('should list a hidden videos and only the hidden widgets with a registry entry', () => {
    const layout = layoutOf(...ALWAYS, row('schedule', ['pomodoro']));

    expect(showable(layout, new Set(['pomodoro', 'today_tally']))).toEqual(['videos', 'today_tally']);
    expect(showable(DEFAULT_LAYOUT, NONE_BUILT)).toEqual([]);
  });
});

describe('hide and show', () => {
  it('should always give a valid layout', () => {
    const ids = ['videos', ...WIDGETS];
    let frontier = [DEFAULT_LAYOUT, layoutOf(row('videos', ['pomodoro', 'scratchpad']), ...ALWAYS, row('schedule'))];
    for (let depth = 0; depth < 3; depth++) {
      frontier = frontier.flatMap((layout) => ids.flatMap((id) => [hide(layout, id), show(layout, id)]));
      for (const layout of frontier) expect(isValid(layout)).toBe(true);
    }
  });
});
