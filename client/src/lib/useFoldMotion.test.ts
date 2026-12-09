import { describe, it, expect } from 'vitest';

import { diffFrames, type CardFrame } from './useFoldMotion';

/**
 * What moves when a fit-first card re-folds (FS-FSFEC §Change: fit-first
 * milestone card, R74, R76): rows joining or leaving a card's drawn set, and
 * the counts that change.
 */

const frames = (entries: Record<string, CardFrame>) => new Map(Object.entries(entries));
const frame = (ids: string[], done = 0, more = 0): CardFrame => ({ ids, done, more });

describe('diffFrames', () => {
  it('should move nothing on the first frame', () => {
    expect(diffFrames(null, frames({ m: frame(['a', 'b'], 3, 2) }))).toEqual({
      entering: [], leaving: [], pulses: [],
    });
  });

  it('should send a ticked row out and let the next hidden row in, pulsing both counts', () => {
    const before = frames({ m: frame(['a', 'b', 'c'], 3, 2) });
    const after = frames({ m: frame(['b', 'c', 'd'], 4, 1) });
    expect(diffFrames(before, after)).toEqual({
      entering: ['d'], leaving: ['a'], pulses: ['m:done', 'm:more'],
    });
  });

  it('should not pulse a count that appears or disappears, only one that changes', () => {
    const before = frames({ m: frame(['a', 'b', 'c'], 0, 0) });
    const after = frames({ m: frame(['c'], 2, 0) });
    expect(diffFrames(before, after).pulses).toEqual([]);
  });

  it('should leave a card that was not on screen before at rest', () => {
    // Paged to, expanded from collapsed, or just created: no history, no motion.
    const before = frames({ m: frame(['a']) });
    const after = frames({ m: frame(['a']), n: frame(['x', 'y'], 2, 1) });
    expect(diffFrames(before, after)).toEqual({ entering: [], leaving: [], pulses: [] });
  });

  it('should keep cards apart', () => {
    const before = frames({ m: frame(['a', 'b']), n: frame(['x']) });
    const after = frames({ m: frame(['a']), n: frame(['x', 'y']) });
    expect(diffFrames(before, after)).toEqual({ entering: ['y'], leaving: ['b'], pulses: [] });
  });
});
