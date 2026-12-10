import { describe, expect, it } from 'vitest'
import {
  MIN_SHAPE_SIZE,
  constrainedBox,
  meetsMinimum,
  meetsMinimumLength,
  normalizeBox,
  snapLineEnd,
  type Box,
  type Point,
} from './geometry'

describe('normalizeBox', () => {
  const cases: { name: string; start: Point; current: Point; want: Box }[] = [
    { name: 'down-right', start: { x: 10, y: 20 }, current: { x: 40, y: 60 }, want: { x: 10, y: 20, width: 30, height: 40 } },
    { name: 'down-left', start: { x: 40, y: 20 }, current: { x: 10, y: 60 }, want: { x: 10, y: 20, width: 30, height: 40 } },
    { name: 'up-right', start: { x: 10, y: 60 }, current: { x: 40, y: 20 }, want: { x: 10, y: 20, width: 30, height: 40 } },
    { name: 'up-left', start: { x: 40, y: 60 }, current: { x: 10, y: 20 }, want: { x: 10, y: 20, width: 30, height: 40 } },
    { name: 'zero-length', start: { x: 5, y: 5 }, current: { x: 5, y: 5 }, want: { x: 5, y: 5, width: 0, height: 0 } },
  ]

  for (const tc of cases) {
    it(`should give a non-negative box when dragging ${tc.name}`, () => {
      expect(normalizeBox(tc.start, tc.current)).toEqual(tc.want)
    })
  }
})

describe('meetsMinimum', () => {
  it('should define MIN_SHAPE_SIZE as 4', () => {
    expect(MIN_SHAPE_SIZE).toBe(4)
  })

  const cases: { name: string; width: number; height: number; want: boolean }[] = [
    { name: '4x4 (boundary)', width: 4, height: 4, want: true },
    { name: '50x50', width: 50, height: 50, want: true },
    { name: '3x10 (width below)', width: 3, height: 10, want: false },
    { name: '10x3 (height below)', width: 10, height: 3, want: false },
    { name: '50x2 (one axis below)', width: 50, height: 2, want: false },
    { name: '0x0 (click)', width: 0, height: 0, want: false },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want} for ${tc.name}`, () => {
      expect(meetsMinimum({ x: 0, y: 0, width: tc.width, height: tc.height })).toBe(tc.want)
    })
  }
})

describe('constrainedBox', () => {
  // Press at (100, 100); the side is the larger of |dx| and |dy|.
  const start: Point = { x: 100, y: 100 }
  const cases: { name: string; current: Point; want: Box }[] = [
    { name: 'down-right, dx larger', current: { x: 150, y: 120 }, want: { x: 100, y: 100, width: 50, height: 50 } },
    { name: 'down-right, dy larger', current: { x: 120, y: 150 }, want: { x: 100, y: 100, width: 50, height: 50 } },
    { name: 'down-left, dx larger', current: { x: 50, y: 120 }, want: { x: 50, y: 100, width: 50, height: 50 } },
    { name: 'down-left, dy larger', current: { x: 80, y: 150 }, want: { x: 50, y: 100, width: 50, height: 50 } },
    { name: 'up-right, dx larger', current: { x: 150, y: 80 }, want: { x: 100, y: 50, width: 50, height: 50 } },
    { name: 'up-right, dy larger', current: { x: 120, y: 50 }, want: { x: 100, y: 50, width: 50, height: 50 } },
    { name: 'up-left, dx larger', current: { x: 50, y: 80 }, want: { x: 50, y: 50, width: 50, height: 50 } },
    { name: 'up-left, dy larger', current: { x: 80, y: 50 }, want: { x: 50, y: 50, width: 50, height: 50 } },
    { name: 'dx equal to dy', current: { x: 70, y: 130 }, want: { x: 70, y: 100, width: 30, height: 30 } },
    { name: 'left with dy = 0 (y grows down)', current: { x: 60, y: 100 }, want: { x: 60, y: 100, width: 40, height: 40 } },
    { name: 'up with dx = 0 (x grows right)', current: { x: 100, y: 60 }, want: { x: 100, y: 60, width: 40, height: 40 } },
    { name: 'nowhere (a click)', current: { x: 100, y: 100 }, want: { x: 100, y: 100, width: 0, height: 0 } },
  ]

  for (const tc of cases) {
    it(`should make a square from the press point when dragging ${tc.name}`, () => {
      expect(constrainedBox(start, tc.current)).toEqual(tc.want)
    })
  }
})

describe('meetsMinimumLength', () => {
  const start: Point = { x: 10, y: 10 }
  const cases: { name: string; end: Point; want: boolean }[] = [
    { name: 'exactly MIN_SHAPE_SIZE (4) long', end: { x: 14, y: 10 }, want: true },
    { name: '3.9 long', end: { x: 10, y: 13.9 }, want: false },
    { name: 'zero long (a click)', end: { x: 10, y: 10 }, want: false },
    { name: 'a 3x3 diagonal (about 4.24)', end: { x: 7, y: 7 }, want: true },
    { name: 'long, drawn up-left', end: { x: -40, y: -30 }, want: true },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want} for a line ${tc.name}`, () => {
      expect(meetsMinimumLength(start, tc.end)).toBe(tc.want)
    })
  }
})

