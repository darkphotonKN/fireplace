import { describe, expect, it } from 'vitest'
import {
  ARROWHEAD_HALF_ANGLE,
  ARROWHEAD_LENGTH,
  arrowheadLength,
  arrowheadPoints,
  chevronArms,
  CHEVRON_SHARE,
  curveShaft,
  headLook,
  NOTCH_SHARE,
  notchPoint,
  sketchArms,
  lineArrowheads,
  lineShaft,
  pieceArrowheads,
  pieceShaft,
} from './arrowhead'
import { curvePiece, distanceToCurve, distanceToPiece } from './curve'
import type { Point } from './geometry'

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const angle = (from: Point, to: Point) => Math.atan2(to.y - from.y, to.x - from.x)
/** The smallest absolute angle between two directions, in radians. */
const between = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))

describe('arrowhead tunables', () => {
  it('should name the length floor, the per-width factor and the half-angle', () => {
    expect(ARROWHEAD_LENGTH).toEqual({ min: 10, perStrokeWidth: 4 })
    expect(ARROWHEAD_HALF_ANGLE).toBeCloseTo(Math.PI / 6)
  })

  it.each([
    { strokeWidth: 1, length: 10 },
    { strokeWidth: 2, length: 10 },
    { strokeWidth: 2.5, length: 10 },
    { strokeWidth: 4, length: 16 },
    { strokeWidth: 10, length: 40 },
  ])('should be $length long at stroke width $strokeWidth', ({ strokeWidth, length }) => {
    expect(arrowheadLength(strokeWidth)).toBe(length)
  })
})

describe('arrowheadPoints', () => {
  it('should put a rightward width-2 head tip at the endpoint and its base points 10px back at ±30°', () => {
    const [tip, left, right] = arrowheadPoints({ x: 100, y: 50 }, { x: 0, y: 50 }, 2)!
    const back = 10 * Math.cos(Math.PI / 6)
    const side = 10 * Math.sin(Math.PI / 6)

    expect(tip).toEqual({ x: 100, y: 50 })
    expect(left.x).toBeCloseTo(100 - back)
    expect(right.x).toBeCloseTo(100 - back)
    expect([left.y, right.y].sort((a, b) => a - b)).toEqual([
      expect.closeTo(50 - side),
      expect.closeTo(50 + side),
    ])
  })

  it.each([
    { name: 'rightward', tip: { x: 100, y: 0 }, from: { x: 0, y: 0 }, strokeWidth: 2 },
    { name: 'leftward', tip: { x: 0, y: 0 }, from: { x: 100, y: 0 }, strokeWidth: 1 },
    { name: 'downward', tip: { x: 5, y: 80 }, from: { x: 5, y: 10 }, strokeWidth: 4 },
    { name: 'upward', tip: { x: 5, y: 10 }, from: { x: 5, y: 80 }, strokeWidth: 4 },
    { name: 'diagonal up-left', tip: { x: 10, y: 10 }, from: { x: 70, y: 90 }, strokeWidth: 3 },
    { name: 'shorter than the head', tip: { x: 3, y: 4 }, from: { x: 0, y: 0 }, strokeWidth: 2 },
  ])('should point $name away from the other endpoint at full size', ({ tip, from, strokeWidth }) => {
    const length = arrowheadLength(strokeWidth)
    const backward = angle(tip, from)
    const [t, a, b] = arrowheadPoints(tip, from, strokeWidth)!

    expect(t).toEqual(tip)
    for (const base of [a, b]) {
      expect(dist(t, base)).toBeCloseTo(length)
      expect(between(angle(t, base), backward)).toBeCloseTo(ARROWHEAD_HALF_ANGLE)
    }
    // One base point on each side of the shaft.
    expect(between(angle(t, a), angle(t, b))).toBeCloseTo(2 * ARROWHEAD_HALF_ANGLE)
  })

  it('should give no head for a zero-length line', () => {
    expect(arrowheadPoints({ x: 5, y: 5 }, { x: 5, y: 5 }, 2)).toBeNull()
  })
})

