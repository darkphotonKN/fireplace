import { loosen } from './bind'
import type { Drawing } from './shape'

/**
 * The Drawing without the shapes named in `ids`, the rest kept in z-order, and every line end bound
 * to a removed box freed where it was painted, its `bend` kept (FS-KP5R3 R178). Stale ids are
 * ignored. When nothing is removed the same list is returned, so `shapes` keeps its identity and
 * nothing autosaves.
 */
export function deleteShapes(shapes: Drawing, ids: ReadonlySet<string>): Drawing {
  const kept = shapes.filter((shape) => !ids.has(shape.id))
  if (kept.length === shapes.length) return shapes
  const stays = (id: string) => !ids.has(id)
  // Painted in `shapes`, where the removed boxes still are.
  return kept.map((shape) => (shape.type === 'line' ? loosen(shape, shapes, stays) : shape))
}
