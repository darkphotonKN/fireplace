// @vitest-environment node
import { describe, it, expect } from 'vitest';

import { boundCard, type BoundedRow } from './boundedCard';

/**
 * A bounded milestone card (FS-FSFEC §Change: bounded milestone card, R50–R55):
 * which of a card's rows it draws, and what the done line and the overflow
 * link count.
 */

const task = (id: string, done = false): BoundedRow => ({ id, done, type: 'task' });
const note = (id: string): BoundedRow => ({ id, done: false, type: 'note' });
const ids = (rows: readonly BoundedRow[]) => rows.map((r) => r.id);
const none = new Set<string>();

describe('boundCard', () => {
  it('should fold the done steps and draw the first five open ones, counting the rest', () => {
    // 14 done and 8 open, interleaved; every third step is open: s0 s3 s6 s9 s12 s15 s18 s21 (8 open, 14 done).
    const rows = Array.from({ length: 22 }, (_, i) => task(`s${i}`, i % 3 !== 0));
    const card = boundCard(rows, none);
    expect(ids(card.drawn)).toEqual(['s0', 's3', 's6', 's9', 's12']);
    expect(card.doneCount).toBe(14);
    expect(card.moreCount).toBe(3);
  });

  it('should count note steps as open rows and never as done', () => {
    const rows = [task('t1'), note('n1'), task('t2'), note('n2'), note('n3'), task('t3'), note('n4')];
    const card = boundCard(rows, none);
    expect(ids(card.drawn)).toEqual(['t1', 'n1', 't2', 'n2', 'n3']);
    expect(card.doneCount).toBe(0);
    expect(card.moreCount).toBe(2);
  });

  it('should draw every row of a small card, with nothing folded or over', () => {
    const rows = [task('a'), note('b'), task('c'), task('d'), task('e')];
    expect(boundCard(rows, none)).toEqual({ drawn: rows, doneCount: 0, moreCount: 0 });
  });

  it('should give nothing for a card with no steps', () => {
    expect(boundCard([], none)).toEqual({ drawn: [], doneCount: 0, moreCount: 0 });
  });

  it('should fold every step of an all-done card and draw none', () => {
    const card = boundCard([task('a', true), task('b', true)], none);
    expect(card).toEqual({ drawn: [], doneCount: 2, moreCount: 0 });
  });

  it('should draw kept rows in plan order and leave them out of both counts', () => {
    const rows = [
      task('d1', true),
      task('o1'),
      task('d2', true),
      task('o2'),
      task('o3'),
      task('o4'),
      task('o5'),
      task('o6'),
      task('o7'),
    ];
    const card = boundCard(rows, new Set(['o7', 'd2']));
    expect(ids(card.drawn)).toEqual(['o1', 'd2', 'o2', 'o3', 'o4', 'o5', 'o7']);
    expect(card.doneCount).toBe(1);
    expect(card.moreCount).toBe(1);
  });

  it('should give a kept open row no window slot, so keeping a row never hides another (R57)', () => {
    // o1 kept and open (unticked again, or a copy landing mid-window): the
    // window still holds five other open rows, so the row that joined stays.
    const rows = ['o1', 'o2', 'o3', 'o4', 'o5', 'o6', 'o7'].map((id) => task(id));
    const card = boundCard(rows, new Set(['o1']));
    expect(ids(card.drawn)).toEqual(['o1', 'o2', 'o3', 'o4', 'o5', 'o6']);
    expect(card.moreCount).toBe(1);
  });
});
