import type { Drawing } from '../model/shape'

/**
 * The History: whole-Drawing snapshots, in memory only. Pure, outside React and
 * the canvas. A step is any reducer action that changes `shapes` by identity, the same rule
 * autosave keys off, so no feature reports its own steps.
 */

/** The history depth: at most this many undo steps are kept; the oldest drops first. */
export const HISTORY_DEPTH = 100

export interface History {
  /** The Drawing before each recorded step, oldest first. */
  readonly past: readonly Drawing[]
  /** The Drawings an undo stepped back from, for redo. */
  readonly future: readonly Drawing[]
}

/** The History at the starting point: the loaded Drawing, or an empty one. */
export const EMPTY_HISTORY: History = { past: [], future: [] }

/** `stack` with `drawing` pushed on top, keeping at most `depth` entries, the oldest dropped first. */
function push(stack: readonly Drawing[], drawing: Drawing, depth: number): readonly Drawing[] {
  const next = [...stack, drawing]
  return next.length > depth ? next.slice(next.length - depth) : next
}

/** `history` with one step recorded: `before` is the Drawing the step changed. It clears redo. */
export function recordStep(history: History, before: Drawing, depth: number = HISTORY_DEPTH): History {
  return { past: push(history.past, before, depth), future: [] }
}

export function canUndo(history: History): boolean {
  return history.past.length > 0
}

export function canRedo(history: History): boolean {
  return history.future.length > 0
}

/** Where an undo or redo lands: the Drawing to show and the History after the move. */
export interface Landing {
  history: History
  shapes: Drawing
}

/**
 * The Drawing one undo lands on and the History after it, or null with nothing to undo.
 * `current`, the Drawing being stepped back from, goes onto the future for redo.
 */
export function stepBack(history: History, current: Drawing, depth: number = HISTORY_DEPTH): Landing | null {
  if (!canUndo(history)) return null
  const shapes = history.past[history.past.length - 1]
  return { history: { past: history.past.slice(0, -1), future: push(history.future, current, depth) }, shapes }
}

/**
 * The Drawing one redo lands on and the History after it, or null with nothing to redo.
 * `current`, the Drawing being stepped forward from, goes back onto the past.
 */
export function stepForward(history: History, current: Drawing, depth: number = HISTORY_DEPTH): Landing | null {
  if (!canRedo(history)) return null
  const shapes = history.future[history.future.length - 1]
  return { history: { past: push(history.past, current, depth), future: history.future.slice(0, -1) }, shapes }
}

/**
 * The ids added, removed or replaced (by object identity, per id) between `from` and `landing`,
 * kept only if the id exists in `landing`. A removed id is never in `landing`, so the result
 * is every landing shape that `from` does not hold as the very same object.
 */
export function touchedIds(from: Drawing, landing: Drawing): ReadonlySet<string> {
  const before = new Map(from.map((shape) => [shape.id, shape]))
  return new Set(landing.filter((shape) => before.get(shape.id) !== shape).map((shape) => shape.id))
}

/**
 * Wraps a reducer so that every action that changes `shapes` by identity records one step.
 * This is the only place a step is recorded. An action that sets `history` itself (undo, redo)
 * manages its own History and is left alone, so it must not also change `shapes` for any other
 * reason: an action with two effects runs as two passes through the wrapped reducer instead.
 */
export function withHistory<S extends { shapes: Drawing; history: History }, A>(
  reducer: (state: S, action: A) => S,
): (state: S, action: A) => S {
  return (state, action) => {
    const next = reducer(state, action)
    if (next.shapes === state.shapes || next.history !== state.history) return next
    return { ...next, history: recordStep(state.history, state.shapes) }
  }
}
