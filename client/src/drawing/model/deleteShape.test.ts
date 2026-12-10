import { describe, expect, it } from 'vitest'
import { deleteShapes } from './deleteShape'
import type { Drawing, LineShape, Shape } from './shape'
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
})
