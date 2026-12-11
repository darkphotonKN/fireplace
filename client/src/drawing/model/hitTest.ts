import { isZeroLength } from './bounds'
import { trimmedPiece } from './bind'
import { distanceToCurve, distanceToPiece } from './curve'
import type { Box, Point } from './geometry'
import { layoutLineLabel } from './label'
import { distanceToStroke } from './pen'
import type { BoxShape, Drawing, LineShape, Shape, TextShape } from './shape'
import type { TextMeasurer } from './text'

/** How near the stroke, in screen px, a press must be to hit a line. A tunable. */
export const LINE_HIT_TOLERANCE = 6

/**
 * The id of the topmost shape `point` hits, or null.
 * Topmost = latest in the list, across all types. A box shape is hit inside, edges inclusive,
 * no tolerance, and never when zero-width or zero-height. A line is hit near its stroke, within
 * LINE_HIT_TOLERANCE screen px at `zoom` (FS-KP5R3 R85) or half its stroke width, whichever is
 * more, and, given the `measurer` its Label is laid out with, anywhere in its label box. A line with
 * a bound end is measured to its painted piece (R174), so a press inside the box hits the box. A Pen
 * stroke is hit within half its stroke width plus LINE_HIT_TOLERANCE screen px of the polyline
 * through its points, a dot of its point (R191).
 */
export function hitTest(shapes: Drawing, point: Point, measurer?: TextMeasurer, zoom = 1): string | null {
  for (let i = shapes.length - 1; i >= 0; i--) {
    if (contains(shapes[i], point, measurer, zoom, shapes)) return shapes[i].id
  }
  return null
}

function contains(shape: Shape, point: Point, measurer: TextMeasurer | undefined, zoom: number, shapes: Drawing): boolean {
  switch (shape.type) {
    case 'line':
      return lineContains(shape, point, zoom, shapes) || (measurer !== undefined && lineLabelContains(shape, point, measurer))
    case 'text':
      return textContains(shape, point)
    case 'pen':
      return distanceToStroke(point, shape.points) <= shape.strokeWidth / 2 + LINE_HIT_TOLERANCE / zoom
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
 * Near the curve (the segment while straight), or near its painted piece when a bound end trims it,
 * boundary inclusive, never the arrowheads. Only a zero-length line is degenerate; a horizontal or
 * vertical one is hit normally.
 */
function lineContains(line: LineShape, point: Point, zoom: number, shapes: Drawing): boolean {
  if (isZeroLength(line)) return false
  const piece = trimmedPiece(line, shapes)
  const distance = piece ? distanceToPiece(point, piece) : distanceToCurve(point, line)
  return distance <= Math.max(LINE_HIT_TOLERANCE / zoom, line.strokeWidth / 2)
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
