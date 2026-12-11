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
 * box; a line spans its curve.
 */
export function shapeBounds(shape: Shape): Box {
  if (shape.type === 'line') return lineBounds(shape)
  return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
}
