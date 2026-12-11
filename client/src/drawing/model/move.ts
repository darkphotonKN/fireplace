import type { Point } from './geometry'
import type { Shape } from './shape'

/**
 * The shapes after a move from `press` to `current`, all shifted by the same displacement, however
 * far: the drawing has no edges (FS-KP5R3 R77), so negative coordinates are fine. Only position
 * changes, and order is kept. With no displacement the result is `starts` itself, so "no movement"
 * is `=== starts`.
 */
export function moveShapes(starts: readonly Shape[], press: Point, current: Point): readonly Shape[] {
  const dx = current.x - press.x
  const dy = current.y - press.y
  if (dx === 0 && dy === 0) return starts
  return starts.map((shape) => translate(shape, dx, dy))
}

/**
 * The one place that knows what "translate" means per shape type: a box or text
 * moves `x`/`y`, a line both endpoints.
 */
function translate(shape: Shape, dx: number, dy: number): Shape {
  if (shape.type === 'line') {
    return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy }
  }
  return { ...shape, x: shape.x + dx, y: shape.y + dy }
}
