import { describe, expect, it } from 'vitest'
import { hitTest, LINE_HIT_TOLERANCE } from './hitTest'
import type { Drawing, LineShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import { boundFixture } from '../test/boundLine'

const rect: Shape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 100, height: 50, ...DEFAULT_STYLE }
// Centre (60, 50), rx 50, ry 25.
const ellipse: Shape = { id: 'e', type: 'ellipse', x: 10, y: 25, width: 100, height: 50, ...DEFAULT_STYLE }

describe('hitTest', () => {
  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: 'rectangle interior', shapes: [rect], point: { x: 50, y: 40 }, want: 'r' },
    { name: 'rectangle right edge (inclusive)', shapes: [rect], point: { x: 110, y: 40 }, want: 'r' },
    { name: 'rectangle top-left corner (inclusive)', shapes: [rect], point: { x: 10, y: 20 }, want: 'r' },
    // Painted rounded off, but hit as its box (FS-KP5R3 R136).
    { name: 'the cut-off corner of a Rounder rectangle', shapes: [{ ...rect, corners: 'rounder' }], point: { x: 11, y: 21 }, want: 'r' },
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
  // The default width (FS-KP5R3 R144): the 6px margin is unchanged for it (R146).
  const thin: LineShape = { ...line, id: 'th', strokeWidth: 1 }
  const zero: LineShape = { ...line, id: 'z', x1: 40, y1: 40, x2: 40, y2: 40 }

  it('should name a 6px tunable', () => {
    expect(LINE_HIT_TOLERANCE).toBe(6)
  })

  const cases: { name: string; shapes: Drawing; point: { x: number; y: number }; want: string | null }[] = [
    { name: '6px beside a horizontal line (inclusive)', shapes: [line], point: { x: 50, y: 6 }, want: 'l' },
    { name: '7px beside a horizontal line', shapes: [line], point: { x: 50, y: 7 }, want: null },
    { name: '6px beside a thin 1px line (inclusive)', shapes: [thin], point: { x: 50, y: 6 }, want: 'th' },
    { name: '7px beside a thin 1px line', shapes: [thin], point: { x: 50, y: 7 }, want: null },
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

  it('should keep the tolerance 6 screen px at any zoom, a wide stroke still hit across its width', () => {
    // At 10% 6 screen px is 60 drawing px; at 400%, 1.5.
    expect(hitTest([line], { x: 50, y: 60 }, undefined, 0.1)).toBe('l')
    expect(hitTest([line], { x: 50, y: 61 }, undefined, 0.1)).toBeNull()
    expect(hitTest([line], { x: 50, y: 1.5 }, undefined, 4)).toBe('l')
    expect(hitTest([line], { x: 50, y: 2 }, undefined, 4)).toBeNull()
    expect(hitTest([thick], { x: 50, y: 10 }, undefined, 4)).toBe('t')
  })

  it('should measure a bent line to its curve: near the bulge hits, the chord far from it doesn’t', () => {
    // Bent 40 px down: the curve's middle is at (50, 40).
    const bent: LineShape = { ...line, id: 'b', bend: 40 }
    expect(hitTest([bent], { x: 50, y: 46 })).toBe('b')
    expect(hitTest([bent], { x: 50, y: 47 })).toBeNull()
    expect(hitTest([bent], { x: 50, y: 0 })).toBeNull()
  })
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

  it('should move the label box to a bent line’s curve middle', () => {
    // Bent 60 px down: the middle is (50, 100), the label box x 38..62, y 86..114.
    const bent: LineShape = { ...labelled, bend: 60 }
    // 12 px below the curve's lowest point: past the stroke tolerance, inside the label box.
    expect(hitTest([bent], { x: 50, y: 112 }, measurer)).toBe('l')
    // Where the Label sat while straight, far from the curve.
    expect(hitTest([bent], { x: 50, y: 30 }, measurer)).toBeNull()
  })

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

describe('hitTest a bound line', () => {
  it('should measure to the painted piece, so a press inside the box over the hidden part hits the box', () => {
    const { drawing } = boundFixture()
    expect(hitTest(drawing, { x: 80, y: 50 })).toBe('b')
    expect(hitTest(drawing, { x: 104, y: 50 })).toBe('l')
    expect(hitTest(drawing, { x: 200, y: 53 })).toBe('l')
  })
})

describe('hitTest Pen strokes (FS-KP5R3 R191)', () => {
  const pen = (points: number[], strokeWidth = 1): Shape => ({ id: 'p', type: 'pen', points, stroke: DEFAULT_STYLE.stroke, strokeWidth })

  it('should hit within half the width plus the tolerance in screen px of the path, at any zoom', () => {
    const thin = [pen([0, 0, 100, 0])]

    expect(hitTest(thin, { x: 50, y: 6 })).toBe('p')
    expect(hitTest(thin, { x: 50, y: 7 })).toBeNull()
    expect(hitTest(thin, { x: 50, y: 10 })).toBeNull()
    expect(hitTest(thin, { x: 50, y: 3.5 }, undefined, 2)).toBe('p')
    expect(hitTest(thin, { x: 50, y: 4 }, undefined, 2)).toBeNull()
    // Half of a 4 px width on top of the tolerance.
    expect(hitTest([pen([0, 0, 100, 0], 4)], { x: 50, y: 8 })).toBe('p')
  })

  it('should measure to every segment between stored points, not the chord of the stroke', () => {
    const corner = [pen([0, 0, 100, 0, 100, 100])]

    expect(hitTest(corner, { x: 104, y: 50 })).toBe('p')
    // On the chord from the first point to the last, far from both segments.
    expect(hitTest(corner, { x: 50, y: 50 })).toBeNull()
  })

  it('should hit a dot within that distance of its point', () => {
    const dot = [pen([10, 10], 4)]

    expect(hitTest(dot, { x: 18, y: 10 })).toBe('p')
    expect(hitTest(dot, { x: 18, y: 11 })).toBeNull()
  })

  it('should let the topmost shape win', () => {
    expect(hitTest([pen([0, 50, 200, 50]), rect], { x: 50, y: 50 })).toBe('r')
    expect(hitTest([rect, pen([0, 50, 200, 50])], { x: 50, y: 50 })).toBe('p')
  })
})
