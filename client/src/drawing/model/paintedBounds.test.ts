import { describe, expect, it } from 'vitest'
import { fakeTextMeasurer } from '../test/fakeTextMeasurer'
import { paintedBounds } from './paintedBounds'
import type { Shape } from './shape'

const ink = { stroke: '#2B211C', fill: null, fontSize: 24 }

describe('paintedBounds', () => {
  it.each<[string, Shape[], { x: number; y: number; width: number; height: number }]>([
    ['a text fills its measured box', [{ id: 't', type: 'text', x: -50, y: -20, text: 'hi', width: 100, height: 30, stroke: ink.stroke, fontSize: 24 }], { x: -50, y: -20, width: 100, height: 30 }],
    [
      // Half of a 10 px stroke paints outside the box on every side.
      "a box shape's stroke, at negative coordinates",
      [{ id: 'r', type: 'rectangle', x: -100, y: -50, width: 200, height: 100, strokeWidth: 10, ...ink }],
      { x: -105, y: -55, width: 210, height: 110 },
    ],
    [
      // The stroke reaches 4 px either side of the line; a head is 4 × 8 = 32 px long, its base
      // corners 32 × sin 30° = 16 px either side.
      "a line's stroke and its arrowhead's corners",
      [{ id: 'l', type: 'line', x1: 0, y1: 268, x2: 100, y2: 268, startArrow: false, endArrow: true, strokeWidth: 8, ...ink }],
      { x: -4, y: 252, width: 108, height: 32 },
    ],
    [
      // Half of a 4 px stroke paints outside the points' box on every side (FS-KP5R3 R189).
      "a Pen stroke's points grown by half its width",
      [{ id: 'p', type: 'pen', points: [0, 0, 50, 20, 100, -10], stroke: ink.stroke, strokeWidth: 4 }],
      { x: -2, y: -12, width: 104, height: 34 },
    ],
    ['a Pen dot, a circle its width across', [{ id: 'd', type: 'pen', points: [10, 10], stroke: ink.stroke, strokeWidth: 4 }], { x: 8, y: 8, width: 4, height: 4 }],
  ])('should give the box %s paints in', (_, shapes, painted) => {
    const box = paintedBounds(shapes, fakeTextMeasurer())

    expect(box!.x).toBeCloseTo(painted.x)
    expect(box!.y).toBeCloseTo(painted.y)
    expect(box!.width).toBeCloseTo(painted.width)
    expect(box!.height).toBeCloseTo(painted.height)
  })

  it('should give the smallest box around every shape, and none for no shapes', () => {
    const shapes: Shape[] = [
      { id: 'a', type: 'text', x: -10, y: 0, text: 'a', width: 10, height: 10, stroke: ink.stroke, fontSize: 24 },
      { id: 'b', type: 'text', x: 90, y: 40, text: 'b', width: 10, height: 10, stroke: ink.stroke, fontSize: 24 },
    ]

    expect(paintedBounds(shapes, fakeTextMeasurer())).toEqual({ x: -10, y: 0, width: 110, height: 50 })
    expect(paintedBounds([], fakeTextMeasurer())).toBeNull()
  })
})
