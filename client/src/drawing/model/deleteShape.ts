import type { Drawing } from './shape'

/**
 * The Drawing without the shapes named in `ids`, the rest kept in z-order.
 * Stale ids are ignored. When nothing is removed the same list is returned, so `shapes`
 * keeps its identity and nothing autosaves.
 */
export function deleteShapes(shapes: Drawing, ids: ReadonlySet<string>): Drawing {
  const kept = shapes.filter((shape) => !ids.has(shape.id))
  return kept.length === shapes.length ? shapes : kept
}
