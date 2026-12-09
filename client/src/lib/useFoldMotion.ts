import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * The motion of a fit-first card re-folding (FS-FSFEC §Change: fit-first
 * milestone card, R74–R76). Each render the grid hands over one frame per card
 * on screen; comparing it with the last frame says which rows unfold in, which
 * fold out, and which counts pulse. A card with no last frame (first render,
 * paged to, expanded from collapsed, just created) draws at rest.
 */

/** How long a fold runs; matches the `fold-in` / `fold-out` animations. */
export const FOLD_MS = 300;

/** One card's state as drawn: its drawn row ids and its two counts. */
export interface CardFrame {
  ids: readonly string[];
  /** The chip's count; 0 without a chip. */
  done: number;
  /** The overflow's count; 0 without an overflow line. */
  more: number;
}

export interface FoldMotion {
  /** Rows that just joined a card's drawn set: they unfold. */
  entering: string[];
  /** Rows that just left it: drawn a moment longer, inert, while they fold. */
  leaving: string[];
  /** `<cardId>:done` or `<cardId>:more` for a count that changed. */
  pulses: string[];
}

export function diffFrames(
  before: ReadonlyMap<string, CardFrame> | null,
  after: ReadonlyMap<string, CardFrame>
): FoldMotion {
  const motion: FoldMotion = { entering: [], leaving: [], pulses: [] };
  if (!before) return motion;
  for (const [card, now] of after) {
    const was = before.get(card);
    if (!was) continue;
    const had = new Set(was.ids);
    const has = new Set(now.ids);
    motion.entering.push(...now.ids.filter((id) => !had.has(id)));
    motion.leaving.push(...was.ids.filter((id) => !has.has(id)));
    // A count that appears or goes is its line arriving or leaving, not a change.
    if (was.done > 0 && now.done > 0 && was.done !== now.done) motion.pulses.push(`${card}:done`);
    if (was.more > 0 && now.more > 0 && was.more !== now.more) motion.pulses.push(`${card}:more`);
  }
  return motion;
}

export interface FoldState {
  entering: ReadonlySet<string>;
  leaving: ReadonlySet<string>;
  pulses: ReadonlySet<string>;
}

const REST: FoldState = { entering: new Set(), leaving: new Set(), pulses: new Set() };

const withAll = (set: ReadonlySet<string>, ids: string[]) =>
  ids.length ? new Set([...set, ...ids]) : set;
const without = (set: ReadonlySet<string>, ids: string[]) => {
  if (!ids.some((id) => set.has(id))) return set;
  const next = new Set(set);
  ids.forEach((id) => next.delete(id));
  return next;
};

/**
 * Feed it this render's frames (a new map whenever they may have changed);
 * it returns what is moving. Each change runs for `FOLD_MS`, then settles.
 * Under reduced motion the grid's classes draw nothing moving; the state here
 * is the same either way.
 */
export function useFoldMotion(frames: ReadonlyMap<string, CardFrame>): FoldState {
  const last = useRef<ReadonlyMap<string, CardFrame> | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [state, setState] = useState<FoldState>(REST);

  // Before paint, so a leaving row never blinks out for a frame.
  useLayoutEffect(() => {
    const motion = diffFrames(last.current, frames);
    last.current = frames;
    const { entering, leaving, pulses } = motion;
    if (!entering.length && !leaving.length && !pulses.length) return;
    setState((s) => ({
      // A row back before its fold ended is simply drawn again.
      entering: withAll(without(s.entering, leaving), entering),
      leaving: withAll(without(s.leaving, entering), leaving),
      pulses: withAll(s.pulses, pulses),
    }));
    timers.current.push(
      setTimeout(() => {
        setState((s) => ({
          entering: without(s.entering, entering),
          leaving: without(s.leaving, leaving),
          pulses: without(s.pulses, pulses),
        }));
      }, FOLD_MS + 40)
    );
  }, [frames]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  return state;
}
