import { describe, expect, it } from 'vitest'
import { moveShapes } from './move'
import type { CanvasExtent, Point } from './geometry'
import type { BoxShape, LineShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'

/** A one-member move: the single-shape case of select/move and of a line. */
function moveShape(start: Shape, press: Point, current: Point, canvas: CanvasExtent): Shape {
  return moveShapes([start], press, current, canvas)[0]
}

describe('moveShape', () => {
  const start: Shape = { id: 's', type: 'ellipse', x: 0, y: 0, width: 40, height: 30, ...DEFAULT_STYLE }
  const canvas = { width: 200, height: 100 }
  const press = { x: 10, y: 10 }

  const cases: { name: string; current: { x: number; y: number }; want: { x: number; y: number } }[] = [
    { name: 'offsets x/y by the pointer displacement', current: { x: 30, y: 25 }, want: { x: 20, y: 15 } },
    { name: 'no displacement leaves x/y unchanged', current: { x: 10, y: 10 }, want: { x: 0, y: 0 } },
    { name: 'clamps a pointer past the left edge to x = 0', current: { x: -50, y: 10 }, want: { x: -10, y: 0 } },
    { name: 'clamps a pointer past the top edge to y = 0', current: { x: 10, y: -50 }, want: { x: 0, y: -10 } },
    { name: 'clamps a pointer past the right edge to the canvas width', current: { x: 900, y: 10 }, want: { x: 190, y: 0 } },
    { name: 'clamps a pointer past the bottom edge to the canvas height', current: { x: 10, y: 900 }, want: { x: 0, y: 90 } },
    { name: 'accepts a pointer exactly on the far corner', current: { x: 200, y: 100 }, want: { x: 190, y: 90 } },
  ]

  for (const tc of cases) {
    it(`should ${tc.name}`, () => {
      expect(moveShape(start, press, tc.current, canvas)).toEqual({ ...start, ...tc.want })
    })
  }

  it('should keep id, type, width and height and not mutate the start shape', () => {
    const before = { ...start }

    const moved = moveShape(start, press, { x: 55, y: 70 }, canvas)

    expect(moved).toMatchObject({ id: 's', type: 'ellipse', width: 40, height: 30, ...DEFAULT_STYLE })
    expect(start).toEqual(before)
  })
})

describe('moveShape lines', () => {
  const start: LineShape = {
    id: 'l',
    type: 'line',
    x1: 20,
    y1: 30,
    x2: 80,
    y2: 10,
    startArrow: false,
    endArrow: true,
    stroke: '#ff0000',
    strokeWidth: 4, fontSize: 24,
  }
  const canvas = { width: 200, height: 100 }
  const press = { x: 50, y: 20 }

  const cases: { name: string; current: { x: number; y: number }; want: Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2'> }[] = [
    { name: 'translates both endpoints by the displacement', current: { x: 60, y: 35 }, want: { x1: 30, y1: 45, x2: 90, y2: 25 } },
    { name: 'leaves both endpoints unchanged with no displacement', current: press, want: { x1: 20, y1: 30, x2: 80, y2: 10 } },
    { name: 'clamps a pointer past the left and top edges', current: { x: -50, y: -50 }, want: { x1: -30, y1: 10, x2: 30, y2: -10 } },
    { name: 'clamps a pointer past the right and bottom edges', current: { x: 900, y: 900 }, want: { x1: 170, y1: 110, x2: 230, y2: 90 } },
  ]

  for (const tc of cases) {
    it(`should ${tc.name}`, () => {
      expect(moveShape(start, press, tc.current, canvas)).toEqual({ ...start, ...tc.want })
    })
  }

  it('should keep id, flags and style and not mutate the start line', () => {
    const before = { ...start }

    const moved = moveShape(start, press, { x: 70, y: 60 }, canvas)

    expect(moved).toMatchObject({ id: 'l', type: 'line', startArrow: false, endArrow: true, stroke: '#ff0000', strokeWidth: 4, fontSize: 24 })
    expect(start).toEqual(before)
  })
})

describe('moveShape text', () => {
  const start: TextShape = {
    id: 't', type: 'text', x: 20, y: 30, text: 'a\nb', fontSize: 16, width: 40, height: 40, stroke: '#ff0000',
  }
  const canvas = { width: 200, height: 100 }

  it('should change only x/y by the clamped displacement', () => {
    expect(moveShape(start, { x: 25, y: 35 }, { x: 65, y: 900 }, canvas)).toEqual({ ...start, x: 60, y: 95 })
  })

  it('should leave the text unchanged with no displacement', () => {
    expect(moveShape(start, { x: 25, y: 35 }, { x: 25, y: 35 }, canvas)).toBe(start)
  })
})

describe('moveShapes group move', () => {
  const rect: BoxShape = { id: 'r', type: 'rectangle', x: 10, y: 20, width: 40, height: 30, ...DEFAULT_STYLE }
  const line: LineShape = {
    id: 'l', type: 'line', x1: 100, y1: 50, x2: 150, y2: 80, startArrow: true, endArrow: false, stroke: '#ff0000', strokeWidth: 3, fontSize: 24,
  }
  const text: TextShape = { id: 't', type: 'text', x: 60, y: 70, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#1e1e1e' }
  const starts: readonly Shape[] = [rect, line, text]
  const canvas = { width: 200, height: 100 }
  const press = { x: 20, y: 30 }

  /** Every member shifted by (dx, dy), in the same order. */
  const shifted = (dx: number, dy: number): Shape[] => [
    { ...rect, x: rect.x + dx, y: rect.y + dy },
    { ...line, x1: line.x1 + dx, y1: line.y1 + dy, x2: line.x2 + dx, y2: line.y2 + dy },
    { ...text, x: text.x + dx, y: text.y + dy },
  ]

  const cases: { name: string; current: { x: number; y: number }; want: [number, number] }[] = [
    { name: 'shifts every member by the pointer displacement', current: { x: 35, y: 40 }, want: [15, 10] },
    { name: 'clamps a pointer past the left edge', current: { x: -50, y: 30 }, want: [-20, 0] },
    { name: 'clamps a pointer past the top edge', current: { x: 20, y: -50 }, want: [0, -30] },
    { name: 'clamps a pointer past the right edge, letting other members leave the canvas', current: { x: 900, y: 30 }, want: [180, 0] },
    { name: 'clamps a pointer past the bottom edge, letting other members leave the canvas', current: { x: 20, y: 900 }, want: [0, 70] },
  ]

  for (const tc of cases) {
    it(`should ${tc.name}`, () => {
      expect(moveShapes(starts, press, tc.current, canvas)).toEqual(shifted(...tc.want))
    })
  }

  it('should return the start list itself with no displacement, so "no movement" is identity', () => {
    expect(moveShapes(starts, press, press, canvas)).toBe(starts)
  })

  it('should return the start list itself when a press on the edge is dragged further out (clamped to zero)', () => {
    const onEdge = { x: 0, y: 100 }

    expect(moveShapes(starts, onEdge, { x: -40, y: 300 }, canvas)).toBe(starts)
  })

  it('should keep ids, types, sizes, style and order, and not mutate the start shapes', () => {
    const before = starts.map((shape) => ({ ...shape }))

    const moved = moveShapes(starts, press, { x: 70, y: 60 }, canvas)

    expect(moved.map((shape) => [shape.id, shape.type])).toEqual([['r', 'rectangle'], ['l', 'line'], ['t', 'text']])
    expect(moved[0]).toMatchObject({ width: 40, height: 30, ...DEFAULT_STYLE })
    expect(moved[1]).toMatchObject({ startArrow: true, endArrow: false, stroke: '#ff0000', strokeWidth: 3 })
    expect(moved[2]).toMatchObject({ text: 'hi', fontSize: 16, width: 16, height: 20 })
    expect(starts).toEqual(before)
  })
})
