import { describe, expect, it } from 'vitest'
import type { Point } from './geometry'
import { handleAt, handleCursor, reshape, shapeHandles, type Handle } from './resize'
import type { BoxShape, LineShape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'

const box: BoxShape = { id: 'b', type: 'rectangle', x: 100, y: 100, width: 100, height: 60, ...DEFAULT_STYLE, label: 'name' }
const oval: BoxShape = { ...box, id: 'o', type: 'ellipse' }
const line: LineShape = { id: 'l', type: 'line', x1: 100, y1: 300, x2: 300, y2: 300, startArrow: false, endArrow: true, ...DEFAULT_STYLE, label: 'go' }
const words: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ffffff' }
const canvas = { width: 1000, height: 800 }

describe('shapeHandles', () => {
  it('should put eight handles on a box’s highlight box, 4 px out: sides, then corners', () => {
    expect(shapeHandles(box)).toEqual([
      { handle: 'n', x: 150, y: 96 },
      { handle: 'e', x: 204, y: 130 },
      { handle: 's', x: 150, y: 164 },
      { handle: 'w', x: 96, y: 130 },
      { handle: 'nw', x: 96, y: 96 },
      { handle: 'ne', x: 204, y: 96 },
      { handle: 'se', x: 204, y: 164 },
      { handle: 'sw', x: 96, y: 164 },
    ])
    expect(shapeHandles(oval)).toEqual(shapeHandles(box))
  })

  it('should put a line’s two handles on its endpoints, start then end', () => {
    expect(shapeHandles(line)).toEqual([
      { handle: 'start', x: 100, y: 300 },
      { handle: 'end', x: 300, y: 300 },
    ])
  })

  it('should give a text no handles', () => {
    expect(shapeHandles(words)).toEqual([])
  })
})

describe('handleAt', () => {
  it.each<[string, Point, Handle | null]>([
    ['a corner’s centre', { x: 204, y: 164 }, 'se'],
    ['6 px off a corner on both axes', { x: 210, y: 170 }, 'se'],
    ['7 px off a corner', { x: 211, y: 164 }, null],
    ['a side’s handle', { x: 150, y: 96 }, 'n'],
    ['the middle of the shape', { x: 150, y: 130 }, null],
  ])('should find %s on a box', (_, point, want) => {
    expect(handleAt(box, point)).toBe(want)
  })

  it('should let a corner win over an overlapping side on a tiny box', () => {
    const tiny: BoxShape = { ...box, width: 4, height: 4 }
    // n is at (102, 96), nw at (96, 96), ne at (108, 96): (100, 96) is within 6 of n and nw.
    expect(handleAt(tiny, { x: 100, y: 96 })).toBe('nw')
  })

  it('should find a line’s ends, the end winning on a zero-length line', () => {
    expect(handleAt(line, { x: 103, y: 297 })).toBe('start')
    expect(handleAt(line, { x: 300, y: 305 })).toBe('end')
    expect(handleAt(line, { x: 200, y: 300 })).toBeNull()
    expect(handleAt({ ...line, x2: 100 }, { x: 100, y: 300 })).toBe('end')
  })

  it('should find none on a text', () => {
    expect(handleAt(words, { x: 0, y: 0 })).toBeNull()
  })
})

describe('reshape a box', () => {
  /** The box after grabbing `handle` at its own point and dragging it by (dx, dy). */
  function drag(handle: Handle, dx: number, dy: number, shift = false, shape: BoxShape = box) {
    const from = shapeHandles(shape).find((h) => h.handle === handle)!
    const result = reshape(shape, handle, from, { x: from.x + dx, y: from.y + dy }, canvas, shift) as BoxShape
    return { x: result.x, y: result.y, width: result.width, height: result.height }
  }

  it.each<[Handle, number, number, { x: number; y: number; width: number; height: number }]>([
    ['se', 20, 10, { x: 100, y: 100, width: 120, height: 70 }],
    ['nw', 20, 10, { x: 120, y: 110, width: 80, height: 50 }],
    ['ne', -30, -20, { x: 100, y: 80, width: 70, height: 80 }],
    ['sw', -10, 40, { x: 90, y: 100, width: 110, height: 100 }],
    ['e', 50, 99, { x: 100, y: 100, width: 150, height: 60 }],
    ['w', -50, 99, { x: 50, y: 100, width: 150, height: 60 }],
    ['n', 99, -20, { x: 100, y: 80, width: 100, height: 80 }],
    ['s', 99, -20, { x: 100, y: 100, width: 100, height: 40 }],
  ])('should move only what %s controls, the opposite side fixed', (handle, dx, dy, want) => {
    expect(drag(handle, dx, dy)).toEqual(want)
  })

  it('should flip past the fixed side', () => {
    expect(drag('e', -150, 0)).toEqual({ x: 50, y: 100, width: 50, height: 60 })
    expect(drag('se', -150, -100)).toEqual({ x: 50, y: 60, width: 50, height: 40 })
  })

  it('should never go below 4 px, stopping on the pointer’s side', () => {
    expect(drag('e', -99, 0)).toEqual({ x: 100, y: 100, width: 4, height: 60 })
    expect(drag('e', -101, 0)).toEqual({ x: 96, y: 100, width: 4, height: 60 })
    expect(drag('e', -100, 0)).toEqual({ x: 100, y: 100, width: 4, height: 60 })
    expect(drag('nw', 100, 60)).toEqual({ x: 196, y: 156, width: 4, height: 4 })
  })

  it('should square a corner drag with Shift, the larger span winning, and ignore Shift on a side', () => {
    expect(drag('se', 20, 0, true)).toEqual({ x: 100, y: 100, width: 120, height: 120 })
    expect(drag('nw', 0, 0, true)).toEqual({ x: 100, y: 60, width: 100, height: 100 })
    expect(drag('e', 20, 0, true)).toEqual({ x: 100, y: 100, width: 120, height: 60 })
  })

  it('should clamp the pointer to the canvas, the corner keeping its offset from the grab', () => {
    // Grabbed at the handle, 4 px outside the corner: the pointer stops at (1000, 800), the corner 4 px short.
    expect(drag('se', 5000, 5000)).toEqual({ x: 100, y: 100, width: 896, height: 696 })
  })

  it('should keep id, style, Label and every other field', () => {
    const from = { x: 204, y: 164 }
    expect(reshape(box, 'se', from, { x: 224, y: 174 }, canvas, false)).toEqual({ ...box, width: 120, height: 70 })
  })

  it('should give back the shape itself when nothing changes', () => {
    const from = { x: 204, y: 164 }
    expect(reshape(box, 'se', from, from, canvas, false)).toBe(box)
  })
})

describe('reshape a line', () => {
  it('should move only the dragged end, the other fixed, arrowheads and Label kept', () => {
    expect(reshape(line, 'end', { x: 300, y: 300 }, { x: 320, y: 250 }, canvas, false)).toEqual({ ...line, x2: 320, y2: 250 })
    expect(reshape(line, 'start', { x: 100, y: 300 }, { x: 90, y: 310 }, canvas, false)).toEqual({ ...line, x1: 90, y1: 310 })
  })

  it('should keep the grab offset: a press 3 px off the end moves the end by the drag', () => {
    expect(reshape(line, 'end', { x: 303, y: 300 }, { x: 313, y: 300 }, canvas, false)).toEqual({ ...line, x2: 310 })
  })

  it('should snap to 45° around the fixed end with Shift', () => {
    const snapped = reshape(line, 'end', { x: 300, y: 300 }, { x: 300, y: 290 }, canvas, true) as LineShape
    expect(snapped.x1).toBe(100)
    expect(snapped.y2).toBe(300)
    expect(snapped.x2).toBeCloseTo(100 + Math.hypot(200, 10))
  })

  it('should clamp the pointer to the canvas', () => {
    expect(reshape(line, 'end', { x: 300, y: 300 }, { x: -50, y: 900 }, canvas, false)).toEqual({ ...line, x2: 0, y2: 800 })
  })

  it('should follow the pointer however short while dragging', () => {
    expect(reshape(line, 'end', { x: 300, y: 300 }, { x: 101, y: 300 }, canvas, false)).toEqual({ ...line, x2: 101 })
  })
})

describe('handleCursor', () => {
  it.each<[Handle, string]>([
    ['nw', 'nwse-resize'],
    ['se', 'nwse-resize'],
    ['ne', 'nesw-resize'],
    ['sw', 'nesw-resize'],
    ['n', 'ns-resize'],
    ['s', 'ns-resize'],
    ['e', 'ew-resize'],
    ['w', 'ew-resize'],
    ['start', 'move'],
    ['end', 'move'],
  ])('should show %s as %s', (handle, want) => {
    expect(handleCursor(handle)).toBe(want)
  })
})
