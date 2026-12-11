import { describe, expect, it } from 'vitest'
import type { Box } from './geometry'
import { isZeroLength, lineBounds, shapeBounds } from './bounds'
import type { LineShape, Shape } from './shape'
import { DEFAULT_STYLE } from './style'

const line = (x1: number, y1: number, x2: number, y2: number): LineShape => ({
  id: 'l',
  type: 'line',
  x1,
  y1,
  x2,
  y2,
  startArrow: false,
  endArrow: false,
  stroke: DEFAULT_STYLE.stroke,
  strokeWidth: DEFAULT_STYLE.strokeWidth, fontSize: DEFAULT_STYLE.fontSize,
})

describe('isZeroLength', () => {
  it.each([
    { name: 'both endpoints equal', x1: 5, y1: 5, x2: 5, y2: 5, want: true },
    { name: 'horizontal', x1: 10, y1: 30, x2: 70, y2: 30, want: false },
    { name: 'vertical', x1: 40, y1: 90, x2: 40, y2: 10, want: false },
    { name: 'diagonal', x1: 0, y1: 0, x2: 1, y2: 1, want: false },
  ])('should be $want for a segment $name', ({ want, ...segment }) => {
    expect(isZeroLength(segment)).toBe(want)
  })
})

describe('lineBounds', () => {
  const cases: { name: string; line: LineShape; want: Box }[] = [
    { name: 'drawn down-right', line: line(10, 20, 50, 80), want: { x: 10, y: 20, width: 40, height: 60 } },
    { name: 'drawn up-left', line: line(50, 80, 10, 20), want: { x: 10, y: 20, width: 40, height: 60 } },
    { name: 'drawn down-left', line: line(50, 20, 10, 80), want: { x: 10, y: 20, width: 40, height: 60 } },
    { name: 'drawn up-right', line: line(10, 80, 50, 20), want: { x: 10, y: 20, width: 40, height: 60 } },
    { name: 'horizontal (zero height)', line: line(10, 30, 70, 30), want: { x: 10, y: 30, width: 60, height: 0 } },
    { name: 'vertical (zero width)', line: line(40, 90, 40, 10), want: { x: 40, y: 10, width: 0, height: 80 } },
    { name: 'zero length', line: line(5, 5, 5, 5), want: { x: 5, y: 5, width: 0, height: 0 } },
    { name: 'bent, wrapping its bulge', line: { ...line(0, 0, 100, 0), bend: 20 }, want: { x: 0, y: 0, width: 100, height: 20 } },
    { name: 'zero length, its bend ignored', line: { ...line(5, 5, 5, 5), bend: 30 }, want: { x: 5, y: 5, width: 0, height: 0 } },
  ]

  for (const tc of cases) {
    it(`should bound a line ${tc.name}`, () => {
      expect(lineBounds(tc.line)).toEqual(tc.want)
    })
  }
})

describe('shapeBounds', () => {
  const cases: { name: string; shape: Shape; want: Box }[] = [
    {
      name: "a Pen stroke is its points' box, without its width (FS-KP5R3 R189)",
      shape: { id: 'p', type: 'pen', points: [10, 40, -5, 20, 30, 25], stroke: DEFAULT_STYLE.stroke, strokeWidth: 4 },
      want: { x: -5, y: 20, width: 35, height: 20 },
    },
    {
      name: 'a Pen dot is its point, zero-sized',
      shape: { id: 'p', type: 'pen', points: [7, 8], stroke: DEFAULT_STYLE.stroke, strokeWidth: 4 },
      want: { x: 7, y: 8, width: 0, height: 0 },
    },
    {
      name: 'a rectangle is its own box',
      shape: { id: 'r', type: 'rectangle', x: 1, y: 2, width: 3, height: 4, ...DEFAULT_STYLE },
      want: { x: 1, y: 2, width: 3, height: 4 },
    },
    {
      name: 'a Rounder rectangle is still its own box, corners and all (FS-KP5R3 R136)',
      shape: { id: 'r', type: 'rectangle', x: 1, y: 2, width: 30, height: 40, ...DEFAULT_STYLE, corners: 'rounder' },
      want: { x: 1, y: 2, width: 30, height: 40 },
    },
    {
      name: 'an ellipse is its own box',
      shape: { id: 'e', type: 'ellipse', x: 5, y: 6, width: 7, height: 8, ...DEFAULT_STYLE },
      want: { x: 5, y: 6, width: 7, height: 8 },
    },
    {
      name: 'a zero-size rectangle is its own empty box',
      shape: { id: 'r0', type: 'rectangle', x: 1, y: 2, width: 0, height: 0, ...DEFAULT_STYLE },
      want: { x: 1, y: 2, width: 0, height: 0 },
    },
    {
      name: 'a zero-width ellipse is its own box',
      shape: { id: 'e0', type: 'ellipse', x: 5, y: 6, width: 0, height: 8, ...DEFAULT_STYLE },
      want: { x: 5, y: 6, width: 0, height: 8 },
    },
    { name: 'a line is its endpoints’ box', shape: line(30, 40, 10, 0), want: { x: 10, y: 0, width: 20, height: 40 } },
    {
      name: 'a text is its stored measured box',
      shape: { id: 't', type: 'text', x: 9, y: 8, text: 'Hi', fontSize: 16, width: 20, height: 0, stroke: '#1e1e1e' },
      want: { x: 9, y: 8, width: 20, height: 0 },
    },
  ]

  for (const tc of cases) {
    it(`should say ${tc.name}`, () => {
      expect(shapeBounds(tc.shape)).toEqual(tc.want)
    })
  }
})
