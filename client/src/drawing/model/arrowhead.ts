import { isZeroLength, type Segment } from './bounds'
import type { Point } from './geometry'
import type { LineShape } from './shape'

/**
 * Arrowhead size: each side is `max(min, perStrokeWidth × strokeWidth)` px,
 * so the head stays visible on thick lines.
 */
export const ARROWHEAD_LENGTH = { min: 10, perStrokeWidth: 4 } as const

/** The angle between each side of the head and the shaft: 30°. */
export const ARROWHEAD_HALF_ANGLE = Math.PI / 6

/** The arrowhead triangle: its tip, then the two base corners. */
export type Arrowhead = readonly [tip: Point, left: Point, right: Point]

export function arrowheadLength(strokeWidth: number): number {
  return Math.max(ARROWHEAD_LENGTH.min, ARROWHEAD_LENGTH.perStrokeWidth * strokeWidth)
}

/**
 * The head at `tip`, pointing away from `from` (the line's other endpoint), full size even when the
 * line is shorter than it. A zero-length line has no direction, so no head.
 */
export function arrowheadPoints(tip: Point, from: Point, strokeWidth: number): Arrowhead | null {
  if (isZeroLength({ x1: tip.x, y1: tip.y, x2: from.x, y2: from.y })) return null
  const direction = Math.atan2(from.y - tip.y, from.x - tip.x)
  const length = arrowheadLength(strokeWidth)
  const corner = (angle: number): Point => ({ x: tip.x + length * Math.cos(angle), y: tip.y + length * Math.sin(angle) })
  return [tip, corner(direction + ARROWHEAD_HALF_ANGLE), corner(direction - ARROWHEAD_HALF_ANGLE)]
}

/**
 * The part of the line painted as a stroke: each end with a head is pulled back to the head's
 * base, so a thick stroke never pokes past the tip. Null when the heads take up the whole line, or
 * the line has zero length.
 */
export function lineShaft(
  line: Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'startArrow' | 'endArrow' | 'strokeWidth'>,
): Segment | null {
  const { x1, y1, x2, y2 } = line
  const length = Math.hypot(x2 - x1, y2 - y1)
  const base = arrowheadLength(line.strokeWidth) * Math.cos(ARROWHEAD_HALF_ANGLE)
  const startCut = line.startArrow ? base : 0
  const endCut = line.endArrow ? base : 0
  if (length === 0 || startCut + endCut >= length) return null
  const ux = (x2 - x1) / length
  const uy = (y2 - y1) / length
  return { x1: x1 + ux * startCut, y1: y1 + uy * startCut, x2: x2 - ux * endCut, y2: y2 - uy * endCut }
}
