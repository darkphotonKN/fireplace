import { describe, expect, it } from 'vitest'
import { curveBox, curveControl, curveMiddle, curvePiece, curvePoint, curveTangent, distanceToCurve, isBent } from './curve'

// Horizontal, left to right: the normal n = (−(y2 − y1), x2 − x1) / length = (0, 1), down the canvas.
const across = { x1: 0, y1: 0, x2: 100, y2: 0 }

describe('curvePoint', () => {
  it('should put the middle `bend` px from the straight midpoint along the normal, either sign', () => {
    expect(curvePoint({ ...across, bend: 20 }, 0.5)).toEqual({ x: 50, y: 20 })
    expect(curveMiddle({ ...across, bend: -20 })).toEqual({ x: 50, y: -20 })
  })

  it('should take the normal from the line’s direction: a vertical line downward bends left', () => {
    // n = (−(100 − 0), 0) / 100 = (−1, 0)
    expect(curveMiddle({ x1: 0, y1: 0, x2: 0, y2: 100, bend: 10 })).toEqual({ x: -10, y: 50 })
  })

  it('should start and end on the line’s endpoints', () => {
    const bent = { x1: 10, y1: 20, x2: 70, y2: -40, bend: 33 }
    expect(curvePoint(bent, 0)).toEqual({ x: 10, y: 20 })
    expect(curvePoint(bent, 1)).toEqual({ x: 70, y: -40 })
  })

  it('should be the straight line when the bend is absent or 0, or the line has zero length', () => {
    expect(curveMiddle(across)).toEqual({ x: 50, y: 0 })
    expect(curvePoint({ ...across, bend: 0 }, 0.25)).toEqual({ x: 25, y: 0 })
    expect(curveMiddle({ x1: 5, y1: 5, x2: 5, y2: 5, bend: 30 })).toEqual({ x: 5, y: 5 })
  })
})

describe('curveControl', () => {
  it('should sit twice the bend out, so the curve passes through its middle', () => {
    expect(curveControl({ ...across, bend: 20 })).toEqual({ x: 50, y: 40 })
    expect(curveControl(across)).toEqual({ x: 50, y: 0 })
  })
})

describe('curveTangent', () => {
  it('should point from the control point toward the end at t = 1, and from the start toward it at t = 0', () => {
    const bent = { ...across, bend: 20 }
    // Control (50, 40): the derivative at 1 is 2 × (end − control), at 0 is 2 × (control − start).
    expect(curveTangent(bent, 1)).toEqual({ x: 100, y: -80 })
    expect(curveTangent(bent, 0)).toEqual({ x: 100, y: 80 })
  })
})

describe('curvePiece', () => {
  const bent = { x1: 10, y1: 20, x2: 70, y2: -40, bend: 33 }

  it('should be the curve between two places on it, as a quadratic of its own', () => {
    const { start, control, end } = curvePiece(bent, 0.25, 0.75)
    expect(start.x).toBeCloseTo(curvePoint(bent, 0.25).x)
    expect(start.y).toBeCloseTo(curvePoint(bent, 0.25).y)
    expect(end.x).toBeCloseTo(curvePoint(bent, 0.75).x)
    expect(end.y).toBeCloseTo(curvePoint(bent, 0.75).y)
    // The piece's own middle is the curve's middle.
    const middle = { x: (start.x + 2 * control.x + end.x) / 4, y: (start.y + 2 * control.y + end.y) / 4 }
    expect(middle.x).toBeCloseTo(curveMiddle(bent).x)
    expect(middle.y).toBeCloseTo(curveMiddle(bent).y)
  })

  it('should be the whole curve, exactly, from 0 to 1', () => {
    expect(curvePiece(bent, 0, 1)).toEqual({ start: { x: 10, y: 20 }, control: curveControl(bent), end: { x: 70, y: -40 } })
  })
})

