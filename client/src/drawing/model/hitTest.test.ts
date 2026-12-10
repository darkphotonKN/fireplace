import { describe, expect, it } from 'vitest'
import { distanceToSegment, hitTest, LINE_HIT_TOLERANCE } from './hitTest'
import type { Drawing, LineShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'

const rect: Shape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE }
// Centre (60, 50), rx 50, ry 25.
const ellipse: Shape = { id: 'e', type: 'ellipse', x: 10, y: 25, width: 100, height: 50, ...DEFAULT_STYLE }

describe('hitTest', () => {
  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: 'rectangle interior', shapes: [rect], point: { x: 50, y: 40 }, want: 'r' },
    { name: 'rectangle right edge (inclusive)', shapes: [rect], point: { x: 110, y: 40 }, want: 'r' },
    { name: 'rectangle top-left corner (inclusive)', shapes: [rect], point: { x: 10, y: 20 }, want: 'r' },
    { name: 'rectangle bottom edge (inclusive)', shapes: [rect], point: { x: 50, y: 70 }, want: 'r' },
    { name: '1px beyond the rectangle right edge', shapes: [rect], point: { x: 111, y: 40 }, want: null },
    { name: '1px above the rectangle', shapes: [rect], point: { x: 50, y: 19 }, want: null },
    { name: 'ellipse centre', shapes: [ellipse], point: { x: 60, y: 50 }, want: 'e' },
    { name: 'ellipse rightmost point (inclusive)', shapes: [ellipse], point: { x: 110, y: 50 }, want: 'e' },
    { name: 'ellipse topmost point (inclusive)', shapes: [ellipse], point: { x: 60, y: 25 }, want: 'e' },
    { name: 'ellipse bounding-box corner', shapes: [ellipse], point: { x: 12, y: 27 }, want: null },
    { name: '1px beyond the ellipse rightmost point', shapes: [ellipse], point: { x: 111, y: 50 }, want: null },
    { name: 'empty drawing', shapes: [], point: { x: 0, y: 0 }, want: null },
    {
      name: 'overlap picks the later shape',
      shapes: [rect, { ...rect, id: 'top', x: 40, y: 30, width: 20, height: 20 }],
      point: { x: 45, y: 35 },
      want: 'top',
    },
    {
      name: 'overlap outside the top shape falls to the one below',
      shapes: [rect, { ...rect, id: 'top', x: 40, y: 30, width: 20, height: 20 }],
      point: { x: 20, y: 25 },
      want: 'r',
    },
    { name: 'zero-width rectangle', shapes: [{ ...rect, width: 0 }], point: { x: 10, y: 40 }, want: null },
    { name: 'zero-height rectangle', shapes: [{ ...rect, height: 0 }], point: { x: 50, y: 20 }, want: null },
    { name: 'zero-width ellipse', shapes: [{ ...ellipse, width: 0 }], point: { x: 10, y: 50 }, want: null },
    { name: 'zero-size ellipse', shapes: [{ ...ellipse, width: 0, height: 0 }], point: { x: 10, y: 25 }, want: null },
    {
      name: 'degenerate top shape does not hide the one below',
      shapes: [rect, { ...rect, id: 'flat', height: 0 }],
      point: { x: 50, y: 20 },
      want: 'r',
    },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want ?? 'null'} for ${tc.name}`, () => {
      expect(hitTest(tc.shapes, tc.point)).toBe(tc.want)
    })
  }
})

describe('distanceToSegment', () => {
  const seg = { x1: 0, y1: 0, x2: 100, y2: 0 }

  const cases: { name: string; seg: typeof seg; point: { x: number; y: number }; want: number }[] = [
    { name: 'beside the middle', seg, point: { x: 50, y: 6 }, want: 6 },
    { name: 'below the middle', seg, point: { x: 50, y: -3 }, want: 3 },
    { name: 'beyond the end', seg, point: { x: 103, y: 4 }, want: 5 },
    { name: 'beyond the start', seg, point: { x: -6, y: -8 }, want: 10 },
    { name: 'on the segment', seg, point: { x: 30, y: 0 }, want: 0 },
    { name: 'on an endpoint', seg, point: { x: 100, y: 0 }, want: 0 },
    { name: 'beside a diagonal', seg: { x1: 0, y1: 0, x2: 10, y2: 10 }, point: { x: 0, y: 10 }, want: Math.SQRT2 * 5 },
    { name: 'from a zero-length segment', seg: { x1: 5, y1: 5, x2: 5, y2: 5 }, point: { x: 8, y: 9 }, want: 5 },
  ]

  for (const tc of cases) {
    it(`should measure the distance ${tc.name}`, () => {
      expect(distanceToSegment(tc.point, tc.seg)).toBeCloseTo(tc.want, 10)
    })
  }
})

describe('hitTest lines', () => {
  const line: LineShape = {
    id: 'l',
    type: 'line',
    x1: 0,
    y1: 0,
    x2: 100,
    y2: 0,
    startArrow: false,
    endArrow: false,
    stroke: DEFAULT_STYLE.stroke,
    strokeWidth: 2, fontSize: 24,
  }
  const diagonal: LineShape = { ...line, id: 'd', x1: 0, y1: 0, x2: 100, y2: 100 }
  const vertical: LineShape = { ...line, id: 'v', x1: 50, y1: 0, x2: 50, y2: 80 }
  const thick: LineShape = { ...line, id: 't', strokeWidth: 20 }
  const zero: LineShape = { ...line, id: 'z', x1: 40, y1: 40, x2: 40, y2: 40 }

  it('should name a 6px tunable', () => {
    expect(LINE_HIT_TOLERANCE).toBe(6)
  })

  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: '6px beside a horizontal line (inclusive)', shapes: [line], point: { x: 50, y: 6 }, want: 'l' },
    { name: '7px beside a horizontal line', shapes: [line], point: { x: 50, y: 7 }, want: null },
    { name: '6px beyond the end (inclusive)', shapes: [line], point: { x: 106, y: 0 }, want: 'l' },
    { name: '7px beyond the end', shapes: [line], point: { x: 107, y: 0 }, want: null },
    { name: 'on a vertical line', shapes: [vertical], point: { x: 52, y: 40 }, want: 'v' },
    { name: 'inside the bounding box but far from a diagonal', shapes: [diagonal], point: { x: 80, y: 20 }, want: null },
    { name: 'beside a diagonal', shapes: [diagonal], point: { x: 54, y: 50 }, want: 'd' },
    { name: '10px beside a width-20 line (inclusive)', shapes: [thick], point: { x: 50, y: 10 }, want: 't' },
    { name: '11px beside a width-20 line', shapes: [thick], point: { x: 50, y: 11 }, want: null },
    { name: 'a zero-length line, even on its point', shapes: [zero], point: { x: 40, y: 40 }, want: null },
    { name: 'a line above a rectangle', shapes: [rect, { ...line, x1: 0, y1: 40, x2: 200, y2: 40 }], point: { x: 50, y: 41 }, want: 'l' },
    { name: 'a rectangle above a line', shapes: [{ ...line, x1: 0, y1: 40, x2: 200, y2: 40 }, rect], point: { x: 50, y: 41 }, want: 'r' },
    { name: 'a zero-length top line over a rectangle', shapes: [rect, { ...zero, x1: 50, y1: 40, x2: 50, y2: 40 }], point: { x: 50, y: 40 }, want: 'r' },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want ?? 'null'} for ${tc.name}`, () => {
      expect(hitTest(tc.shapes, tc.point)).toBe(tc.want)
    })
  }
})