describe('lineShaft', () => {
  const base = 10 * Math.cos(Math.PI / 6)
  const line = (startArrow: boolean, endArrow: boolean, x2 = 100) => ({
    x1: 0, y1: 0, x2, y2: 0, startArrow, endArrow, strokeWidth: 2,
  })

  it('should be the whole line when neither end has a head', () => {
    expect(lineShaft(line(false, false))).toEqual({ x1: 0, y1: 0, x2: 100, y2: 0 })
  })

  it('should stop at the base of an end head', () => {
    const shaft = lineShaft(line(false, true))!
    expect(shaft).toMatchObject({ x1: 0, y1: 0, y2: 0 })
    expect(shaft.x2).toBeCloseTo(100 - base)
  })

  it('should stop at the base of a start head', () => {
    const shaft = lineShaft(line(true, false))!
    expect(shaft.x1).toBeCloseTo(base)
    expect(shaft.x2).toBe(100)
  })

  it('should stop at both bases on a diagonal line with two heads', () => {
    const shaft = lineShaft({ x1: 0, y1: 0, x2: 60, y2: 80, startArrow: true, endArrow: true, strokeWidth: 4 })!
    const back = 16 * Math.cos(Math.PI / 6)
    expect(shaft.x1).toBeCloseTo(0.6 * back)
    expect(shaft.y1).toBeCloseTo(0.8 * back)
    expect(shaft.x2).toBeCloseTo(60 - 0.6 * back)
    expect(shaft.y2).toBeCloseTo(80 - 0.8 * back)
  })

  it('should have no shaft when the line is no longer than its heads take up', () => {
    expect(lineShaft(line(false, true, 8))).toBeNull()
    expect(lineShaft(line(true, true, 15))).toBeNull()
  })

  it('should have no shaft for a zero-length line', () => {
    expect(lineShaft(line(true, true, 0))).toBeNull()
    expect(lineShaft(line(false, false, 0))).toBeNull()
  })
})

describe('lineArrowheads', () => {
  // Horizontal, bent 20 down: the control point is (50, 40).
  const bent = { x1: 0, y1: 0, x2: 100, y2: 0, bend: 20, strokeWidth: 2 }

  it('should point a bent line’s end head along the tangent there, from the control point to the end', () => {
    const [[tip, left, right]] = lineArrowheads({ ...bent, startArrow: false, endArrow: true })
    expect(tip).toEqual({ x: 100, y: 0 })
    // The head's axis, from its base's middle to its tip, runs from (50, 40) toward (100, 0).
    const baseMiddle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
    expect(between(angle(baseMiddle, tip), angle({ x: 50, y: 40 }, { x: 100, y: 0 }))).toBeCloseTo(0)
  })

  it('should point a start-only bent line’s head along its own tangent, from the control point to the start', () => {
    const heads = lineArrowheads({ ...bent, startArrow: true, endArrow: false })
    expect(heads).toHaveLength(1)
    const [tip, left, right] = heads[0]
    expect(tip).toEqual({ x: 0, y: 0 })
    const baseMiddle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
    expect(between(angle(baseMiddle, tip), angle({ x: 50, y: 40 }, { x: 0, y: 0 }))).toBeCloseTo(0)
  })

  it('should give a straight line the heads along it, exactly as before', () => {
    const straight = { x1: 0, y1: 0, x2: 60, y2: 80, strokeWidth: 4, startArrow: true, endArrow: true }
    expect(lineArrowheads(straight)).toEqual([
      arrowheadPoints({ x: 0, y: 0 }, { x: 60, y: 80 }, 4),
      arrowheadPoints({ x: 60, y: 80 }, { x: 0, y: 0 }, 4),
    ])
    expect(lineArrowheads({ ...straight, startArrow: false, endArrow: false })).toEqual([])
    expect(lineArrowheads({ ...straight, x2: 0, y2: 0 })).toEqual([])
  })
})

describe('curveShaft', () => {
  const bent = { x1: 0, y1: 0, x2: 100, y2: 0, bend: 20, strokeWidth: 4, startArrow: false, endArrow: false }

  /** How far `point` lies behind `head`'s tip along its axis, and how far off the axis. */
  const placeIn = ([tip, left, right]: readonly [Point, Point, Point], point: Point) => {
    const baseMiddle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
    const length = dist(baseMiddle, tip)
    const axis = { x: (tip.x - baseMiddle.x) / length, y: (tip.y - baseMiddle.y) / length }
    const dx = tip.x - point.x
    const dy = tip.y - point.y
    return { depth: dx * axis.x + dy * axis.y, offAxis: Math.abs(dx * axis.y - dy * axis.x), baseDepth: length }
  }

  it('should be the whole curve, exactly, when neither end has a head', () => {
    expect(curveShaft(bent)).toEqual(curvePiece(bent, 0, 1))
  })

  it('should stop on the curve at the end head’s base, from the start', () => {
    const line = { ...bent, endArrow: true }
    const shaft = curveShaft(line)!
    const [head] = lineArrowheads(line)
    expect(shaft.start).toEqual({ x: 0, y: 0 })
    expect(distanceToCurve(shaft.end, line)).toBeLessThan(0.05)
    const { depth, offAxis, baseDepth } = placeIn(head, shaft.end)
    expect(depth).toBeCloseTo(baseDepth)
    expect(offAxis).toBeLessThan(dist(head[1], head[2]) / 2)
  })

  it.each([
    { name: 'gentle', bend: 20, strokeWidth: 4 },
    { name: 'deep and thick', bend: -90, strokeWidth: 10 },
  ])('should stop at both heads’ bases on a $name bent line with two heads, never past a tip', ({ bend, strokeWidth }) => {
    const line = { ...bent, bend, strokeWidth, startArrow: true, endArrow: true }
    const shaft = curveShaft(line)!
    const [startHead, endHead] = lineArrowheads(line)
    for (const [head, point] of [[startHead, shaft.start], [endHead, shaft.end]] as const) {
      expect(distanceToCurve(point, line)).toBeLessThan(0.05)
      const { depth, offAxis, baseDepth } = placeIn(head, point)
      expect(depth).toBeCloseTo(baseDepth)
      expect(offAxis).toBeLessThan(dist(head[1], head[2]) / 2)
    }
  })

  it('should have no shaft when the heads take up the whole curve', () => {
    expect(curveShaft({ ...bent, x2: 12, bend: 3, strokeWidth: 2, startArrow: true, endArrow: true })).toBeNull()
  })
})

