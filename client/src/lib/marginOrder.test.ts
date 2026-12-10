// @vitest-environment node
import { describe, it, expect } from 'vitest';
import type { ChecklistItem } from '@/services/api';
import { moveDrawingOnto, moveDrawingStep, moveRowOnto, moveRowStep, placeAfterRow, planRows } from './marginOrder';

/** FS-KP5R3 G28: a row (an item and the drawings after it) moves as one; the order sent is the whole set. */
const it_ = (id: string, type: 'task' | 'note' | 'drawing' = 'task', parentId?: string): ChecklistItem => ({
  id,
  description: id,
  done: false,
  scope: 'longterm',
  type,
  parentId,
});

// The sample plan: milestone, drawing, note, drawing, milestone, drawing, with a step under m1.
const plan = [
  it_('m1'),
  it_('s1', 'task', 'm1'),
  it_('d1', 'drawing'),
  it_('n1', 'note'),
  it_('d2', 'drawing'),
  it_('m2'),
  it_('d3', 'drawing'),
];

describe('planRows', () => {
  it('should put each drawing after the row it follows, and drawings with none first in a lead row', () => {
    const groups = [it_('d0', 'drawing'), it_('m1'), it_('d1', 'drawing'), it_('n1', 'note')].map((item) => ({
      item,
      children: [],
    }));
    expect(planRows(groups).map((row) => row.map((g) => g.item.id))).toEqual([['d0'], ['m1', 'd1'], ['n1']]);
  });
});

describe('moveRowStep', () => {
  it('should carry the drawings that follow a row when it moves', () => {
    expect(moveRowStep(plan, 'n1', 'up')).toEqual(['n1', 'd2', 'm1', 'd1', 'm2', 'd3']);
    expect(moveRowStep(plan, 'm1', 'down')).toEqual(['n1', 'd2', 'm1', 'd1', 'm2', 'd3']);
  });

  it('should keep the lead row first and refuse a step past either end', () => {
    const led = [it_('d0', 'drawing'), it_('m1'), it_('m2')];
    expect(moveRowStep(led, 'm1', 'up')).toBeNull();
    expect(moveRowStep(led, 'm2', 'up')).toEqual(['d0', 'm2', 'm1']);
    expect(moveRowStep(led, 'm2', 'down')).toBeNull();
  });

  it('should step among the visible rows, hidden rows and drawings keeping their slots', () => {
    // Under Notes: only n1 and n2 show; m1's row and the drawings are hidden but still sent.
    const items = [it_('n1', 'note'), it_('d1', 'drawing'), it_('m1'), it_('n2', 'note'), it_('d2', 'drawing')];
    expect(moveRowStep(items, 'n1', 'down', new Set(['n1', 'n2']))).toEqual(['n2', 'd2', 'm1', 'n1', 'd1']);
  });
});

describe('moveRowOnto', () => {
  it("should land a dragged row in the target row's place, carrying its drawings", () => {
    expect(moveRowOnto(plan, 'm2', 'm1')).toEqual(['m2', 'd3', 'm1', 'd1', 'n1', 'd2']);
  });

  it("should read a drop on a drawing as a drop on that drawing's row, and refuse its own row or the lead row", () => {
    expect(moveRowOnto(plan, 'm1', 'd3')).toEqual(['n1', 'd2', 'm2', 'd3', 'm1', 'd1']);
    expect(moveRowOnto(plan, 'm1', 'd1')).toBeNull();
    expect(moveRowOnto([it_('d0', 'drawing'), it_('m1'), it_('m2')], 'm2', 'd0')).toBeNull();
  });
});

describe('placeAfterRow', () => {
  it("should put a drawing first in another row's margin, right after its item", () => {
    expect(placeAfterRow(plan, 'd3', 'n1')).toEqual(['m1', 'd1', 'n1', 'd3', 'd2', 'm2']);
  });

  it('should send nothing when the drawing is already there', () => {
    expect(placeAfterRow(plan, 'd2', 'n1')).toBeNull();
  });
});

// A drawing moves alone (G28): only its own place changes, so every other drawing keeps the item
// it is beside. Under the Drawings filter only drawings show, which is where a swap among them
// would carry one drawing into another's row.
describe('moving a drawing', () => {
  const ids = (order: string[] | null) => order ?? [];
  /** The item each drawing is beside in `order`: the nearest non-drawing before it, or the lead row. */
  const neighbours = (order: string[]) => {
    let last = 'lead';
    const out: Record<string, string> = {};
    for (const id of order) {
      if (id.startsWith('d')) out[id] = last;
      else last = id;
    }
    return out;
  };
  const keepsOthers = (order: string[] | null, moved: string) => {
    const before = neighbours(['m1', 'd1', 'n1', 'd2', 'm2', 'd3']);
    const after = neighbours(ids(order));
    for (const d of ['d1', 'd2', 'd3'].filter((d) => d !== moved)) expect(after[d]).toBe(before[d]);
  };
  const top = plan.filter((i) => !i.parentId);
  const drawingsOnly = new Set(['d1', 'd2', 'd3']);

  it('should step a drawing past the next shown drawing under the Drawings filter, moving nothing else', () => {
    const order = moveDrawingStep(plan, 'd1', 'down', drawingsOnly);
    expect(order).toEqual(['m1', 'n1', 'd2', 'd1', 'm2', 'd3']);
    keepsOthers(order, 'd1');
  });

  it('should step a drawing before the previous shown drawing under the Drawings filter, moving nothing else', () => {
    const order = moveDrawingStep(plan, 'd3', 'up', drawingsOnly);
    expect(order).toEqual(['m1', 'd1', 'n1', 'd3', 'd2', 'm2']);
    keepsOthers(order, 'd3');
  });

  it('should refuse a step past either end of the shown drawings', () => {
    expect(moveDrawingStep(plan, 'd1', 'up', drawingsOnly)).toBeNull();
    expect(moveDrawingStep(plan, 'd3', 'down', drawingsOnly)).toBeNull();
  });

  it('should step one place in the whole order under All, which can carry it into the next row', () => {
    expect(moveDrawingStep(top, 'd1', 'down')).toEqual(['m1', 'n1', 'd1', 'd2', 'm2', 'd3']);
  });

  it('should land a dragged drawing beside the drawing it was dropped on, moving nothing else', () => {
    const down = moveDrawingOnto(plan, 'd1', 'd3', drawingsOnly);
    expect(down).toEqual(['m1', 'n1', 'd2', 'm2', 'd3', 'd1']);
    keepsOthers(down, 'd1');
    const up = moveDrawingOnto(plan, 'd3', 'd1', drawingsOnly);
    expect(up).toEqual(['m1', 'd3', 'd1', 'n1', 'd2', 'm2']);
    keepsOthers(up, 'd3');
    expect(moveDrawingOnto(plan, 'd1', 'd1', drawingsOnly)).toBeNull();
  });
});