describe('hitTest line Labels', () => {
  // The fake measurer makes 'hi' at 16px 16 wide, one 20px line: centred on the midpoint (50, 40),
  // its label box is x 38..62, y 26..54 (the text box grown by 4px).
  const measurer = fakeTextMeasurer()
  const labelled: LineShape = {
    id: 'l', type: 'line', x1: 0, y1: 40, x2: 100, y2: 40, startArrow: false, endArrow: false,
    stroke: DEFAULT_STYLE.stroke, strokeWidth: 2, fontSize: 16, label: 'hi',
  }
  const zero: LineShape = { ...labelled, id: 'z', x1: 50, y1: 40, x2: 50, y2: 40 }

  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: 'inside the label box, beyond the stroke tolerance', shapes: [labelled], point: { x: 50, y: 30 }, want: 'l' },
    { name: 'the label box corner, padding included (inclusive)', shapes: [labelled], point: { x: 62, y: 54 }, want: 'l' },
    { name: '1px outside the label box', shapes: [labelled], point: { x: 50, y: 55 }, want: null },
    { name: 'a zero-length labelled line, inside its label box', shapes: [zero], point: { x: 40, y: 30 }, want: 'z' },
    { name: 'a rectangle above the label box', shapes: [labelled, rect], point: { x: 50, y: 30 }, want: 'r' },
    { name: 'the label box above a rectangle', shapes: [rect, labelled], point: { x: 50, y: 30 }, want: 'l' },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want ?? 'null'} for ${tc.name}`, () => {
      expect(hitTest(tc.shapes, tc.point, measurer)).toBe(tc.want)
    })
  }

  it('should hit only the stroke when no measurer is given', () => {
    expect(hitTest([labelled], { x: 50, y: 30 })).toBeNull()
    expect(hitTest([labelled], { x: 20, y: 44 })).toBe('l')
  })
})

describe('hitTest text', () => {
  const text: TextShape = {
    id: 't', type: 'text', x: 10, y: 20, text: 'hi', fontSize: 24, width: 100, height: 30, stroke: DEFAULT_STYLE.stroke,
  }

  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: 'inside the stored box', shapes: [text], point: { x: 50, y: 30 }, want: 't' },
    { name: 'the top-left corner (inclusive)', shapes: [text], point: { x: 10, y: 20 }, want: 't' },
    { name: 'the bottom-right corner (inclusive)', shapes: [text], point: { x: 110, y: 50 }, want: 't' },
    { name: '1px right of the box', shapes: [text], point: { x: 111, y: 30 }, want: null },
    { name: '1px below the box', shapes: [text], point: { x: 50, y: 51 }, want: null },
    { name: 'a zero-width text', shapes: [{ ...text, width: 0 }], point: { x: 10, y: 30 }, want: null },
    { name: 'a zero-height text', shapes: [{ ...text, height: 0 }], point: { x: 50, y: 20 }, want: null },
    { name: 'text above a rectangle', shapes: [rect, text], point: { x: 50, y: 40 }, want: 't' },
    { name: 'a rectangle above text', shapes: [text, rect], point: { x: 50, y: 40 }, want: 'r' },
  ]

  for (const tc of cases) {
    it(`should return ${tc.want ?? 'null'} for ${tc.name}`, () => {
      expect(hitTest(tc.shapes, tc.point)).toBe(tc.want)
    })
  }
})
