import { describe, it, expect } from 'vitest';
import { WIDGET_IDS as REGISTRY_WIDGET_IDS } from '@/components/widgets/registry';
import {
  DEFAULT_LAYOUT,
  WIDGETS,
  isValid,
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