describe('pieceArrowheads and pieceShaft', () => {
  // A piece cut from a bent line, as a bound end trims it (R173): its own tangents are not the line's.
  const line = { x1: 0, y1: 0, x2: 200, y2: 0, bend: 40 }
  const piece = curvePiece(line, 0.2, 0.9)
  const arrows = { startArrow: true, endArrow: true }

  it('should put each head’s tip on the piece’s end, along the piece’s tangent there', () => {
    const [startHead, endHead] = pieceArrowheads(piece, arrows, 2)
    expect(startHead[0]).toEqual(piece.start)
    expect(endHead[0]).toEqual(piece.end)
    for (const [[tip, left, right], from] of [[startHead, piece.control], [endHead, piece.control]] as const) {
      const baseMiddle = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }
      expect(between(angle(baseMiddle, tip), angle(from, tip))).toBeCloseTo(0)
    }
  })

  it('should stop the shaft at each head’s base, on the piece', () => {
    const shaft = pieceShaft(piece, arrows, 2)!
    const depth = 10 * Math.cos(Math.PI / 6)
    expect(distanceToPiece(shaft.start, piece)).toBeLessThan(0.05)
    expect(distanceToPiece(shaft.end, piece)).toBeLessThan(0.05)
    expect(dist(shaft.start, piece.start)).toBeGreaterThan(depth - 0.5)
    expect(dist(shaft.end, piece.end)).toBeGreaterThan(depth - 0.5)
  })

  it('should be the whole piece with no heads, and give none', () => {
    expect(pieceShaft(piece, { startArrow: false, endArrow: false }, 2)).toEqual(piece)
    expect(pieceArrowheads(piece, { startArrow: false, endArrow: false }, 2)).toEqual([])
  })
})

describe('head looks by font (FS-KP5R3 §Change: Arrowheads by font)', () => {
  // A head with its tip at (100, 0), pointing along +x, at stroke width 2 (length 10).
  const head = arrowheadPoints({ x: 100, y: 0 }, { x: 0, y: 0 }, 2)!
  const baseX = 100 - 10 * Math.cos(ARROWHEAD_HALF_ANGLE)

  it('should give each font its look, no font being Plain\'s solid triangle', () => {
    expect(['plain', 'fireplace', 'hand', 'code'].map((font) => headLook({ font: font as never }))).toEqual(['solid', 'notched', 'sketch', 'chevron'])
    expect(headLook({})).toBe('solid')
  })

  it('should notch on the axis, NOTCH_SHARE of the way from the tip to the base', () => {
    const notch = notchPoint(head)

    expect(notch.x).toBeCloseTo(100 - NOTCH_SHARE * (100 - baseX))
    expect(notch.y).toBeCloseTo(0)
  })

  it('should end the chevron\'s arms CHEVRON_SHARE of the way to each corner', () => {
    const [a, b] = chevronArms(head)

    expect(dist(head[0], a)).toBeCloseTo(CHEVRON_SHARE * 10)
    expect(dist(head[0], b)).toBeCloseTo(CHEVRON_SHARE * 10)
    expect(a.y * b.y).toBeLessThan(0)
  })

  it('should draw the V with a full left arm and a shorter right one, each bowed away from the other', () => {
    const [left, right] = sketchArms(head)

    expect(left.end).toEqual(head[1])
    expect(dist(head[0], right.end)).toBeCloseTo(0.82 * 10)
    // Each control point sits further from the axis than its arm's midpoint.
    expect(Math.abs(left.control.y)).toBeGreaterThan(Math.abs(left.end.y) / 2)
    expect(Math.abs(right.control.y)).toBeGreaterThan(Math.abs(right.end.y) / 2)
    expect(Math.sign(left.control.y)).toBe(Math.sign(left.end.y))
  })

  it('should stop the shaft at each look\'s own depth: the base, inside the notch, or the tip', () => {
    const line = { x1: 0, y1: 0, x2: 100, y2: 0, startArrow: false, endArrow: true, strokeWidth: 2 }

    expect(lineShaft(line)?.x2).toBeCloseTo(baseX)
    expect(lineShaft(line, 'notched')?.x2).toBeCloseTo(95.5)
    expect(lineShaft(line, 'sketch')?.x2).toBe(100)
    expect(lineShaft(line, 'chevron')?.x2).toBe(100)
  })
})
