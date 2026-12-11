import { describe, expect, it } from 'vitest'
import { createLine, createShape } from './shape'
import { DEFAULT_STYLE } from './style'

describe('createShape', () => {
  it('should build a shape from a type, a box and the injected id generator, in the default style', () => {
    const shape = createShape('rectangle', { x: 1, y: 2, width: 30, height: 40 }, () => 'id-1', DEFAULT_STYLE)

    expect(shape).toEqual({
      id: 'id-1',
      type: 'rectangle',
      x: 1,
      y: 2,
      width: 30,
      height: 40,
      stroke: '#2B211C',
      fill: null,
      strokeWidth: 1,
      fontSize: 16,
    })
  })

  it('should build an ellipse from its bounding box', () => {
    const shape = createShape('ellipse', { x: 3, y: 4, width: 50, height: 20 }, () => 'id-e', DEFAULT_STYLE)

    expect(shape).toEqual({ id: 'id-e', type: 'ellipse', x: 3, y: 4, width: 50, height: 20, ...DEFAULT_STYLE })
  })

  it('should call the id generator once per shape', () => {
    let n = 0
    const newId = () => `id-${++n}`
    const box = { x: 0, y: 0, width: 10, height: 10 }

    expect([createShape('rectangle', box, newId, DEFAULT_STYLE).id, createShape('rectangle', box, newId, DEFAULT_STYLE).id]).toEqual(['id-1', 'id-2'])
  })

  it('should take the given style: stroke, fill, width and font size, and no label', () => {
    const style = { stroke: '#e03131', fill: '#1971c2', strokeWidth: 4, fontSize: 36 }

    const shape = createShape('rectangle', { x: 1, y: 2, width: 30, height: 40 }, () => 'id-s', style)

    expect(shape).toStrictEqual({ id: 'id-s', type: 'rectangle', x: 1, y: 2, width: 30, height: 40, ...style })
  })
})

describe('createLine', () => {
  const directions: { name: string; start: { x: number; y: number }; end: { x: number; y: number } }[] = [
    { name: 'down-right', start: { x: 10, y: 20 }, end: { x: 50, y: 80 } },
    { name: 'up-left', start: { x: 50, y: 80 }, end: { x: 10, y: 20 } },
    { name: 'down-left', start: { x: 50, y: 20 }, end: { x: 10, y: 80 } },
    { name: 'up-right', start: { x: 10, y: 80 }, end: { x: 50, y: 20 } },
  ]

  for (const tc of directions) {
    it(`should keep the endpoints as drawn ${tc.name}, with exactly the line fields, no arrows, default style`, () => {
      const line = createLine(tc.start, tc.end, () => 'id-l', DEFAULT_STYLE)

      expect(line).toStrictEqual({
        id: 'id-l',
        type: 'line',
        x1: tc.start.x,
        y1: tc.start.y,
        x2: tc.end.x,
        y2: tc.end.y,
        startArrow: false,
        endArrow: false,
        stroke: '#2B211C',
        strokeWidth: 1,
        fontSize: 16,
      })
    })
  }

  it('should set the arrowhead flags it is given, so Arrow can make an end arrowhead', () => {
    const line = createLine({ x: 0, y: 0 }, { x: 40, y: 0 }, () => 'id-a', DEFAULT_STYLE, { startArrow: false, endArrow: true })

    expect(line).toMatchObject({ x1: 0, y1: 0, x2: 40, y2: 0, startArrow: false, endArrow: true })
  })

  it('should take the stroke, width and font size of the given style, and no fill or label', () => {
    const boxStyle = { stroke: '#2f9e44', fill: '#e03131', strokeWidth: 4, fontSize: 16 }
    const line = createLine({ x: 0, y: 0 }, { x: 40, y: 0 }, () => 'id-s', boxStyle)

    expect(line).toStrictEqual({
      id: 'id-s', type: 'line', x1: 0, y1: 0, x2: 40, y2: 0, startArrow: false, endArrow: false, stroke: '#2f9e44', strokeWidth: 4, fontSize: 16,
    })
  })
})

describe('DEFAULT_STYLE', () => {
  it('should be the ink, thin 1px, no fill, font size M', () => {
    expect(DEFAULT_STYLE).toEqual({ stroke: '#2B211C', fill: null, strokeWidth: 1, fontSize: 16 })
  })
})
