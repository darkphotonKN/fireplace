import { loosened, rebound } from './bind'
import { moveShapes } from './move'
import type { Drawing, Shape } from './shape'

/** The paste offset step in CSS px: the nth paste lands n steps right and down. */
export const PASTE_STEP = 16

/**
 * What a copy stores: a copy of every selected shape that exists, in list order
 * so their relative z-order holds. Stale ids are skipped; an empty result means nothing to copy.
 * A line keeps a bind only to a box copied with it; an end bound to a box left out is freed in the
 * copy where the original's end is painted (FS-KP5R3 R180). The originals are untouched.
 */
export function copiedShapes(shapes: Drawing, selectedIds: ReadonlySet<string>): Shape[] {
  const selected = shapes.filter((shape) => selectedIds.has(shape.id))
  return loosened(shapes, selected).map((shape) => ({ ...shape }))
}

/**
 * The placed copies: each of `shapes` with the id at its index in `ids`, every other field (Style,
 * arrowheads, text, measured box) kept, moved `offset` px right and down as a move would move them,
 * however far that lands, in view or not (FS-KP5R3 R77). A line's bind to a box among `shapes` names
 * that box's copy (R180); a bind to any other box is dropped, the end where it is. Paste passes
 * `count` × step from the copied positions; duplicate passes one step from the current ones.
 */
export function placeCopies(shapes: readonly Shape[], ids: readonly string[], offset: number): Shape[] {
  const newIds = new Map(shapes.map((shape, i) => [shape.id, ids[i]]))
  const moved = moveShapes(shapes, { x: 0, y: 0 }, { x: offset, y: offset })
  return moved.map((shape, i) => (shape.type === 'line' ? rebound({ ...shape, id: ids[i] }, newIds) : { ...shape, id: ids[i] }))
}

