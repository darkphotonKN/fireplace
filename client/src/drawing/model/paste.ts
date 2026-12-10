import { shapeBounds } from './bounds'
import type { CanvasExtent, Point } from './geometry'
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
 * The placed copies: each of `shapes` with the id at its index in
 * `ids`, every other field (Style, arrowheads, text, measured box) kept, moved `offset` px right and
 * down as a move would move them. The top-left of the group's bounding box is the grabbed point, and
 * it is clamped to `canvas` exactly as a move clamps the pointer, so the layout holds and
 * other parts may leave the canvas; at the edge repeated placements stack on the clamped spot.
 * Paste passes `count` × step from the copied positions; duplicate passes one step from the current ones.
 */
export function placeCopies(
  shapes: readonly Shape[],
  ids: readonly string[],
  offset: number,
  canvas: CanvasExtent,
): Shape[] {
  if (shapes.length === 0) return []
  const grabbed = topLeft(shapes)
  const moved = moveShapes(shapes, grabbed, { x: grabbed.x + offset, y: grabbed.y + offset }, canvas)
  return moved.map((shape, i) => ({ ...shape, id: ids[i] }))
}

/** The top-left corner of the union of the shapes' bounds; `shapes` is non-empty. */
function topLeft(shapes: readonly Shape[]): Point {
  const boxes = shapes.map(shapeBounds)
  return { x: Math.min(...boxes.map((box) => box.x)), y: Math.min(...boxes.map((box) => box.y)) }
}
