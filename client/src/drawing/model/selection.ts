import { seenBounds } from './bind'
import type { Box } from './geometry'
import type { Drawing, Shape } from './shape'

/** Gap, in CSS px, between a shape and its selection highlight. */
export const SELECTION_GAP = 4

/**
 * The highlight box for a selected shape: its bounding box grown by the gap on every side.
 * For a line that is its curve's box, the bulge included (straight, its endpoints' box), so a
 * horizontal or vertical line still gets a visible box. A line with a bound end in `shapes` wraps its
 * painted piece (R174).
 */
export function selectionBox(shape: Shape, shapes: Drawing): Box {
  const box = seenBounds(shape, shapes)
  return {
    x: box.x - SELECTION_GAP,
    y: box.y - SELECTION_GAP,
    width: box.width + 2 * SELECTION_GAP,
    height: box.height + 2 * SELECTION_GAP,
  }
}

/** The Selection with `id` added if it was out, or removed if it was in; never mutates its input. */
export function toggleSelection(selection: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const next = new Set(selection)
  if (!next.delete(id)) next.add(id)
  return next
}

/** One highlight box per selected shape, in list order; a stale id has no shape, so no box. */
export function selectionBoxes(shapes: Drawing, selectedIds: ReadonlySet<string>): Box[] {
  return shapes.filter((shape) => selectedIds.has(shape.id)).map((shape) => selectionBox(shape, shapes))
}
