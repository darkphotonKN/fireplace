import { describe, expect, it } from 'vitest'
import type { BoxShape, LineShape, PenShape, Shape, TextShape } from './shape'
import { copiedShapes, PASTE_STEP, placeCopies } from './paste'

const box: BoxShape = { id: 'b', type: 'ellipse', x: 10, y: 20, width: 30, height: 40, stroke: '#e03131', fill: '#ffc9c9', strokeWidth: 4, fontSize: 24 }
// Bent, so every copy and placement below also keeps a bend (FS-KP5R3 R101); the dot keeps it too.
const arrow: LineShape = {
  id: 'l', type: 'line', x1: 0, y1: 0, x2: 50, y2: 60, startArrow: true, endArrow: true, bend: -15, stroke: '#1971c2', strokeWidth: 1, fontSize: 24,
}
const dot: LineShape = { ...arrow, id: 'dot', x1: 5, y1: 5, x2: 5, y2: 5, startArrow: false, endArrow: false }
const text: TextShape = { id: 't', type: 'text', x: 100, y: 200, text: 'hi\nthere', fontSize: 24, width: 61, height: 57, stroke: '#2f9e44' }
const drawing: Shape[] = [box, arrow, dot, text]

describe('copiedShapes', () => {
  it('should keep the existing selected shapes in list order, whatever the Selection order', () => {
    expect(copiedShapes(drawing, new Set(['t', 'b']))).toEqual([box, text])
  })

  it('should skip stale ids', () => {
    expect(copiedShapes(drawing, new Set(['gone', 'l']))).toEqual([arrow])
  })

  it('should copy zero-length lines like any other shape', () => {
    expect(copiedShapes(drawing, new Set(['dot']))).toEqual([dot])
  })

  it.each([
    { name: 'an empty Selection', ids: [] },
    { name: 'an all-stale Selection', ids: ['gone', 'also-gone'] },
  ])('should find nothing to copy with $name', ({ ids }) => {
    expect(copiedShapes(drawing, new Set(ids))).toEqual([])
  })

  it('should hold its own copies, not the Drawing’s objects', () => {
    const [copy] = copiedShapes(drawing, new Set(['b']))

    expect(copy).not.toBe(box)
    expect(copy).toEqual(box)
  })
})

describe('placeCopies', () => {
  it('should step 16 px by default', () => {
    expect(PASTE_STEP).toBe(16)
  })

  it('should give each copy its new id, in order, and move every shape by the same offset', () => {
    const placed = placeCopies(drawing, ['n1', 'n2', 'n3', 'n4'], 32)

    expect(placed).toEqual([
      { ...box, id: 'n1', x: 42, y: 52 },
      { ...arrow, id: 'n2', x1: 32, y1: 32, x2: 82, y2: 92 },
      { ...dot, id: 'n3', x1: 37, y1: 37, x2: 37, y2: 37 },
      // The measured box is kept, never re-measured.
      { ...text, id: 'n4', x: 132, y: 232 },
    ])
  })

  it('should copy a Pen stroke with its points moved by the offset, its colour and width, and the new id (FS-KP5R3 R192)', () => {
    const scribble: PenShape = { id: 'p', type: 'pen', points: [0, 0, 10.5, -3, 20, 4.2], stroke: '#1971c2', strokeWidth: 4 }

    expect(placeCopies([scribble], ['n'], PASTE_STEP)).toEqual([{ ...scribble, id: 'n', points: [16, 16, 26.5, 13, 36, 20.2] }])
  })

  it('should never change its inputs', () => {
    const shapes = [{ ...box }]

    placeCopies(shapes, ['n'], 16)

    expect(shapes).toEqual([box])
  })

  // A 100 × 50 box and a line from (x+80, y+70) to (x+20, y+60): the group's top-left is (x, y).
  const group = (x: number, y: number): Shape[] => [
    { ...box, x, y, width: 100, height: 50 },
    { ...arrow, x1: x + 80, y1: y + 70, x2: x + 20, y2: y + 60 },
  ]
  // The same group with the new ids, its top-left at (x, y): the layout holds.
  const placedAt = (x: number, y: number): Shape[] => group(x, y).map((shape, i) => ({ ...shape, id: `n${i + 1}` }))

  it.each([
    { name: 'well inside the view', from: { x: 100, y: 100 }, offset: 16, want: { x: 116, y: 116 } },
    { name: 'far past where any canvas reached', from: { x: 5000, y: 3000 }, offset: 16, want: { x: 5016, y: 3016 } },
    { name: 'at negative coordinates', from: { x: -500, y: -300 }, offset: 32, want: { x: -468, y: -268 } },
  ])('should place the group at its source plus the offset, unclamped, keeping its layout, $name', ({ from, offset, want }) => {
    expect(placeCopies(group(from.x, from.y), ['n1', 'n2'], offset)).toEqual(placedAt(want.x, want.y))
  })

})

describe('copies of bound lines (FS-KP5R3 R180)', () => {
  // Centres (50, 50) and (350, 50), stroke 1: the line is painted from x = 100.5 to x = 299.5.
  const square: BoxShape = { ...box, id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, strokeWidth: 1 }
  const oval: BoxShape = { ...box, id: 'ov', x: 300, y: 0, width: 100, height: 100, strokeWidth: 1 }
  const bound: LineShape = {
    id: 'l', type: 'line', x1: 50, y1: 50, x2: 350, y2: 50, startArrow: true, endArrow: true, startBind: 'sq', endBind: 'ov', stroke: '#1971c2', strokeWidth: 1, fontSize: 24,
  }
  const shapes: Shape[] = [square, oval, bound]

  it('should keep a bind to a box copied with the line and free an end whose box is left out, where it is painted', () => {
    const [, copy] = copiedShapes(shapes, new Set(['sq', 'l'])) as [BoxShape, LineShape]

    expect(copy).toMatchObject({ x1: 50, y1: 50, y2: 50, startBind: 'sq' })
    expect('endBind' in copy).toBe(false)
    expect(copy.x2).toBeCloseTo(299.5, 6)
    // The original is untouched.
    expect(shapes[2]).toBe(bound)
  })

  it('should bind a placed copy to its box’s copy, by the new ids', () => {
    const copied = copiedShapes(shapes, new Set(['sq', 'ov', 'l']))

    expect(placeCopies(copied, ['n1', 'n2', 'n3'], 16)[2]).toEqual({ ...bound, id: 'n3', x1: 66, y1: 66, x2: 366, y2: 66, startBind: 'n1', endBind: 'n2' })
  })
})
