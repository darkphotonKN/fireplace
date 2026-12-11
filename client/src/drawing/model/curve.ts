import type { Box, Point } from './geometry'
import type { LineShape } from './shape'

/**
 * A line as a curve (FS-KP5R3 R96): the quadratic Bézier from its start to its end whose point at
 * t = ½ is `midpoint + bend × n`, with n = (−(y2 − y1), x2 − x1) / length the line's unit normal,
 * so its control point is `midpoint + 2 × bend × n`. An absent or 0 bend is the straight line, and
 * so is a zero-length line, which has no normal, and so is a bend so large its control point
 * overflows to Infinity (a stored document may hold any finite bend). Pure: everything that follows the curve (stroke,
 * hit test, bounds, heads and Labels) reads it from here.
 */
export type Curve = Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2' | 'bend'>

/** The line's unit normal, or null for a zero-length line. */
export function lineNormal({ x1, y1, x2, y2 }: Curve): Point | null {
  const length = Math.hypot(x2 - x1, y2 - y1)
  if (length === 0) return null
  return { x: (y1 - y2) / length, y: (x2 - x1) / length }
}

/** Whether the line is a curve: a non-zero bend on a line with length, with a finite control point. */
export function isBent(curve: Curve): boolean {
  return bentControl(curve) !== null
}

/** The control point: the straight midpoint, pushed twice the bend out along the normal. */
export function curveControl(curve: Curve): Point {
  return bentControl(curve) ?? midpoint(curve)
}

/** The straight midpoint, `(start + end) / 2`. */
function midpoint({ x1, y1, x2, y2 }: Curve): Point {
  return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
}

/** The control point of a bent line, or null for one that reads as straight. */
function bentControl(curve: Curve): Point | null {
  const n = lineNormal(curve)
  if (!n || !curve.bend) return null
  const control = {
    x: (curve.x1 + curve.x2) / 2 + 2 * curve.bend * n.x,
    y: (curve.y1 + curve.y2) / 2 + 2 * curve.bend * n.y,
  }
  return Number.isFinite(control.x) && Number.isFinite(control.y) ? control : null
}

/** The point at `t` (0 = start, 1 = end). */
export function curvePoint(curve: Curve, t: number): Point {
  return pointAt(curve, curveControl(curve), t)
}

/** The point at `t` given the curve's control point `c`, so a walk along it finds `c` once. */
function pointAt(curve: Curve, c: Point, t: number): Point {
  const a = (1 - t) * (1 - t)
  const b = 2 * t * (1 - t)
  const d = t * t
  return { x: a * curve.x1 + b * c.x + d * curve.x2, y: a * curve.y1 + b * c.y + d * curve.y2 }
}

/**
 * The curve's middle, t = ½: where the bend handle and a Label sit; while straight, the midpoint
 * exactly as `(start + end) / 2`, so a straight line's Label lands where it always has.
 */
export function curveMiddle(curve: Curve): Point {
  const c = bentControl(curve)
  return c ? pointAt(curve, c, 0.5) : midpoint(curve)
}

/**
 * The derivative at `t`, not normalized: its direction is the curve's tangent there, from the
 * start toward the control point at t = 0 and from the control point toward the end at t = 1.
 */
export function curveTangent(curve: Curve, t: number): Point {
  const c = curveControl(curve)
  return {
    x: 2 * (1 - t) * (c.x - curve.x1) + 2 * t * (curve.x2 - c.x),
    y: 2 * (1 - t) * (c.y - curve.y1) + 2 * t * (curve.y2 - c.y),
  }
}

/** A quadratic Bézier: the shape of a piece of a curve. */
export interface CurvePiece {
  start: Point
  control: Point
  end: Point
}

/** The whole curve as a piece: its endpoints and its control point, exactly. */
export function curveAsPiece(curve: Curve): CurvePiece {
  return { start: { x: curve.x1, y: curve.y1 }, control: curveControl(curve), end: { x: curve.x2, y: curve.y2 } }
}

/**
 * The curve between `from` and `to` (0 ≤ from < to ≤ 1), as a quadratic of its own. Its points are
 * the curve's blossom at (from, from), (from, to) and (to, to), so 0 and 1 give the curve's own
 * endpoints and control point exactly.
 */
export function curvePiece(curve: Curve, from: number, to: number): CurvePiece {
  return subPiece(curveAsPiece(curve), from, to)
}

