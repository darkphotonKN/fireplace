// @vitest-environment node
import { describe, it, expect } from 'vitest';

import { fitCard, type BoundedRow } from './boundedCard';

/**
 * A fit-first milestone card (FS-FSFEC §Change: fit-first milestone card,
 * R64–R72): which rows it draws, whether its done steps fold into the chip,
 * and what the overflow line counts.
 */

const task = (id: string, done = false): BoundedRow => ({ id, done, type: 'task' });
const note = (id: string): BoundedRow => ({ id, done: false, type: 'note' });
/** `done` done task steps, then `open` open ones: d0 d1 … o0 o1 … */
const card = (done: number, open: number) => [
  ...Array.from({ length: done }, (_, i) => task(`d${i}`, true)),
  ...Array.from({ length: open }, (_, i) => task(`o${i}`)),
];
const ids = (rows: readonly BoundedRow[]) => rows.map((r) => r.id);
const range = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`);

describe('fitCard', () => {
  it.each([
    // [what, done, open, drawn, folded chip count, more]
    ['fits at seven rows: everything, crossed out in place', 3, 4, [...range('d', 3), ...range('o', 4)], 0, 0],
    ['fits with one done step', 1, 6, ['d0', ...range('o', 6)], 0, 0],
    ['folds when the done steps are what make it fit', 3, 5, range('o', 5), 3, 0],
    ['folds to the chip and six open rows: seven lines', 3, 6, range('o', 6), 3, 0],
    ['folds and overflows: chip, five open rows, the rest counted', 14, 8, range('o', 5), 14, 3],
    ['never folds a single done step; six rows and the rest counted', 1, 8, ['d0', ...range('o', 5)], 0, 3],
    ['overflows with nothing done: six rows and the rest counted', 0, 9, range('o', 6), 0, 3],
  ])('%s', (_, done, open, drawn, doneCount, moreCount) => {
    const fit = fitCard(card(done, open), false);
    expect(ids(fit.drawn)).toEqual(drawn);
    expect(fit.doneCount).toBe(doneCount);
    expect(fit.moreCount).toBe(moreCount);
  });

  it('should fade the last drawn row only when rows are left over', () => {
    expect(fitCard(card(14, 8), false).fadedId).toBe('o4');
    expect(fitCard(card(0, 9), false).fadedId).toBe('o5');
    expect(fitCard(card(3, 5), false).fadedId).toBeNull();
  });

  it('should count note steps as open rows, never as done', () => {
    const rows = [task('d0', true), task('d1', true), note('n0'), task('o0'), note('n1'),
      note('n2'), task('o1'), note('n3'), note('n4')];
    const fit = fitCard(rows, false);
    expect(ids(fit.drawn)).toEqual(['n0', 'o0', 'n1', 'n2', 'o1']);
    expect(fit.doneCount).toBe(2);
    expect(fit.moreCount).toBe(2);
  });

  it('should draw every row with the chip on top when the card is shown', () => {
    const rows = card(14, 8);
    const fit = fitCard(rows, true);
    expect(fit.drawn).toEqual(rows);
    expect(fit.doneCount).toBe(14);
    expect(fit.moreCount).toBe(0);
    expect(fit.fadedId).toBeNull();
  });

  it('should ignore shown on a card that has nothing to fold', () => {
    expect(fitCard(card(3, 4), true)).toEqual(fitCard(card(3, 4), false));
    expect(fitCard(card(1, 8), true)).toEqual(fitCard(card(1, 8), false));
  });

  it('should give nothing for a card with no steps', () => {
    expect(fitCard([], false)).toEqual({ drawn: [], doneCount: 0, moreCount: 0, fadedId: null });
  });
});
