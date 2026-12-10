import { describe, expect, it } from 'vitest';
import { besidePhrase, drawingSpotHref, marginRows, neighbourOf, type MarginItem } from './margin';

/** FS-KP5R3 G25: a drawing sits in the margin beside the nearest earlier item that isn't a drawing. */
const item = (id: string, type: MarginItem['type'], extra: Partial<MarginItem> = {}): MarginItem => ({
  id,
  type,
  description: id,
  ...extra,
});

// The six-item sample plan: milestone, drawing, note, drawing, milestone, drawing.
const plan = [
  item('m1', 'task'),
  item('d1', 'drawing'),
  item('n1', 'note'),
  item('d2', 'drawing'),
  item('m2', 'task'),
  item('d3', 'drawing'),
];

describe('marginRows', () => {
  it('should give each non-drawing item the drawings that follow it, in order', () => {
    expect(marginRows(plan).map((r) => [r.item?.id ?? null, r.drawings.map((d) => d.id)])).toEqual([
      ['m1', ['d1']],
      ['n1', ['d2']],
      ['m2', ['d3']],
    ]);
  });

  it('should put drawings before any item in a lead row, and skip archived, nested and daily items', () => {
    const rows = marginRows([
      item('d0', 'drawing'),
      item('a', 'task', { archived: true }),
      item('d1', 'drawing'),
      item('m1', 'task'),
      item('child', 'task', { parentId: 'm1' }),
      item('daily', 'task', { scope: 'daily' }),
      item('d2', 'drawing', { archived: true }),
    ]);

    expect(rows.map((r) => [r.item?.id ?? null, r.drawings.map((d) => d.id)])).toEqual([
      [null, ['d0', 'd1']],
      ['m1', []],
    ]);
  });

  it('should give no rows for an empty plan', () => {
    expect(marginRows([])).toEqual([]);
  });
});

describe('neighbourOf', () => {
  it('should name the nearest earlier item that is not a drawing', () => {
    expect(neighbourOf(plan, 'd1')).toEqual({ kind: 'item', item: plan[0] });
    expect(neighbourOf(plan, 'd2')).toEqual({ kind: 'item', item: plan[2] });
    expect(neighbourOf(plan, 'd3')).toEqual({ kind: 'item', item: plan[4] });
  });

  it('should place a drawing first in the order in the lead row', () => {
    expect(neighbourOf([item('d0', 'drawing'), ...plan], 'd0')).toEqual({ kind: 'lead' });
  });

  it('should find nothing for a drawing that is not among the live items', () => {
    expect(neighbourOf(plan, 'gone')).toBeUndefined();
    expect(neighbourOf([...plan, item('d9', 'drawing', { archived: true })], 'd9')).toBeUndefined();
    expect(neighbourOf(plan, 'm1')).toBeUndefined();
  });
});

describe('besidePhrase', () => {
  it('should name the neighbour, a note by its first line, and the lead row by its words', () => {
    expect(besidePhrase({ kind: 'item', item: item('Goroutines', 'task') })).toBe('beside Goroutines');
    expect(
      besidePhrase({ kind: 'item', item: { id: 'n', type: 'note', description: '\nWhy context first\nmore' } }),
    ).toBe('beside Why context first');
    expect(besidePhrase({ kind: 'lead' })).toBe('at the top of the margin');
  });
});

describe('drawingSpotHref', () => {
  it("should open the plan at the drawing's spot (G32)", () => {
    expect(drawingSpotHref('plan-1', 'item-9')).toBe('/plan/plan-1#drawing-item-9');
  });
});
