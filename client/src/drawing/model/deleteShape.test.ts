import { describe, expect, it } from 'vitest'
import { deleteShapes } from './deleteShape'
import type { BoxShape, Drawing, LineShape, Shape } from './shape'
import { DEFAULT_STYLE } from './style'

const shape = (id: string): Shape => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, ...DEFAULT_STYLE })
const a = shape('a')
const b = shape('b')
const c = shape('c')
const d = shape('d')
/** Reachable only through select-all: it can never be hit, but it can still be deleted. */
const dot: LineShape = {
  id: 'dot', type: 'line', x1: 5, y1: 5, x2: 5, y2: 5, startArrow: false, endArrow: false, stroke: '#1e1e1e', strokeWidth: 2, fontSize: 24,
}

describe('deleteShapes', () => {
  const cases: { name: string; shapes: Drawing; ids: string[]; want: Drawing }[] = [
    { name: 'removes the bottom shape, keeping the rest in order', shapes: [a, b, c], ids: ['a'], want: [b, c] },
    { name: 'removes a middle shape, keeping the rest in order', shapes: [a, b, c], ids: ['b'], want: [a, c] },
    { name: 'removes the top shape', shapes: [a, b, c], ids: ['c'], want: [a, b] },
    { name: 'removes the only shape, leaving an empty drawing', shapes: [a], ids: ['a'], want: [] },
    { name: 'removes several shapes, keeping the rest in z-order', shapes: [a, b, c, d], ids: ['d', 'a', 'c'], want: [b] },
    { name: 'removes every shape', shapes: [a, b, c], ids: ['a', 'b', 'c'], want: [] },
    { name: 'removes the present ids and ignores stale ones', shapes: [a, b, c], ids: ['gone', 'b', 'zz'], want: [a, c] },
    { name: 'removes a zero-length line', shapes: [a, dot, b], ids: ['dot'], want: [a, b] },
  ]

  it.each(cases)('$name', ({ shapes, ids, want }) => {
    expect(deleteShapes(shapes, new Set(ids))).toEqual(want)
  })

  it('does not mutate the input list', () => {
    const shapes = [a, b, c]

    deleteShapes(shapes, new Set(['a', 'b']))

    expect(shapes).toEqual([a, b, c])
  })

  it.each([
    { name: 'only stale ids', shapes: [a, b], ids: ['zz', 'gone'] },
    { name: 'an empty set', shapes: [a, b], ids: [] },
    { name: 'an empty drawing', shapes: [] as Drawing, ids: ['a'] },
  ])('returns the same list (identity kept) for $name', ({ shapes, ids }) => {
    expect(deleteShapes(shapes, new Set(ids))).toBe(shapes)
  })

  it('frees every end bound to a deleted box where it is painted, keeping its bend and its other bind (R178)', () => {
    // Centres (50, 50) and (350, 50), stroke 1: the line is painted from x = 100.5.
    const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE }
    const oval: BoxShape = { ...square, id: 'ov', type: 'ellipse', x: 300 }
    const bound: LineShape = { ...dot, id: 'l', x1: 50, y1: 50, x2: 350, y2: 50, bend: 10, startBind: 'sq', endBind: 'ov', strokeWidth: 1 }

    const [, left] = deleteShapes([square, oval, bound], new Set(['sq'])) as [BoxShape, LineShape]

    expect(left).toMatchObject({ x2: 350, y2: 50, bend: 10, endBind: 'ov' })
    expect('startBind' in left).toBe(false)
    // On the square's grown right side, where the bent line left it.
    expect(left.x1).toBeCloseTo(100.5, 6)
    expect(left.y1).not.toBeCloseTo(50, 1)
    // A deleted line takes nothing from its boxes.
    expect(deleteShapes([square, oval, bound], new Set(['l']))).toEqual([square, oval])
  })
})
