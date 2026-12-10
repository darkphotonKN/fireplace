import { describe, expect, it } from 'vitest'
import type { BoxShape, LineShape, Shape, TextShape } from './shape'
import { copiedShapes, PASTE_STEP, placeCopies } from './paste'

const box: BoxShape = { id: 'b', type: 'ellipse', x: 10, y: 20, width: 30, height: 40, stroke: '#e03131', fill: '#ffc9c9', strokeWidth: 4, fontSize: 24 }
const arrow: LineShape = {
  id: 'l', type: 'line', x1: 0, y1: 0, x2: 50, y2: 60, startArrow: true, endArrow: true, stroke: '#1971c2', strokeWidth: 1, fontSize: 24,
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
  const canvas = { width: 800, height: 600 }

  it('should step 16 px by default', () => {
    expect(PASTE_STEP).toBe(16)
  })

  it('should give each copy its new id, in order, and move every shape by the same offset', () => {
    const placed = placeCopies(drawing, ['n1', 'n2', 'n3', 'n4'], 32, canvas)

    expect(placed).toEqual([
      { ...box, id: 'n1', x: 42, y: 52 },
      { ...arrow, id: 'n2', x1: 32, y1: 32, x2: 82, y2: 92 },
      { ...dot, id: 'n3', x1: 37, y1: 37, x2: 37, y2: 37 },
      // The measured box is kept, never re-measured.
      { ...text, id: 'n4', x: 132, y: 232 },
    ])
  })

  it('should never change its inputs', () => {
    const shapes = [{ ...box }]

    placeCopies(shapes, ['n'], 16, canvas)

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
    { name: 'well inside the canvas', from: { x: 100, y: 100 }, offset: 16, want: { x: 116, y: 116 } },
    { name: 'near the right edge', from: { x: 790, y: 100 }, offset: 16, want: { x: 800, y: 116 } },
    { name: 'near the bottom edge', from: { x: 100, y: 590 }, offset: 32, want: { x: 132, y: 600 } },
    { name: 'near the bottom-right corner', from: { x: 795, y: 595 }, offset: 16, want: { x: 800, y: 600 } },
    { name: 'already past the right edge', from: { x: 900, y: 100 }, offset: 16, want: { x: 800, y: 116 } },
    { name: 'partly off the top-left', from: { x: -50, y: -30 }, offset: 16, want: { x: 0, y: 0 } },
    { name: 'off the left only', from: { x: -50, y: 100 }, offset: 16, want: { x: 0, y: 116 } },
  ])('should clamp the group’s top-left to the canvas, keeping its layout, $name', ({ from, offset, want }) => {
    expect(placeCopies(group(from.x, from.y), ['n1', 'n2'], offset, canvas)).toEqual(placedAt(want.x, want.y))
  })

  it('should stack repeated pastes at the edge on the clamped spot', () => {
    const shapes = group(790, 590)

    expect(placeCopies(shapes, ['n1', 'n2'], 32, canvas)).toEqual(placedAt(800, 600))
    expect(placeCopies(shapes, ['n1', 'n2'], 48, canvas)).toEqual(placedAt(800, 600))
  })

  it('should move text x/y and both line endpoints by the clamped displacement, like a box', () => {
    const shapes: Shape[] = [
      { ...text, x: 700, y: 500 },
      { ...arrow, x1: 760, y1: 560, x2: 720, y2: 590 },
    ]

    // Top-left (700, 500) + 160 clamps to (800, 600): a displacement of (100, 100).
    expect(placeCopies(shapes, ['n1', 'n2'], 160, canvas)).toEqual([
      { ...text, id: 'n1', x: 800, y: 600 },
      { ...arrow, id: 'n2', x1: 860, y1: 660, x2: 820, y2: 690 },
    ])
  })

  it('should anchor on the union of bounds, so a line’s endpoint can set the corner', () => {
    const shapes: Shape[] = [
      { ...box, x: 790, y: 10 },
      { ...arrow, x1: 850, y1: 40, x2: 780, y2: 100 },
    ]

    // Top-left (780, 10) + 32 clamps x to 800: the displacement is (20, 32).
    expect(placeCopies(shapes, ['n1', 'n2'], 32, canvas)).toEqual([
      { ...box, id: 'n1', x: 810, y: 42 },
      { ...arrow, id: 'n2', x1: 870, y1: 72, x2: 800, y2: 132 },
    ])
  })

  it('should return fresh copies even when the clamp leaves no displacement', () => {
    const shapes: Shape[] = [{ ...box, x: 800, y: 600 }]

    const [placed] = placeCopies(shapes, ['n'], 16, canvas)

    expect(placed).toEqual({ ...box, id: 'n', x: 800, y: 600 })
    expect(placed).not.toBe(shapes[0])
  })
})
