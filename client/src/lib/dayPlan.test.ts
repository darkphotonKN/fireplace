// @vitest-environment node
import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import type { MilestoneSourceItem } from './milestones';
import {
  hoursInWords,
  dayPlanView,
  findAddedStep,
  focusCounter,
  focusQueue,
  focusStyleOf,
  pathSteps,
  groupCandidates,
  mergeAddedEntries,
  adoptOrdered,
  orderOffer,
  nextBoundary,
  parseCachedReset,
  planDate,
  RESET_HOURS,
  resetHourLabel,
  resetOf,
  resolveDayPlan,
  resolveMyDay,
  restoreEntry,
  sameReset,
  type CandidateSource,
  type DailyReset,
  type ResetDay,
  type DayPlanEntrySource,
} from './dayPlan';

const item = (
  id: string,
  extra: Partial<MilestoneSourceItem> = {}
): MilestoneSourceItem => ({
  id,
  description: `item ${id}`,
  done: false,
  scope: 'longterm',
  type: 'task',
  parentId: null,
  ...extra,
});

const existing = (id: string, itemId: string | undefined): DayPlanEntrySource => ({
  id,
  kind: 'existing_item',
  itemId,
  text: `drawn text ${id}`,
  reason: `why ${id}`,
});

const proposed = (id: string, parentItemId: string | undefined): DayPlanEntrySource => ({
  id,
  kind: 'new_step',
  parentItemId,
  text: `new step ${id}`,
  reason: `why ${id}`,
});

// A plan's long-term items as the section sees them at render time, with
// every way a drawn entry can go stale since Plan my day (R67).
const ITEMS = [
  item('M1', { description: 'Ship the beta' }),
  item('S1', { parentId: 'M1', description: 'Write the release notes' }),
  item('S2', { parentId: 'M1', done: true, description: 'Fix the login bug' }),
  item('S3', { parentId: 'M1', archived: true }),
  item('G1', { parentId: 'S1', description: 'Draft the changelog' }),
  item('MA', { archived: true }),
  item('MC', { done: true }),
];

const one = (entry: DayPlanEntrySource) =>
  resolveDayPlan([{ label: 'L', entries: [entry] }], ITEMS);

describe('hoursInWords (FS-02JBZ R115)', () => {
  it.each([
    [30, '30 minutes'],
    [60, '1 hour'],
    [120, '2 hours'],
    [90, '1½ hours'],
  ])('should put %i minutes as %s', (minutes, words) => {
    expect(hoursInWords(minutes)).toBe(words);
  });
});

describe('resolveMyDay (FS-QVWTD §Change: My day keeps its own state, FS-9UZD3 R4)', () => {
  const mine = (id: string, itemId: string, text: string, ticked = false): DayPlanEntrySource => ({
    id,
    kind: 'existing_item',
    itemId,
    text,
    reason: '',
    ticked,
  });

  // The text the entry was added with ('Fix login') gave way to the to-do's
  // current title (R4 supersedes FS-QVWTD R42); the tick and the never-done
  // stay the entry's own (FS-QVWTD R43).
  it("should show the to-do's current title with the entry's own tick, never the to-do's done", () => {
    const got = resolveMyDay(
      [mine('c1', 'S2', 'Fix login'), mine('c2', 'S1', 'Write the notes', true)],
      ITEMS
    );

    expect(got.map((e) => [e.text, e.done, e.ticked, e.milestoneTitle])).toEqual([
      ['Fix the login bug', false, false, 'Ship the beta'],
      ['Write the release notes', false, true, 'Ship the beta'],
    ]);
  });

  it('should hide an entry whose to-do is archived or deleted, in order otherwise', () => {
    const got = resolveMyDay(
      [mine('c1', 'S3', 'Archived'), mine('c2', 'GONE', 'Deleted'), mine('c3', 'MC', 'Closed milestone')],
      ITEMS
    );

    expect(got.map((e) => e.id)).toEqual(['c3']);
  });
});