describe('curveBox', () => {
  it('should be the curve’s tight box, its extreme included', () => {
    expect(curveBox({ ...across, bend: 20 })).toEqual({ x: 0, y: 0, width: 100, height: 20 })
    expect(curveBox({ ...across, bend: -20 })).toEqual({ x: 0, y: -20, width: 100, height: 20 })
  })

  it('should include an extreme past an end on the other axis', () => {
    // A steep diagonal bent hard: the curve swings past x = 0 to the left.
    const box = curveBox({ x1: 0, y1: 0, x2: 10, y2: 100, bend: 60 })
    expect(box.x).toBeLessThan(0)
    // The leftmost point is on the curve: no sampled point is farther left.
    for (let t = 0; t <= 1; t += 0.01) {
      expect(curvePoint({ x1: 0, y1: 0, x2: 10, y2: 100, bend: 60 }, t).x).toBeGreaterThanOrEqual(box.x - 1e-9)
    }
  })

  it('should be the endpoints’ box when straight', () => {
    expect(curveBox({ x1: 70, y1: 10, x2: 10, y2: 40 })).toEqual({ x: 10, y: 10, width: 60, height: 30 })
  })
})

describe('distanceToCurve', () => {
  it.each([
    { name: 'at the curve’s middle', point: { x: 50, y: 20 }, want: 0 },
    { name: 'beside the middle, off the bulge', point: { x: 50, y: 26 }, want: 6 },
    { name: 'on the chord under the bulge', point: { x: 50, y: 0 }, want: 20 },
    { name: 'past an end', point: { x: -3, y: -4 }, want: 5 },
  ])('should measure $name', ({ point, want }) => {
    expect(distanceToCurve(point, { ...across, bend: 20 })).toBeCloseTo(want, 1)
  })

  // Straight: the distance to the segment; zero-length, to its point, whatever its bend.
  it.each([
    { name: 'beside the middle', seg: across, point: { x: 50, y: 6 }, want: 6 },
    { name: 'below the middle', seg: across, point: { x: 50, y: -3 }, want: 3 },
    { name: 'beyond the end', seg: across, point: { x: 103, y: 4 }, want: 5 },
    { name: 'beyond the start', seg: across, point: { x: -6, y: -8 }, want: 10 },
    { name: 'on the segment', seg: across, point: { x: 30, y: 0 }, want: 0 },
    { name: 'on an endpoint', seg: across, point: { x: 100, y: 0 }, want: 0 },
    { name: 'beside a diagonal', seg: { x1: 0, y1: 0, x2: 10, y2: 10 }, point: { x: 0, y: 10 }, want: Math.SQRT2 * 5 },
    { name: 'from a zero-length line', seg: { x1: 5, y1: 5, x2: 5, y2: 5, bend: 40 }, point: { x: 8, y: 9 }, want: 5 },
  ])('should measure a straight line’s distance $name', ({ seg, point, want }) => {
    expect(distanceToCurve(point, seg)).toBeCloseTo(want, 10)
  })

  it('should measure a stored absurd bend in bounded time, the chord still far from it', () => {
    // The document accepts any finite bend; a press over this line must not freeze the tab.
    expect(distanceToCurve({ x: 50, y: 0 }, { ...across, bend: 1e150 })).toBeCloseTo(50, 0)
  })
})

describe('a bend too large for its control point', () => {
  // 2 × bend overflows to Infinity: the line reads as straight rather than as a curve through infinity.
  const diagonal = { x1: 0, y1: 0, x2: 100, y2: 100, bend: Number.MAX_VALUE }

  it('should read as the straight line: unbent, its middle the midpoint, its box the endpoints’', () => {
    expect(isBent(diagonal)).toBe(false)
    expect(curveMiddle(diagonal)).toEqual({ x: 50, y: 50 })
    expect(curveBox(diagonal)).toEqual({ x: 0, y: 0, width: 100, height: 100 })
    expect(distanceToCurve({ x: 50, y: 50 }, diagonal)).toBe(0)
  })
})