describe('snapLineEnd', () => {
  // Canvas y grows down, so 90° points down the screen.
  const start: Point = { x: 100, y: 100 }
  const at = (degrees: number, distance: number): Point => ({
    x: start.x + distance * Math.cos((degrees * Math.PI) / 180),
    y: start.y + distance * Math.sin((degrees * Math.PI) / 180),
  })
  const d = 50 * Math.SQRT1_2
  const cases: { name: string; end: Point; want: Point }[] = [
    { name: 'exactly 0° (right)', end: { x: 150, y: 100 }, want: { x: 150, y: 100 } },
    { name: 'exactly 45° (down-right)', end: at(45, 50), want: { x: 100 + d, y: 100 + d } },
    { name: 'exactly 90° (down)', end: { x: 100, y: 150 }, want: { x: 100, y: 150 } },
    { name: 'exactly 135° (down-left)', end: at(135, 50), want: { x: 100 - d, y: 100 + d } },
    { name: 'exactly 180° (left)', end: { x: 50, y: 100 }, want: { x: 50, y: 100 } },
    { name: 'exactly 225° (up-left)', end: at(225, 50), want: { x: 100 - d, y: 100 - d } },
    { name: 'exactly 270° (up)', end: { x: 100, y: 50 }, want: { x: 100, y: 50 } },
    { name: 'exactly 315° (up-right)', end: at(315, 50), want: { x: 100 + d, y: 100 - d } },
    { name: '10° onto 0°, keeping its distance', end: at(10, 50), want: { x: 150, y: 100 } },
    { name: '22.4° (just below a boundary) onto 0°', end: at(22.4, 50), want: { x: 150, y: 100 } },
    { name: '22.6° (just above a boundary) onto 45°', end: at(22.6, 50), want: { x: 100 + d, y: 100 + d } },
    { name: '-22.4° onto 0°', end: at(-22.4, 50), want: { x: 150, y: 100 } },
    { name: '-22.6° onto 315°', end: at(-22.6, 50), want: { x: 100 + d, y: 100 - d } },
    { name: '112.4° onto 90°', end: at(112.4, 50), want: { x: 100, y: 150 } },
    { name: '112.6° onto 135°', end: at(112.6, 50), want: { x: 100 - d, y: 100 + d } },
    { name: '200° onto 180°', end: at(200, 50), want: { x: 50, y: 100 } },
    { name: '260° onto 270°', end: at(260, 50), want: { x: 100, y: 50 } },
  ]

  for (const tc of cases) {
    it(`should snap ${tc.name}`, () => {
      const got = snapLineEnd(start, tc.end)
      expect(got.x).toBeCloseTo(tc.want.x, 9)
      expect(got.y).toBeCloseTo(tc.want.y, 9)
    })
  }

  it('should keep the pointer distance: (10, 3) from the origin snaps to about (10.44, 0)', () => {
    const got = snapLineEnd({ x: 0, y: 0 }, { x: 10, y: 3 })
    expect(got.x).toBeCloseTo(Math.hypot(10, 3), 9)
    expect(got.y).toBeCloseTo(0, 9)
  })

  it('should snap (10, 9) from the origin onto 45° at the same distance', () => {
    const got = snapLineEnd({ x: 0, y: 0 }, { x: 10, y: 9 })
    const side = Math.hypot(10, 9) * Math.SQRT1_2
    expect(got.x).toBeCloseTo(side, 9)
    expect(got.y).toBeCloseTo(side, 9)
  })

  it('should land exactly on the axis for horizontal and vertical steps', () => {
    expect(snapLineEnd(start, at(5, 30)).y).toBe(100)
    expect(snapLineEnd(start, at(85, 30)).x).toBe(100)
  })

  it('should return the start point for zero distance', () => {
    expect(snapLineEnd(start, { x: 100, y: 100 })).toEqual({ x: 100, y: 100 })
  })

  it('should resolve an exact 22.5° tie the way Math.round does (up, to 45°)', () => {
    const got = snapLineEnd({ x: 0, y: 0 }, { x: Math.cos(Math.PI / 8), y: Math.sin(Math.PI / 8) })
    expect(Math.atan2(got.y, got.x)).toBeCloseTo(Math.PI / 4, 9)
  })
})