describe('resolveDayPlan', () => {
  const cases: {
    name: string;
    entry: DayPlanEntrySource;
    shown: boolean;
    done?: boolean;
  }[] = [
    { name: 'live item', entry: existing('a', 'S1'), shown: true, done: false },
    { name: 'done item stays, shown completed', entry: existing('b', 'S2'), shown: true, done: true },
    { name: 'archived item', entry: existing('d', 'S3'), shown: false },
    { name: 'new step under a live parent', entry: proposed('g', 'M1'), shown: true, done: false },
    { name: 'new step under a closed parent', entry: proposed('i', 'MC'), shown: false },
  ];

  it.each(cases)('$name', ({ entry, shown, done }) => {
    const groups = one(entry);
    if (!shown) {
      expect(groups).toEqual([]);
      return;
    }
    expect(groups).toHaveLength(1);
    expect(groups[0].entries).toHaveLength(1);
    expect(groups[0].entries[0].id).toBe(entry.id);
    expect(groups[0].entries[0].done).toBe(done);
  });

  it('names the top-level ancestor as the milestone, and reads the live text', () => {
    const [group] = resolveDayPlan(
      [
        {
          label: 'Beta',
          entries: [
            existing('deep', 'G1'),
            { ...proposed('step', 'S1'), minutes: 20 },
          ],
        },
      ],
      ITEMS
    );
    expect(group.entries[0]).toMatchObject({
      milestoneTitle: 'Ship the beta',
      itemId: 'G1',
      text: 'Draft the changelog', // the item as it reads now
      reason: 'why deep',
    });
    expect(group.entries[1]).toMatchObject({
      milestoneTitle: 'Ship the beta',
      parentItemId: 'S1',
      text: 'new step step', // nothing live to read: the proposal as drawn
      minutes: 20,
    });
  });

  it('keeps groups and entries in order and drops a group left empty', () => {
    const groups = resolveDayPlan(
      [
        { label: 'First', entries: [existing('1', 'S1'), existing('x', 'S3')] },
        { label: 'Stale', entries: [proposed('y', 'MA')] },
        { label: 'Last', entries: [proposed('2', 'M1'), existing('3', 'S2')] },
      ],
      ITEMS
    );
    expect(groups.map((g) => g.label)).toEqual(['First', 'Last']);
    expect(groups.flatMap((g) => g.entries.map((e) => e.id))).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('survives a parent cycle without hanging', () => {
    const cyclic = [
      item('A', { parentId: 'B' }),
      item('B', { parentId: 'A', description: 'B' }),
    ];
    const [group] = resolveDayPlan(
      [{ label: 'L', entries: [existing('c', 'A')] }],
      cyclic
    );
    expect(group.entries[0].id).toBe('c');
  });
});

describe('revisions (R66, R80, R81)', () => {
  // Switching revisions off cancels the item's open revision (R47), but the
  // entry drawn earlier that day still carries its stamp: the label must not
  // name a revision that no longer exists.
  it('drops the revision once revisions are switched off for the item', () => {
    const [entry] = one({
      ...existing('r', 'S1'),
      revision: 2,
      revisionsEnabled: false,
    }).flatMap((g) => g.entries);
    expect(entry).not.toHaveProperty('revision');
    expect(entry.revisionsEnabled).toBe(false);
  });
});

// A step added from a new_step entry, found again after a reload (R76).
describe('findAddedStep', () => {
  const kids = [
    item('M1', { description: 'Ship the beta' }),
    item('K1', { parentId: 'M1', description: '  Book   a DEMO slot ' }),
    item('K2', { parentId: 'M2', description: 'Book a demo slot' }),
    item('K3', { parentId: 'M1', description: 'Book a demo slot', archived: true }),
    item('K4', { parentId: 'M1', description: 'Book a demo slot', type: 'note' }),
  ];

  it('matches a child of the parent case- and whitespace-insensitively', () => {
    expect(findAddedStep('M1', 'book a demo  slot', kids)).toBe('K1');
  });

  it.each([
    ['another parent', 'M3', 'Book a demo slot'],
  ])('finds nothing for %s', (_, parent, text) => {
    expect(findAddedStep(parent, text, kids)).toBeUndefined();
  });

  it('skips archived children and notes: only a live task can be ticked (R25)', () => {
    expect(
      findAddedStep('M1', 'Book a demo slot', kids.filter((k) => k.id !== 'K1'))
    ).toBeUndefined();
  });
});

// Which plan the Day plan card shows (FS-QVWTD R25, R26, R28, S9).
describe('dayPlanView', () => {
  const none = { picked: null, stored: null, building: false };
  it.each([
    ['neither plan: the unplanned card', { generated: false, custom: false }, null],
    ['neither plan, Build it myself pressed: My day', { generated: false, custom: false, building: true }, 'myDay'],
    ['only My day', { generated: false, custom: true, stored: 'fireIntelligence' }, 'myDay'],
    ['both, nothing stored: FireIntelligence', { generated: true, custom: true }, 'fireIntelligence'],
    ['both: the stored choice', { generated: true, custom: true, stored: 'myDay' }, 'myDay'],
    ['a pick this visit beats the default', { generated: true, custom: false, picked: 'myDay' }, 'myDay'],
  ] as const)('%s', (_, state, view) => {
    expect(dayPlanView({ ...none, ...state })).toBe(view);
  });
});

// The picker's list (FS-QVWTD R33, R34): grouped by milestone, filtered locally.
describe('groupCandidates', () => {
  const top = (itemId: string, text: string): CandidateSource => ({ itemId, text });
  const step = (itemId: string, text: string, parentItemId: string, parentText: string): CandidateSource => ({
    itemId,
    text,
    parentItemId,
    parentText,
  });
  // Tree order, as the server sends it. M2 is done, so only its steps come.
  const CANDIDATES = [
    top('M1', 'Ship the beta'),
    step('S1', 'Write the release notes', 'M1', 'Ship the beta'),
    step('S2', 'Book a demo slot', 'M1', 'Ship the beta'),
    step('S3', 'Read chapter two', 'M2', 'Learn Go'),
    top('M3', 'Tidy the garage'),
  ];
  const shape = (query: string) =>
    groupCandidates(CANDIDATES, query).map((g) => [g.heading, g.rows.map((r) => r.itemId)]);

  it('groups by milestone in tree order, a pickable milestone first in its own group', () => {
    expect(shape('')).toEqual([
      ['Ship the beta', ['M1', 'S1', 'S2']],
      ['Learn Go', ['S3']],
      ['Tidy the garage', ['M3']],
    ]);
  });

  it('filters on the item text, case-insensitively, keeping the milestone heading', () => {
    expect(shape('  DEMO ')).toEqual([['Ship the beta', ['S2']]]);
  });

  it("filters on the parent's text too, so a milestone's name finds its steps", () => {
    expect(shape('learn')).toEqual([['Learn Go', ['S3']]]);
    expect(shape('beta')).toEqual([['Ship the beta', ['M1', 'S1', 'S2']]]);
  });
});

// An add's response against what this tab did since it was sent (FS-QVWTD R35).
describe('mergeAddedEntries', () => {
  const e = (id: string, ticked = false) => ({ id, ticked });
  const ids = (entries: { id: string }[]) => entries.map((x) => x.id);

  it("takes the server's order and the added entry", () => {
    expect(ids(mergeAddedEntries([e('a'), e('b')], [e('a'), e('b'), e('c')], new Set()))).toEqual(['a', 'b', 'c']);
  });

  it('keeps the copy on screen for an entry both have, so a newer tick stays', () => {
    const [a] = mergeAddedEntries([e('a', true)], [e('a', false), e('b')], new Set());
    expect(a).toEqual(e('a', true));
  });

  it('never brings back an entry removed here', () => {
    expect(ids(mergeAddedEntries([e('b')], [e('a'), e('b'), e('c')], new Set(['a'])))).toEqual(['b', 'c']);
  });

  it('keeps an entry the response does not know of yet, at the end', () => {
    expect(ids(mergeAddedEntries([e('a'), e('c')], [e('a'), e('b')], new Set()))).toEqual(['a', 'b', 'c']);
  });
});

// An order's response against what this tab added meanwhile (FS-BQ6GA R7, R55).
describe('adoptOrdered', () => {
  const e = (id: string, reason = '') => ({ id, reason });

  it("takes the server's order and copies, keeps an entry it doesn't know of at the end, and never brings back a removed one", () => {
    const onScreen = [e('a'), e('b'), e('c'), e('gone')];
    const served = [e('b', 'first'), e('gone', 'x'), e('a', 'then')];

    expect(adoptOrdered(onScreen, served, new Set(['gone']))).toEqual([
      e('b', 'first'),
      e('a', 'then'),
      e('c'),
    ]);
  });
});

// What My day offers about Order my day (FS-BQ6GA R53, R56).
describe('orderOffer', () => {
  const e = (ticked: boolean, reason = '') => ({ ticked, reason });

  it.each([
    ['nothing', [], { ordered: false, canOrder: false }],
    ['one unticked', [e(false), e(true)], { ordered: false, canOrder: false }],
    ['two unticked, no whys', [e(false), e(false)], { ordered: false, canOrder: true }],
    ['a why, two unticked', [e(false, 'why'), e(false)], { ordered: true, canOrder: true }],
    ['a why, one unticked', [e(true, 'why'), e(false)], { ordered: true, canOrder: false }],
  ])('%s', (_, entries, want) => {
    expect(orderOffer(entries)).toEqual(want);
  });
});

// A failed Remove's row comes back where it stood (FS-QVWTD R31).
describe('restoreEntry', () => {
  const e = (id: string) => ({ id });
  const ids = (entries: { id: string }[]) => entries.map((x) => x.id);

  it('goes back after the last entry that stood before it and is still there', () => {
    expect(ids(restoreEntry([e('a'), e('c')], e('b'), ['a']))).toEqual(['a', 'b', 'c']);
  });

  it('goes first when nothing before it is left, ahead of entries added since', () => {
    expect(ids(restoreEntry([e('c'), e('d')], e('b'), ['a']))).toEqual(['b', 'c', 'd']);
  });

  it('does nothing when the entry is already back', () => {
    expect(ids(restoreEntry([e('a'), e('b')], e('b'), ['a']))).toEqual(['a', 'b']);
  });
});

// The card's plan date under the daily reset (FS-KK5FT R33, D4): on at H,
// the local date, a day earlier before H:00; off, the plain local date. All on
// the local wall clock. Dates are built from local fields, so these hold in
// any zone the suite runs in.
describe('planDate', () => {
  const at = (y: number, m: number, d: number, h: number, min = 0) =>
    new Date(y, m - 1, d, h, min);
  const on = (hour: number) => ({ enabled: true, hour });
  const off = (hour: number) => ({ enabled: false, hour });

  it.each([
    ['on at 4am, 3:59', on(4), at(2026, 10, 25, 3, 59), '2026-10-24'],
    ['on at 4am, 4:00', on(4), at(2026, 10, 25, 4, 0), '2026-10-25'],
    ['off (hour kept at 4), 3:59', off(4), at(2026, 10, 25, 3, 59), '2026-10-25'],
    ['on at 12am, just after midnight', on(0), at(2026, 10, 25, 0, 0), '2026-10-25'],
    ['on at 12am, just before midnight', on(0), at(2026, 10, 25, 23, 59), '2026-10-25'],
    ['on at 12pm, 11:59am', on(12), at(2026, 10, 25, 11, 59), '2026-10-24'],
    ['on at 12pm, noon', on(12), at(2026, 10, 25, 12, 0), '2026-10-25'],
    ['on at 4am, across a month', on(4), at(2026, 11, 1, 1), '2026-10-31'],
    ['on at 4am, across a year', on(4), at(2027, 1, 1, 1), '2026-12-31'],
    ['on at 4am, across a leap day', on(4), at(2028, 3, 1, 1), '2028-02-29'],
  ])('%s', (_when, reset, now, want) => {
    expect(planDate(reset, now)).toBe(want);
  });
});

// When the card's day next turns over (FS-KK5FT R36): the next local H:00
// with the reset on, the next local midnight with it off.
describe('nextBoundary', () => {
  const at = (y: number, m: number, d: number, h: number, min = 0) =>
    new Date(y, m - 1, d, h, min);

  it.each([
    ['on at 4am, before 4am: today at 4am', { enabled: true, hour: 4 }, at(2026, 10, 25, 3, 59), at(2026, 10, 25, 4)],
    ['on at 4am, at 4am: tomorrow at 4am', { enabled: true, hour: 4 }, at(2026, 10, 25, 4), at(2026, 10, 26, 4)],
    ['on at 12am: the next midnight', { enabled: true, hour: 0 }, at(2026, 10, 25, 13), at(2026, 10, 26, 0)],
    ['on at 12pm, morning: today at noon', { enabled: true, hour: 12 }, at(2026, 10, 25, 9), at(2026, 10, 25, 12)],
    ['off (hour kept at 4): the next midnight', { enabled: false, hour: 4 }, at(2026, 10, 25, 2), at(2026, 10, 26, 0)],
    ['across a year', { enabled: true, hour: 4 }, at(2026, 12, 31, 5), at(2027, 1, 1, 4)],
  ])('%s', (_when, reset, now, want) => {
    expect(nextBoundary(reset, now)).toEqual(want);
  });

  // A zone with daylight saving, pinned so the suite proves it wherever it
  // runs. US clocks spring forward 2026-03-08 02:00 and fall back
  // 2026-11-01 02:00.
  describe('on a daylight-saving day (America/New_York)', () => {
    const zone = process.env.TZ;
    beforeAll(() => {
      process.env.TZ = 'America/New_York';
    });
    afterAll(() => {
      process.env.TZ = zone;
    });

    it('keeps the boundary on 4am local wall clock when the clocks spring forward overnight', () => {
      const next = nextBoundary({ enabled: true, hour: 4 }, at(2026, 3, 8, 1));
      expect([next.getDate(), next.getHours(), next.getMinutes()]).toEqual([8, 4, 0]);
      // A 23-hour night: 1am to 4am is two real hours, not three.
      expect(next.getTime() - at(2026, 3, 8, 1).getTime()).toBe(2 * 3_600_000);
      expect(planDate({ enabled: true, hour: 4 }, at(2026, 3, 8, 3, 59))).toBe('2026-03-07');
      expect(planDate({ enabled: true, hour: 4 }, next)).toBe('2026-03-08');
    });

    it('keeps the boundary on 4am local wall clock when the clocks fall back overnight', () => {
      const next = nextBoundary({ enabled: true, hour: 4 }, at(2026, 11, 1, 1));
      expect([next.getDate(), next.getHours(), next.getMinutes()]).toEqual([1, 4, 0]);
      expect(planDate({ enabled: true, hour: 4 }, next)).toBe('2026-11-01');
    });

    it('turns the day over at the first real instant past an hour the clocks skip', () => {
      // 2am does not exist on 2026-03-08: the day turns at 3am, when the
      // local hour first reads 2 or later.
      const next = nextBoundary({ enabled: true, hour: 2 }, at(2026, 3, 8, 1, 30));
      expect(next.getHours()).toBe(3);
      expect(planDate({ enabled: true, hour: 2 }, next)).toBe('2026-03-08');
    });
  });
});

// The dropdown's 13 options, 12am to 12pm (FS-KK5FT R40, R68, D3).
describe('RESET_HOURS and resetHourLabel', () => {
  it('should offer 12am to 12pm, by the hour', () => {
    expect(RESET_HOURS.map(resetHourLabel)).toEqual([
      '12am', '1am', '2am', '3am', '4am', '5am', '6am',
      '7am', '8am', '9am', '10am', '11am', '12pm',
    ]);
  });
});

// The per-plan cache (FS-KK5FT R34): anything but a well-formed setting is
// the default, on at 12am. The cache holds only the part that picks the date
// (R66): keep is never written to it, so it is never read back, and a value
// cached with a `keep` key still parses, without it.
describe('parseCachedReset', () => {
  const DEFAULT = { enabled: true, hour: 0 };

  it.each<[string, string | null, ResetDay]>([
    ['absent', null, DEFAULT],
    ['not JSON', '{oops', DEFAULT],
    ['not an object', '4', DEFAULT],
    ['null', 'null', DEFAULT],
    ['no hour', '{"enabled":false}', DEFAULT],
    ['an hour past 12pm', '{"enabled":true,"hour":13}', DEFAULT],
    ['a negative hour', '{"enabled":true,"hour":-1}', DEFAULT],
    ['a fractional hour', '{"enabled":true,"hour":4.5}', DEFAULT],
    ['enabled not a boolean', '{"enabled":"yes","hour":4}', DEFAULT],
    ['on at 4am', '{"enabled":true,"hour":4}', { enabled: true, hour: 4 }],
    ['off, hour kept', '{"enabled":false,"hour":12}', { enabled: false, hour: 12 }],
    ['a keep key, tolerated and dropped', '{"enabled":true,"hour":4,"keep":true}', { enabled: true, hour: 4 }],
  ])('%s', (_what, raw, want) => {
    expect(parseCachedReset(raw)).toStrictEqual(want);
  });
});

// Whether the timer re-arms and the date is re-read (FS-KK5FT R65, R66):
// keep moves neither the plan date nor the boundary, so a keep-only change is
// the same reset; the switch or the hour is not.
describe('sameReset', () => {
  const on4: DailyReset = { enabled: true, hour: 4, keep: false };

  it.each<[string, DailyReset, boolean]>([
    ['keep only', { ...on4, keep: true }, true],
    ['the hour', { ...on4, hour: 5 }, false],
    ['the switch', { ...on4, enabled: false }, false],
  ])('a change to %s', (_what, other, same) => {
    expect(sameReset(on4, other)).toBe(same);
  });
});

// The reset a response's settings carry (FS-KK5FT R28, R64), keep included.
describe('resetOf', () => {
  it('should read the switch, the hour and keep', () => {
    expect(
      resetOf({ resetEnabled: false, resetHour: 6, resetKeepTodos: true })
    ).toEqual({ enabled: false, hour: 6, keep: true });
  });
});

// The focus queue (FS-BQ6GA R20): what Focus mode serves, computed from a read.
describe('focusQueue', () => {
  const entry = (id: string, extra: { ticked?: boolean; skippedAt?: string } = {}) => ({
    id,
    ticked: false,
    ...extra,
  });

  it('should serve unticked entries by position, then skipped ones by skip time, oldest first', () => {
    const queue = focusQueue([
      entry('a', { skippedAt: '2026-12-10T09:30:00Z' }),
      entry('b', { ticked: true }),
      entry('c'),
      entry('d', { skippedAt: '2026-12-10T09:00:00Z' }),
      entry('e'),
    ]);
    expect(queue.map((e) => e.id)).toEqual(['c', 'e', 'd', 'a']);
  });

  it('should put an unticked entry back in its place, its skip kept', () => {
    const entries = [entry('a'), entry('b', { skippedAt: '2026-12-10T09:00:00Z' }), entry('c')];
    expect(focusQueue(entries).map((e) => e.id)).toEqual(['a', 'c', 'b']);
  });

  it('should be empty when every entry is ticked', () => {
    expect(focusQueue([entry('a', { ticked: true })])).toEqual([]);
  });
});

// The counter and eyebrow over the current to-do (FS-BQ6GA R43).
describe('focusCounter', () => {
  const entries = (ticked: number, open: number) => [
    ...Array.from({ length: ticked }, (_, i) => ({ id: `t${i}`, ticked: true })),
    ...Array.from({ length: open }, (_, i) => ({ id: `o${i}`, ticked: false })),
  ];

  it.each([
    ['nothing ticked: Start here', entries(0, 3), 'path', { count: '1 of 3', eyebrow: 'Start here' }],
    ['one ticked: Now', entries(1, 2), 'path', { count: '2 of 3', eyebrow: 'Now' }],
    ['Spotlight says Next up', entries(1, 2), 'spotlight', { count: '2 of 3', eyebrow: 'Next up' }],
    ['Spotlight starts at Start here too', entries(0, 2), 'spotlight', { count: '1 of 2', eyebrow: 'Start here' }],
  ] as const)('%s', (_, list, style, want) => {
    expect(focusCounter(list, style)).toEqual(want);
  });
});

// The focus style the card renders in (FS-BQ6GA R70): one it doesn't know is Up next, the default.
describe('focusStyleOf', () => {
  it.each([
    ['spotlight', 'spotlight'],
    ['up_next', 'up_next'],
    ['deck', 'deck'],
    ['path', 'path'],
    ['carousel', 'up_next'],
    [undefined, 'up_next'],
  ] as const)('%s → %s', (value, want) => {
    expect(focusStyleOf(value)).toBe(want);
  });
});

// Path's steps (FS-BQ6GA R61, S9): the ticked ones, then the queue, the links from the whys.
describe('pathSteps', () => {
  const entry = (id: string, extra: { ticked?: boolean; skippedAt?: string; reason?: string } = {}) => ({
    id,
    ticked: false,
    reason: `why ${id}`,
    ...extra,
  });

  it('should put the ticked steps first, then the queue, the first of it current', () => {
    const steps = pathSteps([
      entry('a', { skippedAt: '2026-12-10T09:00:00Z' }),
      entry('b'),
      entry('c', { ticked: true }),
      entry('d', { reason: '' }),
    ]);
    expect(steps.map((s) => [s.entry.id, s.state, s.link])).toEqual([
      ['c', 'done', undefined],
      ['b', 'current', undefined],
      // Each later step's why is the link from the step before; none without one.
      ['d', 'later', undefined],
      ['a', 'later', 'why a'],
    ]);
  });
});
