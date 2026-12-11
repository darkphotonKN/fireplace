import { describe, expect, it } from 'vitest'
import type { Box, Point } from './geometry'
import { containedIn, MARQUEE_THRESHOLD, marqueeRect, passesMarqueeThreshold, shapesInMarquee } from './marquee'
import type { LineShape, PenShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'
import { boundFixture } from '../test/boundLine'

describe('passesMarqueeThreshold', () => {
  const press = { x: 100, y: 100 }
  const cases: { name: string; current: Point; want: boolean }[] = [
    { name: 'no movement is a click', current: { x: 100, y: 100 }, want: false },
    { name: 'exactly the threshold is still a click', current: { x: 100 + MARQUEE_THRESHOLD, y: 100 }, want: false },
    { name: 'a 3-4-5 jitter of 5 px passes', current: { x: 103, y: 104 }, want: true },
    { name: 'diagonal 2,2 (2.83 px) is a click', current: { x: 102, y: 102 }, want: false },
    { name: 'diagonal 3,3 (4.24 px, Euclidean) passes', current: { x: 97, y: 97 }, want: true },
    { name: 'just past the threshold passes', current: { x: 100, y: 100 - MARQUEE_THRESHOLD - 0.01 }, want: true },
  ]

  it('should keep the threshold 3 screen px at any zoom: 3 / zoom in drawing px', () => {
    expect(passesMarqueeThreshold(press, { x: 130, y: 100 }, 0.1)).toBe(false)
    expect(passesMarqueeThreshold(press, { x: 131, y: 100 }, 0.1)).toBe(true)
    expect(passesMarqueeThreshold(press, { x: 101, y: 100 }, 4)).toBe(true)
  })

  it('should be 3 px', () => {
    expect(MARQUEE_THRESHOLD).toBe(3)
  })

  for (const tc of cases) {
    it(`should say ${tc.name}`, () => {
      expect(passesMarqueeThreshold(press, tc.current)).toBe(tc.want)
    })
  }
})

describe('marqueeRect', () => {
  const press = { x: 100, y: 100 }
  const cases: { name: string; current: Point; want: Box }[] = [
    { name: 'dragged down-right', current: { x: 150, y: 180 }, want: { x: 100, y: 100, width: 50, height: 80 } },
    { name: 'dragged up-left', current: { x: 40, y: 30 }, want: { x: 40, y: 30, width: 60, height: 70 } },
    { name: 'dragged up-right', current: { x: 150, y: 30 }, want: { x: 100, y: 30, width: 50, height: 70 } },
    { name: 'dragged down-left', current: { x: 40, y: 180 }, want: { x: 40, y: 100, width: 60, height: 80 } },
    { name: 'past the left and top, into negative coordinates', current: { x: -50, y: -20 }, want: { x: -50, y: -20, width: 150, height: 120 } },
    { name: 'far right and down, unclamped', current: { x: 900, y: 900 }, want: { x: 100, y: 100, width: 800, height: 800 } },
  ]

  for (const tc of cases) {
    it(`should span press and pointer ${tc.name}`, () => {
      expect(marqueeRect(press, tc.current)).toEqual(tc.want)
    })
  }
})

describe('containedIn', () => {
  const marquee: Box = { x: 10, y: 10, width: 100, height: 100 }
  const cases: { name: string; box: Box; want: boolean }[] = [
    { name: 'well inside', box: { x: 20, y: 20, width: 30, height: 30 }, want: true },
    { name: 'exactly the marquee (edges inclusive)', box: { x: 10, y: 10, width: 100, height: 100 }, want: true },
    { name: 'touching the right edge from inside', box: { x: 60, y: 20, width: 50, height: 10 }, want: true },
    { name: 'overlapping the right edge', box: { x: 60, y: 20, width: 51, height: 10 }, want: false },
    { name: 'overlapping the top edge', box: { x: 20, y: 9, width: 10, height: 10 }, want: false },
    { name: 'touching it from outside', box: { x: 110, y: 20, width: 10, height: 10 }, want: false },
    { name: 'wholly outside', box: { x: 200, y: 200, width: 10, height: 10 }, want: false },
    { name: 'enclosing the marquee', box: { x: 0, y: 0, width: 200, height: 200 }, want: false },
    { name: 'a zero-size box inside', box: { x: 50, y: 50, width: 0, height: 0 }, want: true },
    { name: 'a zero-size box on the corner', box: { x: 110, y: 110, width: 0, height: 0 }, want: true },
    { name: 'a zero-size box outside', box: { x: 111, y: 50, width: 0, height: 0 }, want: false },
  ]

  for (const tc of cases) {
    it(`should say ${tc.name} is ${tc.want ? 'inside' : 'not inside'}`, () => {
      expect(containedIn(tc.box, marquee)).toBe(tc.want)
    })
  }
})

describe('shapesInMarquee', () => {
  const rect: Shape = { id: 'rect', type: 'rectangle', x: 20, y: 20, width: 30, height: 30, ...DEFAULT_STYLE }
  const flat: Shape = { id: 'flat', type: 'ellipse', x: 60, y: 60, width: 0, height: 0, ...DEFAULT_STYLE }
  const overlapping: Shape = { id: 'overlapping', type: 'ellipse', x: 90, y: 90, width: 40, height: 40, ...DEFAULT_STYLE }
  const line = (id: string, x2: number): LineShape => ({
    id, type: 'line', x1: 30, y1: 80, x2, y2: 80, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
  })
  const text: TextShape = { id: 'text', type: 'text', x: 15, y: 70, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#1e1e1e' }
  const marquee: Box = { x: 10, y: 10, width: 100, height: 100 }

  it('should pick every shape fully inside, in list order, and none that only overlap', () => {
    const shapes = [overlapping, rect, line('lineIn', 100), line('lineOut', 140), flat, text]

    expect(shapesInMarquee(shapes, marquee)).toEqual(['rect', 'lineIn', 'flat', 'text'])
  })

  it('should pick a bent line only with its bulge inside, not by its chord alone (FS-KP5R3 R102)', () => {
    // From (30, 80) to (100, 80), bulging 40 px down to y = 120: past the marquee's bottom edge.
    const bent = { ...line('bent', 100), bend: 40 }

    expect(shapesInMarquee([bent], marquee)).toEqual([])
    expect(shapesInMarquee([bent], { ...marquee, height: 120 })).toEqual(['bent'])
  })

  it('should pick a zero-length line by its point', () => {
    expect(shapesInMarquee([line('dot', 30)], marquee)).toEqual(['dot'])
  })

  it('should pick nothing from an empty drawing', () => {
    expect(shapesInMarquee([], marquee)).toEqual([])
  })

  it('should pick a Pen stroke only with its points’ box fully inside (FS-KP5R3 R191)', () => {
    const scribble: PenShape = { id: 'pen', type: 'pen', points: [20, 30, 60, 90, 100, 40], stroke: '#1e1e1e', strokeWidth: 4 }

    expect(shapesInMarquee([scribble], marquee)).toEqual(['pen'])
    expect(shapesInMarquee([scribble], { ...marquee, width: 89 })).toEqual([])
  })
})

describe('shapesInMarquee with a bound line', () => {
  it('should select a bound line by its painted piece, leaving the box out', () => {
    const { drawing } = boundFixture()
    expect(shapesInMarquee(drawing, { x: 95, y: 40, width: 215, height: 20 })).toEqual(['l'])
  })
})
