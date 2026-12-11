import { moveShapes } from './move'
import type { Drawing, Shape } from './shape'

/** The paste offset step in CSS px: the nth paste lands n steps right and down. */
export const PASTE_STEP = 16

/**
 * What a copy stores: a copy of every selected shape that exists, in list order
 * so their relative z-order holds. Stale ids are skipped; an empty result means nothing to copy.
 */
export function copiedShapes(shapes: Drawing, selectedIds: ReadonlySet<string>): Shape[] {
  return shapes.filter((shape) => selectedIds.has(shape.id)).map((shape) => ({ ...shape }))
}

/**
 * The placed copies: each of `shapes` with the id at its index in `ids`, every other field (Style,
 * arrowheads, text, measured box) kept, moved `offset` px right and down as a move would move them,
 * however far that lands, in view or not (FS-KP5R3 R77). Paste passes `count` × step from the
 * copied positions; duplicate passes one step from the current ones.
 */
export function placeCopies(shapes: readonly Shape[], ids: readonly string[], offset: number): Shape[] {
  const moved = moveShapes(shapes, { x: 0, y: 0 }, { x: offset, y: offset })
  return moved.map((shape, i) => ({ ...shape, id: ids[i] }))
}
