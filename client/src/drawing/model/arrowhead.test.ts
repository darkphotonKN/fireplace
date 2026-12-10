import { describe, expect, it } from 'vitest'
import {
  ARROWHEAD_HALF_ANGLE,
  ARROWHEAD_LENGTH,
  arrowheadLength,
  arrowheadPoints,
  lineShaft,
} from './arrowhead'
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