/** The piece of `piece` between `from` and `to` (0 ≤ from < to ≤ 1), as `curvePiece` cuts a curve. */
export function subPiece({ start: p0, control: c, end: p2 }: CurvePiece, from: number, to: number): CurvePiece {
  const blossom = (u: number, v: number): Point => {
    const a = (1 - u) * (1 - v)
    const b = u * (1 - v) + v * (1 - u)
    const d = u * v
    return { x: a * p0.x + b * c.x + d * p2.x, y: a * p0.y + b * c.y + d * p2.y }
  }
  return { start: blossom(from, from), control: blossom(from, to), end: blossom(to, to) }
}

/** The point at `t` along a piece (0 = its start, 1 = its end). */
export function piecePoint({ start, control, end }: CurvePiece, t: number): Point {
  const a = (1 - t) * (1 - t)
  const b = 2 * t * (1 - t)
  const d = t * t
  return { x: a * start.x + b * control.x + d * end.x, y: a * start.y + b * control.y + d * end.y }
}

/** The curve's tight axis-aligned box: its endpoints and, on each axis, its extreme if it has one. */
export function curveBox(curve: Curve): Box {
  return pieceBox(curveAsPiece(curve))
}

/** A piece's tight axis-aligned box, as `curveBox` boxes a whole curve. */
export function pieceBox(piece: CurvePiece): Box {
  const { start, control: c, end } = piece
  const points = [start, end]
  // Where the derivative on an axis is 0: t = (p0 − c) / (p0 − 2c + p2), when inside the curve.
  for (const t of [extremeAt(start.x, c.x, end.x), extremeAt(start.y, c.y, end.y)]) {
    if (t !== null) points.push(piecePoint(piece, t))
  }
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}

function extremeAt(p0: number, c: number, p2: number): number | null {
  const denominator = p0 - 2 * c + p2
  if (denominator === 0) return null
  const t = (p0 - c) / denominator
  return t > 0 && t < 1 ? t : null
}

/** How far, in drawing px, the polyline `distanceToCurve` measures may stray from the curve. */
const FLATNESS = 0.02

/**
 * The most pieces that polyline has, so a stored absurd bend can't stall a press. FLATNESS holds up
 * to a bend of 0.02 × 1024², about 21,000 px; past that the polyline strays more, only on such bends.
 */
const MAX_PIECES = 1024

/**
 * The shortest distance from `point` to the curve; a straight line is its segment, a zero-length
 * one its point. A bent one is measured to a polyline through it: a chord over 1/k of a quadratic
 * strays at most |bend| / k² from the curve (its second derivative is 8 × bend × n), so k is picked
 * to keep that under FLATNESS, up to MAX_PIECES.
 */
export function distanceToCurve(point: Point, curve: Curve): number {
  const c = bentControl(curve)
  if (!c) return distanceToSegment(point, curve.x1, curve.y1, curve.x2, curve.y2)
  // Even, so the curve's middle is a vertex and measured exactly.
  const pieces = Math.min(2 * Math.ceil(Math.sqrt(Math.abs(curve.bend ?? 0) / FLATNESS) / 2), MAX_PIECES)
  return distanceToPolyline(point, { x: curve.x1, y: curve.y1 }, pieces, (t) => pointAt(curve, c, t))
}

/**
 * The shortest distance from `point` to a piece of a curve, as `distanceToCurve` measures a whole
 * one: a straight piece is its segment; a bent one a polyline whose chords stray at most
 * |start − 2 × control + end| / 4k² from it, k picked to keep that under FLATNESS, up to MAX_PIECES.
 */
export function distanceToPiece(point: Point, piece: CurvePiece): number {
  const { start, control, end } = piece
  const turn = Math.hypot(start.x - 2 * control.x + end.x, start.y - 2 * control.y + end.y)
  if (turn === 0 || !Number.isFinite(turn)) return distanceToSegment(point, start.x, start.y, end.x, end.y)
  const pieces = Math.min(2 * Math.ceil(Math.sqrt(turn / (4 * FLATNESS)) / 2), MAX_PIECES)
  return distanceToPolyline(point, start, pieces, (t) => piecePoint(piece, t))
}

/** The distance from `point` to the polyline from `first` through `at(i / pieces)`, i = 1…pieces. */
function distanceToPolyline(point: Point, first: Point, pieces: number, at: (t: number) => Point): number {
  let nearest = Infinity
  let from = first
  for (let i = 1; i <= pieces; i++) {
    const to = at(i / pieces)
    nearest = Math.min(nearest, distanceToSegment(point, from.x, from.y, to.x, to.y))
    from = to
  }
  return nearest
}

function distanceToSegment({ x: px, y: py }: Point, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1
  const dy = y2 - y1
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.min(Math.max(((px - x1) * dx + (py - y1) * dy) / lengthSquared, 0), 1)
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy))
}
