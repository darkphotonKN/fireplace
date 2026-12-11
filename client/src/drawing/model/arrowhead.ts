import { isZeroLength, type Segment } from './bounds'
import { curveAsPiece, curveControl, isBent, subPiece, type CurvePiece } from './curve'
import type { Point } from './geometry'
import type { ArrowFlags, LineShape } from './shape'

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
 * The head at `tip`, pointing away from `from` (the line's other endpoint, or a bent line's control
 * point), full size even when the line is shorter than it. A zero-length line has no direction, so no head.
 */
export function arrowheadPoints(tip: Point, from: Point, strokeWidth: number): Arrowhead | null {
  if (isZeroLength({ x1: tip.x, y1: tip.y, x2: from.x, y2: from.y })) return null
  const direction = Math.atan2(from.y - tip.y, from.x - tip.x)
  const length = arrowheadLength(strokeWidth)
  const corner = (angle: number): Point => ({ x: tip.x + length * Math.cos(angle), y: tip.y + length * Math.sin(angle) })
  return [tip, corner(direction + ARROWHEAD_HALF_ANGLE), corner(direction - ARROWHEAD_HALF_ANGLE)]
}

/** What a line needs to place its heads: its ends, its bend, which ends have heads, and its width. */
export type HeadedLine = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'bend' | 'startArrow' | 'endArrow' | 'strokeWidth'>

/**
 * The heads `line` paints, start first, one at each flagged end (FS-KP5R3 R102). On a bent line each
 * points along the curve's tangent at its end, away from the control point; on a straight one along
 * the line, away from the other end. A zero-length line has none.
 */
export function lineArrowheads(line: HeadedLine): Arrowhead[] {
  const start = { x: line.x1, y: line.y1 }
  const end = { x: line.x2, y: line.y2 }
  const control = isBent(line) ? curveControl(line) : null
  return [
    line.startArrow ? arrowheadPoints(start, control ?? end, line.strokeWidth) : null,
    line.endArrow ? arrowheadPoints(end, control ?? start, line.strokeWidth) : null,
  ].filter((head): head is Arrowhead => head !== null)
}

/** How far a head's base sits behind its tip, along its axis: where the shaft stops. */
function headDepth(strokeWidth: number): number {
  return arrowheadLength(strokeWidth) * Math.cos(ARROWHEAD_HALF_ANGLE)
}

/**
 * The part of a straight line painted as a stroke: each end with a head is pulled back to the head's
 * base, so a thick stroke never pokes past the tip. Null when the heads take up the whole line, or
 * the line has zero length.
 */
export function lineShaft(
  line: Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'startArrow' | 'endArrow' | 'strokeWidth'>,
): Segment | null {
  const { x1, y1, x2, y2 } = line
  const length = Math.hypot(x2 - x1, y2 - y1)
  const base = headDepth(line.strokeWidth)
  const startCut = line.startArrow ? base : 0
  const endCut = line.endArrow ? base : 0
  if (length === 0 || startCut + endCut >= length) return null
  const ux = (x2 - x1) / length
  const uy = (y2 - y1) / length
  return { x1: x1 + ux * startCut, y1: y1 + uy * startCut, x2: x2 - ux * endCut, y2: y2 - uy * endCut }
}

/**
 * The part of a bent line painted as a stroke (FS-KP5R3 R102): the piece of its curve from the start,
 * or the start head's base, to the end, or the end head's base. A head's base is the line across its
 * axis where its corners sit, so the stroke ends inside the head and never pokes past the tip. Null
 * when the heads take up the whole curve.
 */
export function curveShaft(line: HeadedLine): CurvePiece | null {
  return pieceShaft(curveAsPiece(line), line, line.strokeWidth)
}

/**
 * The part of a piece of a curve painted as a stroke, as `curveShaft` paints a whole one: from its
 * start, or the start head's base, to its end, or the end head's base (R173: a bound line's painted
 * piece). Null when the heads take up the whole piece.
 */
export function pieceShaft(piece: CurvePiece, arrows: Readonly<ArrowFlags>, strokeWidth: number): CurvePiece | null {
  const depth = headDepth(strokeWidth)
  const { start, control, end } = piece
  // The derivative at each end, turned to point into the piece: 2 × (control − start), 2 × (control − end).
  const intoStart = { x: 2 * (control.x - start.x), y: 2 * (control.y - start.y) }
  const intoEnd = { x: -(2 * (end.x - control.x)), y: -(2 * (end.y - control.y)) }
  // 2c − p0 − p2, the same seen from either end: how the curve turns away from its end tangent.
  const turn = { x: (intoStart.x + intoEnd.x) / 2, y: (intoStart.y + intoEnd.y) / 2 }
  const from = arrows.startArrow ? baseCrossing(intoStart, turn, depth) : 0
  const back = arrows.endArrow ? baseCrossing(intoEnd, turn, depth) : 0
  if (from === null || back === null || from >= 1 - back) return null
  return subPiece(piece, from, 1 - back)
}

/**
 * The heads a piece of a curve paints (R173), start first, one at each flagged end: the tip on the
 * piece's end, pointing along its tangent there, away from its control point (from its other end,
 * where the control point sits on the tip). A zero-length piece has none.
 */
export function pieceArrowheads({ start, control, end }: CurvePiece, arrows: Readonly<ArrowFlags>, strokeWidth: number): Arrowhead[] {
  const away = (tip: Point, other: Point) => (control.x === tip.x && control.y === tip.y ? other : control)
  return [
    arrows.startArrow ? arrowheadPoints(start, away(start, end), strokeWidth) : null,
    arrows.endArrow ? arrowheadPoints(end, away(end, start), strokeWidth) : null,
  ].filter((head): head is Arrowhead => head !== null)
}

/**
 * How far along the curve from one end (0 there, 1 at the other) it first reaches `depth` px in
 * along that end's tangent, or null if it never does. `inward` is the derivative at the end, turned
 * to point into the curve. At r along, the curve is r × (inward − r × turn) from its end, so its depth
 * is r × (|inward| − r × k), k being `turn` along the tangent: the smaller root of a quadratic.
 */
function baseCrossing(inward: Point, turn: Point, depth: number): number | null {
  const speed = Math.hypot(inward.x, inward.y)
  if (speed === 0) return null
  const k = (turn.x * inward.x + turn.y * inward.y) / speed
  const discriminant = speed * speed - 4 * k * depth
  if (discriminant < 0) return null
  // The smaller root, written so it stays exact as k goes to 0 (a straight line: depth / length).
  const r = (2 * depth) / (speed + Math.sqrt(discriminant))
  return r <= 1 ? r : null
}
