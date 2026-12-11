import { curveBox, type Curve } from './curve'
import type { Box } from './geometry'
import type { LineShape, Shape } from './shape'

/** A line's endpoints, in either order. */
export type Segment = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2'>

/** Both endpoints equal: a valid line with no direction. */
export function isZeroLength({ x1, y1, x2, y2 }: Segment): boolean {
  return x1 === x2 && y1 === y2
}

/**
 * A line's bounding box, derived and never stored: the curve's tight box, its bulge included
 * (FS-KP5R3 R102); straight, the box spanned by its endpoints, with zero width or height for a
 * vertical or horizontal line.
 */
export function lineBounds(line: Curve): Box {
  return curveBox(line)
}

/**
 * The axis-aligned bounding box of any shape: a box shape is its own box, a text its stored measured
 * box; a line spans its curve; a Pen stroke spans its points, its width left out (FS-KP5R3 R189).
 */
export function shapeBounds(shape: Shape): Box {
  if (shape.type === 'line') return lineBounds(shape)
  if (shape.type === 'pen') return pointsBox(shape.points)
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
}

/** The box spanned by flat x, y `points` (at least one point): zero-sized for one point. */
function pointsBox(points: readonly number[]): Box {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (let i = 0; i < points.length; i += 2) {
    left = Math.min(left, points[i])
    right = Math.max(right, points[i])
    top = Math.min(top, points[i + 1])
    bottom = Math.max(bottom, points[i + 1])
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}
