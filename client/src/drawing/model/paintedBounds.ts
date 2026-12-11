import { lineArrowheads } from './arrowhead'
import { shapeBounds } from './bounds'
import type { Box } from './geometry'
import { layoutLineLabel } from './label'
import type { Drawing, Shape } from './shape'
import type { TextMeasurer } from './text'

/** `box` grown by `by` on every side. */
const grow = ({ x, y, width, height }: Box, by: number): Box => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by })

/** The smallest box around every box in `boxes`, or `null` for none. */
function union(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const box of boxes) {
    left = Math.min(left, box.x)
    top = Math.min(top, box.y)
    right = Math.max(right, box.x + box.width)
    bottom = Math.max(bottom, box.y + box.height)
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * The boxes `shape` paints in, laid out as `paint` lays it out: a box shape's stroke reaches half its
 * width outside the box (its Label is clipped inside), as a Pen stroke's reaches half its width
 * outside its points' box, a dot included (FS-KP5R3 R189); a text fills its measured box; a line paints
 * its stroke (the curve's, when bent), its arrowheads' corners (along the curve at its ends) and its
 * Label, which may run past the line's ends.
 */
function paintedBoxes(shape: Shape, measurer: TextMeasurer): Box[] {
  if (shape.type === 'text') return [shapeBounds(shape)]
  const stroked = grow(shapeBounds(shape), shape.strokeWidth / 2)
  if (shape.type !== 'line') return [stroked]
  const corners = lineArrowheads(shape).flat().map(({ x, y }) => ({ x, y, width: 0, height: 0 }))
  const label = shape.label === undefined ? [] : [layoutLineLabel(shape.label, shape, measurer).box]
  return [stroked, ...corners, ...label]
}

/**
 * The painted extent of `shapes` (FS-KP5R3 R49, R83), their Labels measured by `measurer`: the
 * smallest drawing-space box their ink paints in, strokes, arrowheads and Labels included, or `null`
 * for no shapes. What the thumbnail fits into its frame and the editor fits into its canvas.
 */
export function paintedBounds(shapes: Drawing, measurer: TextMeasurer): Box | null {
  return union(shapes.flatMap((shape) => paintedBoxes(shape, measurer)))
}
