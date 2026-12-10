import { isZeroLength, type Segment } from './bounds'
import type { Box, Point } from './geometry'
import { layoutLineLabel } from './label'
import type { BoxShape, Drawing, LineShape, Shape, TextShape } from './shape'
import type { TextMeasurer } from './text'

/** How near the stroke, in CSS px, a press must be to hit a line. A tunable. */
export const LINE_HIT_TOLERANCE = 6

/**
 * The id of the topmost shape `point` hits, or null.
 * Topmost = latest in the list, across all types. A box shape is hit inside, edges inclusive,
 * no tolerance, and never when zero-width or zero-height. A line is hit near its stroke
 * and, given the `measurer` its Label is laid out with, anywhere in its label box.
 */
export function hitTest(shapes: Drawing, point: Point, measurer?: TextMeasurer): string | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (contains(shapes[i], point, measurer)) return shapes[i].id
  }
  return null
}

/** The shortest distance from `point` to the segment `(x1,y1)–(x2,y2)`; a zero-length segment is a point. */
export function distanceToSegment({ x: px, y: py }: Point, { x1, y1, x2, y2 }: Segment): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : clamp01(((px - x1) * dx + (py - y1) * dy) / lengthSquared)
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}

function contains(shape: Shape, point: Point, measurer: TextMeasurer | undefined): boolean {
  switch (shape.type) {
    case 'line':
      return lineContains(shape, point) || (measurer !== undefined && lineLabelContains(shape, point, measurer))
    case 'text':
      return textContains(shape, point)
    default:
      return boxContains(shape, point)
  }
}

/** Inside the stored box, edges inclusive; never when zero-width or zero-height. Never measures. */
function textContains(shape: TextShape, point: Point): boolean {
  if (shape.width <= 0 || shape.height <= 0) return false
  return inBox(shape, point)
}

/**
 * Near the segment, boundary inclusive, never the arrowheads. Only a zero-length line
 * is degenerate; a horizontal or vertical one is hit normally.
 */
function lineContains(line: LineShape, point: Point): boolean {
  if (isZeroLength(line)) return false
  return distanceToSegment(point, line) <= Math.max(LINE_HIT_TOLERANCE, line.strokeWidth / 2)
}

/** Inside a labelled line's label box, padding and edges included, even when the line has zero length. */
function lineLabelContains(line: LineShape, point: Point, measurer: TextMeasurer): boolean {
  return line.label !== undefined && inBox(layoutLineLabel(line.label, line, measurer).box, point)
}

function boxContains(shape: BoxShape, point: Point): boolean {
  const { x, y, width, height } = shape
  if (width <= 0 || height <= 0) return false
  switch (shape.type) {
    case 'rectangle':
      return inBox(shape, point)
    case 'ellipse': {
      const rx = width / 2
      const ry = height / 2
      const dx = (point.x - (x + rx)) / rx
      const dy = (point.y - (y + ry)) / ry
      return dx * dx + dy * dy <= 1
    }
  }
}

/** Inside `box`, edges inclusive. */
function inBox({ x, y, width, height }: Box, { x: px, y: py }: Point): boolean {
  return x <= px && px <= x + width && y <= py && py <= y + height
}

function clamp01(value: number): number {
  return Math.min(Math.max(value, 0), 1)
}
