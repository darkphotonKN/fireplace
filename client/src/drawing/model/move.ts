import { clampToCanvas, type CanvasExtent, type Point } from './geometry'
import type { Shape } from './shape'

/**
 * The shapes after a move from `press` to `current`, all shifted by the same displacement.
 * The pointer is clamped to `[0, width] × [0, height]` first, so the grabbed point stays on the
 * canvas; the group is not clamped, so other members may leave it. Only position changes, and
 * order is kept. With no displacement the result is `starts` itself, so "no movement" is
 * `=== starts`.
 */
export function moveShapes(
  starts: readonly Shape[],
  press: Point,
  current: Point,
  canvas: CanvasExtent,
): readonly Shape[] {
  const { dx, dy } = clampedDelta(press, current, canvas)
  if (dx === 0 && dy === 0) return starts
  return starts.map((shape) => translate(shape, dx, dy))
}

/** The displacement from `press` to `current`, with the pointer clamped to the canvas. */
function clampedDelta(press: Point, current: Point, canvas: CanvasExtent): { dx: number; dy: number } {
  const pointer = clampToCanvas(current, canvas)
  return { dx: pointer.x - press.x, dy: pointer.y - press.y }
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
