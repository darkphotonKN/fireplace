import { describe, expect, it } from 'vitest'
import type { Point } from './geometry'
import { grabHandle, handleAt, handleCursor, reshape, shapeHandles, type Handle } from './resize'
import type { BoxShape, LineShape, PenShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'
import { boundFixture } from '../test/boundLine'

const box: BoxShape = { id: 'b', type: 'rectangle', x: 100, y: 100, width: 100, height: 60, ...DEFAULT_STYLE, label: 'name' }
const oval: BoxShape = { ...box, id: 'o', type: 'ellipse' }
const line: LineShape = { id: 'l', type: 'line', x1: 100, y1: 300, x2: 300, y2: 300, startArrow: false, endArrow: true, ...DEFAULT_STYLE, label: 'go' }
const words: TextShape = { id: 't', type: 'text', x: 0, y: 0, text: 'hi', fontSize: 16, width: 16, height: 20, stroke: '#ffffff' }

/** `shape` with `handle` grabbed at `press` in `drawing`, then dragged to `pointer`: the reshaped shape. */
function dragged(shape: Shape, handle: Handle, press: Point, pointer: Point, shift: boolean, zoom: number, drawing: Shape[]): Shape {
  return reshape(grabHandle(shape, handle, press, drawing), pointer, shift, zoom, drawing).shape
}

describe('shapeHandles', () => {
  it('should put eight handles on a box’s highlight box, 4 px out: sides, then corners', () => {
    expect(shapeHandles(box, [])).toEqual([
      { handle: 'n', x: 150, y: 96 },
      { handle: 'e', x: 204, y: 130 },
      { handle: 's', x: 150, y: 164 },
      { handle: 'w', x: 96, y: 130 },
      { handle: 'nw', x: 96, y: 96 },
      { handle: 'ne', x: 204, y: 96 },
      { handle: 'se', x: 204, y: 164 },
      { handle: 'sw', x: 96, y: 164 },
    ])
    expect(shapeHandles(oval, [])).toEqual(shapeHandles(box, []))
  })

  it('should put a line’s three handles on its curve’s middle and its endpoints: bend, start, end', () => {
    expect(shapeHandles(line, [])).toEqual([
      { handle: 'bend', x: 200, y: 300 },
      { handle: 'start', x: 100, y: 300 },
      { handle: 'end', x: 300, y: 300 },
    ])
    // The normal of a line drawn left to right points down the canvas.
    expect(shapeHandles({ ...line, bend: -30 }, [])[0]).toEqual({ handle: 'bend', x: 200, y: 270 })
  })

  it('should give a zero-length line no bend handle, even with a bend kept', () => {
    expect(shapeHandles({ ...line, x2: 100, bend: 30 }, []).map((h) => h.handle)).toEqual(['start', 'end'])
  })

  it('should give a text no handles', () => {
    expect(shapeHandles(words, [])).toEqual([])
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
    expect(handleAt(box, point, 1, [])).toBe(want)
  })

  it('should keep the grab area 6 screen px at any zoom: 6 / zoom in drawing px', () => {
    // 60 drawing px off the corner is 6 screen px at 10%; 1.5 is 6 at 400%.
    expect(handleAt(box, { x: 264, y: 164 }, 0.1, [])).toBe('se')
    expect(handleAt(box, { x: 265, y: 164 }, 0.1, [])).toBeNull()
    expect(handleAt(box, { x: 205.5, y: 164 }, 4, [])).toBe('se')
    expect(handleAt(box, { x: 206, y: 164 }, 4, [])).toBeNull()
  })

  it('should let a corner win over an overlapping side on a tiny box', () => {
    const tiny: BoxShape = { ...box, width: 4, height: 4 }
    // n is at (102, 96), nw at (96, 96), ne at (108, 96): (100, 96) is within 6 of n and nw.
    expect(handleAt(tiny, { x: 100, y: 96 }, 1, [])).toBe('nw')
  })

  it('should find a line’s ends, the end winning on a zero-length line', () => {
    expect(handleAt(line, { x: 103, y: 297 }, 1, [])).toBe('start')
    expect(handleAt(line, { x: 300, y: 305 }, 1, [])).toBe('end')
    expect(handleAt(line, { x: 150, y: 300 }, 1, [])).toBeNull()
    expect(handleAt({ ...line, x2: 100 }, { x: 100, y: 300 }, 1, [])).toBe('end')
  })

  it('should find the bend handle at the curve’s middle, an end winning where they overlap', () => {
    expect(handleAt(line, { x: 204, y: 296 }, 1, [])).toBe('bend')
    expect(handleAt({ ...line, bend: 40 }, { x: 200, y: 340 }, 1, [])).toBe('bend')
    // A 10 px line: its middle is 5 px from each end.
    expect(handleAt({ ...line, x2: 110 }, { x: 105, y: 300 }, 1, [])).toBe('end')
  })

  it('should find none on a text', () => {
    expect(handleAt(words, { x: 0, y: 0 }, 1, [])).toBeNull()
  })
})

describe('reshape a box', () => {
  /** The box after grabbing `handle` at its own point and dragging it by (dx, dy). */
  function drag(handle: Handle, dx: number, dy: number, shift = false, shape: BoxShape = box) {
    const from = shapeHandles(shape, []).find((h) => h.handle === handle)!
    const result = dragged(shape, handle, from, { x: from.x + dx, y: from.y + dy }, shift, 1, []) as BoxShape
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

  it('should follow the pointer as far as it goes, unclamped', () => {
    expect(drag('se', 5000, 5000)).toEqual({ x: 100, y: 100, width: 5100, height: 5060 })
    expect(drag('nw', -5000, -5000)).toEqual({ x: -4900, y: -4900, width: 5100, height: 5060 })
  })

  it('should keep id, style, Label and every other field', () => {
    const from = { x: 204, y: 164 }
    expect(dragged(box, 'se', from, { x: 224, y: 174 }, false, 1, [])).toEqual({ ...box, width: 120, height: 70 })
  })

  it('should give back the shape itself when nothing changes', () => {
    const from = { x: 204, y: 164 }
    expect(dragged(box, 'se', from, from, false, 1, [])).toBe(box)
  })
})

describe('reshape a line', () => {
  it('should move only the dragged end, the other fixed, arrowheads and Label kept', () => {
    expect(dragged(line, 'end', { x: 300, y: 300 }, { x: 320, y: 250 }, false, 1, [])).toEqual({ ...line, x2: 320, y2: 250 })
    expect(dragged(line, 'start', { x: 100, y: 300 }, { x: 90, y: 310 }, false, 1, [])).toEqual({ ...line, x1: 90, y1: 310 })
  })

  it('should keep the grab offset: a press 3 px off the end moves the end by the drag', () => {
    expect(dragged(line, 'end', { x: 303, y: 300 }, { x: 313, y: 300 }, false, 1, [])).toEqual({ ...line, x2: 310 })
  })

  it('should snap to 45° around the fixed end with Shift', () => {
    const snapped = dragged(line, 'end', { x: 300, y: 300 }, { x: 300, y: 290 }, true, 1, []) as LineShape
    expect(snapped.x1).toBe(100)
    expect(snapped.y2).toBe(300)
    expect(snapped.x2).toBeCloseTo(100 + Math.hypot(200, 10))
  })

  it('should follow the pointer into negative coordinates, unclamped', () => {
    expect(dragged(line, 'end', { x: 300, y: 300 }, { x: -50, y: 900 }, false, 1, [])).toEqual({ ...line, x2: -50, y2: 900 })
  })

  it('should follow the pointer however short while dragging', () => {
    expect(dragged(line, 'end', { x: 300, y: 300 }, { x: 101, y: 300 }, false, 1, [])).toEqual({ ...line, x2: 101 })
  })

  it('should keep the bend as either end moves, with or without Shift', () => {
    const bent = { ...line, bend: 25 }
    expect(dragged(bent, 'end', { x: 300, y: 300 }, { x: 320, y: 250 }, false, 1, [])).toEqual({ ...bent, x2: 320, y2: 250 })
    expect((dragged(bent, 'start', { x: 100, y: 300 }, { x: 100, y: 290 }, true, 1, []) as LineShape).bend).toBe(25)
  })
})

describe('reshape a line by its bend handle', () => {
  // The line runs left to right along y = 300: its normal points down, +y.
  it('should bend by the pointer’s movement across the line only, along it ignored, Shift ignored', () => {
    expect(dragged(line, 'bend', { x: 200, y: 300 }, { x: 260, y: 340 }, false, 1, [])).toEqual({ ...line, bend: 40 })
    expect(dragged(line, 'bend', { x: 200, y: 300 }, { x: 140, y: 260 }, true, 1, [])).toEqual({ ...line, bend: -40 })
  })

  it('should keep the grab offset and add to the bend it started with', () => {
    const bent = { ...line, bend: 30 }
    // Pressed 3 px below the handle at (200, 330), dragged 10 px further down.
    expect(dragged(bent, 'bend', { x: 200, y: 333 }, { x: 200, y: 343 }, false, 1, [])).toEqual({ ...line, bend: 40 })
  })

  it('should snap straight within 6 screen px of the straight midpoint, dropping the bend', () => {
    const bent = { ...line, bend: 30 }
    const straight = dragged(bent, 'bend', { x: 200, y: 330 }, { x: 200, y: 306 }, false, 1, [])
    expect(straight).toEqual(line)
    expect('bend' in straight).toBe(false)
    expect(dragged(bent, 'bend', { x: 200, y: 330 }, { x: 200, y: 307 }, false, 1, [])).toEqual({ ...line, bend: 7 })
    // At 400%, 6 screen px is 1.5 drawing px.
    expect(dragged(bent, 'bend', { x: 200, y: 330 }, { x: 200, y: 302 }, false, 4, [])).toEqual({ ...line, bend: 2 })
    expect(dragged(bent, 'bend', { x: 200, y: 330 }, { x: 200, y: 301.5 }, false, 4, [])).toEqual(line)
  })

  it('should give back the line itself for a press without movement, or a straight line left straight', () => {
    const bent = { ...line, bend: 30 }
    expect(dragged(bent, 'bend', { x: 200, y: 330 }, { x: 200, y: 330 }, false, 1, [])).toBe(bent)
    expect(dragged(line, 'bend', { x: 200, y: 300 }, { x: 230, y: 304 }, false, 1, [])).toBe(line)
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
    ['bend', 'move'],
  ])('should show %s as %s', (handle, want) => {
    expect(handleCursor(handle)).toBe(want)
  })
})

describe('shapeHandles and handleAt for a bound line', () => {
  it('should put a bound end’s handle on its painted end, and the bend handle at the stored middle', () => {
    const { line, drawing } = boundFixture()
    const handles = shapeHandles(line, drawing)
    const start = handles.find((h) => h.handle === 'start')!
    expect(start.x).toBeCloseTo(101, 6)
    expect(start.y).toBeCloseTo(50, 6)
    expect(handles.find((h) => h.handle === 'end')).toEqual({ handle: 'end', x: 300, y: 50 })
    expect(handles.find((h) => h.handle === 'bend')).toEqual({ handle: 'bend', x: 175, y: 50 })
    expect(handleAt(line, { x: 102, y: 50 }, 1, drawing)).toBe('start')
    expect(handleAt(line, { x: 50, y: 50 }, 1, drawing)).toBeNull()
  })
})

describe('reshape a line end in a drawing with boxes (FS-KP5R3 R172)', () => {
  // The start is bound to the square (centre (50, 50)), painted at x = 101; the oval's centre is (300, 250).
  const { box: square, line } = boundFixture()
  const oval: BoxShape = { id: 'c', type: 'ellipse', x: 250, y: 200, width: 100, height: 100, ...DEFAULT_STYLE }
  const drawing: Shape[] = [square, oval, line]
  const paintedStart = { x: 101, y: 50 }
  const drag = (handle: Handle, from: Point, to: Point, shift = false, zoom = 1) => dragged(line, handle, from, to, shift, zoom, drawing) as LineShape

  it('should start a bound end’s drag from its painted end, freeing it beyond reach: dropped 25 px past the outline it moves by the drag', () => {
    const moved = drag('start', paintedStart, { x: 125, y: 51 })

    expect(moved.x1).toBeCloseTo(125, 6)
    expect(moved.y1).toBeCloseTo(51, 6)
    expect('startBind' in moved).toBe(false)
    expect(moved).toMatchObject({ x2: 300, y2: 50, endArrow: true })
  })

  it('should keep a bound end bound through a small slip of its handle: 1 px, or up to 24 px past the outline, commits no change', () => {
    const slip = reshape(grabHandle(line, 'start', paintedStart, drawing), { x: 102, y: 51 }, false, 1, drawing)

    expect(slip.shape).toBe(line)
    expect(slip.snap).toBe('b')
    expect(drag('start', paintedStart, { x: 124, y: 51 })).toBe(line)
  })

  it('should bind an end dropped in reach of an outline: its own box kept, another box taken', () => {
    expect(drag('start', paintedStart, { x: 60, y: 55 })).toBe(line)
    expect(drag('start', paintedStart, { x: 305, y: 240 })).toMatchObject({ x1: 300, y1: 250, startBind: 'c' })
    expect(drag('end', { x: 300, y: 50 }, { x: 305, y: 240 })).toMatchObject({ x1: 50, y1: 50, startBind: 'b', x2: 300, y2: 250, endBind: 'c' })
  })

  it('should never bind an end to the box the other end holds', () => {
    const moved = drag('end', { x: 300, y: 50 }, { x: 55, y: 50 })

    expect(moved).toMatchObject({ x2: 55, y2: 50, startBind: 'b' })
    expect('endBind' in moved).toBe(false)
  })

  it('should keep the reach 24 screen px past the outline at the view zoom: 12 drawing px at 200%', () => {
    // The oval's top is at y = 200: 12 drawing px above it is y = 188.
    const near = drag('end', { x: 300, y: 50 }, { x: 300, y: 188 }, false, 2)
    const far = drag('end', { x: 300, y: 50 }, { x: 300, y: 187 }, false, 2)

    expect(near).toMatchObject({ x2: 300, y2: 250, endBind: 'c' })
    expect(far).toMatchObject({ x2: 300, y2: 187 })
    expect('endBind' in far).toBe(false)
    expect(drag('end', { x: 300, y: 50 }, { x: 300, y: 187 }, false, 1)).toMatchObject({ x2: 300, y2: 250, endBind: 'c' })
  })

  it('should snap to 45° around the other end’s stored point, not its painted one, with Shift', () => {
    // From the stored (50, 50) the drop at (200, 110) is 22° off, so flat; from the painted (101, 50) it would be 31°.
    expect(drag('end', { x: 300, y: 50 }, { x: 200, y: 110 }, true).y2).toBe(50)
  })

  it('should change nothing for a press without movement, Shift held or not', () => {
    expect(drag('start', paintedStart, paintedStart)).toBe(line)
    expect(drag('end', { x: 300, y: 50 }, { x: 300, y: 50 }, true)).toBe(line)
  })

  it('should name the box a dragged end snaps to, only once it has moved and while in reach', () => {
    const snap = (handle: Handle, from: Point, to: Point) => reshape(grabHandle(line, handle, from, drawing), to, false, 1, drawing).snap

    expect(snap('end', { x: 300, y: 50 }, { x: 305, y: 240 })).toBe('c')
    expect(snap('start', paintedStart, { x: 60, y: 55 })).toBe('b')
    expect(snap('start', paintedStart, paintedStart)).toBeUndefined()
    expect(snap('end', { x: 300, y: 50 }, { x: 300, y: 150 })).toBeUndefined()
    expect(snap('bend', { x: 175, y: 50 }, { x: 300, y: 240 })).toBeUndefined()
  })

  it('should keep both binds when the bend handle is dragged', () => {
    const both: LineShape = { ...line, x2: 300, y2: 250, endBind: 'c' }

    const bent = dragged(both, 'bend', { x: 175, y: 150 }, { x: 200, y: 125 }, false, 1, [square, oval, both]) as LineShape

    expect(bent.bend).toBeDefined()
    expect(bent).toMatchObject({ startBind: 'b', endBind: 'c' })
  })
})

describe('a Pen stroke’s handles (FS-KP5R3 R193)', () => {
  const stroke: PenShape = { id: 'p', type: 'pen', points: [100, 100, 150, 120, 200, 200], stroke: '#2B211C', strokeWidth: 2 }
  const pull = (shape: PenShape, handle: Handle, by: Point, shift = false) =>
    dragged(shape, handle, { x: 0, y: 0 }, by, shift, 1, [shape])
  const points = (shape: Shape) => (shape.type === 'pen' ? shape.points : null)

  it('should put four corner handles on its highlight box, and no side handles', () => {
    expect(shapeHandles(stroke, [stroke])).toEqual([
      { handle: 'nw', x: 96, y: 96 },
      { handle: 'ne', x: 204, y: 96 },
      { handle: 'se', x: 204, y: 204 },
      { handle: 'sw', x: 96, y: 204 },
    ])
  })

  it('should scale every point from the fixed corner, width and everything else kept', () => {
    expect(pull(stroke, 'se', { x: 100, y: 100 })).toEqual({ ...stroke, points: [100, 100, 200, 140, 300, 300] })
    // From the north-west the south-east corner stays.
    expect(points(pull(stroke, 'nw', { x: -100, y: -100 }))).toEqual([0, 0, 100, 40, 200, 200])
  })

  it('should keep proportions with Shift, the larger scale on both axes', () => {
    expect(points(pull(stroke, 'se', { x: 100, y: 0 }, true))).toEqual([100, 100, 200, 140, 300, 300])
    expect(points(pull(stroke, 'se', { x: 100, y: -50 }, true))).toEqual([100, 100, 200, 140, 300, 300])
    // Mirrored along x, the larger scale's size on both axes, each keeping its own direction.
    expect(points(pull(stroke, 'se', { x: -300, y: 0 }, true))).toEqual([100, 100, 0, 140, -100, 300])
  })

  it('should take Shift’s scale only from an axis at least 4 px across, so a thin axis never blows the stroke up', () => {
    const thin: PenShape = { ...stroke, points: [0, 0, 100, 0.1] }

    expect(points(pull(thin, 'se', { x: 1, y: 0 }, true))).toEqual([0, 0, 101, 0.1])
    // Doubling the 0.1 px axis doesn't double the 100 px one: only the wide axis leads.
    expect(points(pull(thin, 'se', { x: 1, y: 0.1 }, true))).toEqual([0, 0, 101, 0.1])

    // A tiny stroke with no axis 4 px across: the wider axis leads, not the 0.1 px one.
    const tiny: PenShape = { ...stroke, points: [0, 0, 3, 0.1] }
    expect(points(pull(tiny, 'se', { x: 0.3, y: 0.1 }, true))).toEqual([0, 0, 3.3, 0.1])
    // Squeezed with Shift, the shared scale stops where the thin axis would go under its own extent.
    expect(points(pull(thin, 'se', { x: -96, y: 0 }, true))).toEqual([0, 0, 100, 0.1])
  })

  it('should mirror the stroke when dragged past the fixed corner', () => {
    expect(points(pull(stroke, 'se', { x: -200, y: 0 }))).toEqual([100, 100, 50, 120, 0, 200])
    // From the north-west, past the fixed south-east corner.
    expect(points(pull(stroke, 'nw', { x: 300, y: 0 }))).toEqual([400, 100, 300, 120, 200, 200])
  })

  it('should never scale an axis under 4 px, and round every point to 0.1', () => {
    expect(points(pull(stroke, 'se', { x: -99, y: 0 }))).toEqual([100, 100, 102, 120, 104, 200])
    const fine: PenShape = { ...stroke, points: [0, 0, 10, 10, 30, 30] }
    expect(points(pull(fine, 'se', { x: -10, y: -10 }))).toEqual([0, 0, 6.7, 6.7, 20, 20])
  })

  it('should never scale a nearly flat axis up to 4 px: its floor is its own extent when smaller', () => {
    const flat: PenShape = { ...stroke, points: [0, 0, 50, 1, 100, 0] }

    expect(points(pull(flat, 'se', { x: 100, y: 0 }))).toEqual([0, 0, 100, 1, 200, 0])
    // Squeezed towards the fixed edge, it stops at its own extent, not under it.
    expect(points(pull(flat, 'se', { x: 100, y: -0.5 }))).toEqual([0, 0, 100, 1, 200, 0])
  })

  it('should scale a horizontal stroke along x only, Shift or not', () => {
    const flat: PenShape = { ...stroke, points: [0, 0, 50, 0, 100, 0] }

    expect(points(pull(flat, 'se', { x: 100, y: 50 }))).toEqual([0, 0, 100, 0, 200, 0])
    expect(points(pull(flat, 'se', { x: 100, y: 50 }, true))).toEqual([0, 0, 100, 0, 200, 0])
  })

  it('should give back the stroke itself for a dot, or a press without movement', () => {
    const dot: PenShape = { ...stroke, points: [10, 10] }

    expect(pull(dot, 'se', { x: 30, y: 30 }, true)).toBe(dot)
    expect(pull(stroke, 'se', { x: 0, y: 0 })).toBe(stroke)
  })

  it('should give back a stroke stored off the 0.1 grid itself when a drag moves no point once rounded', () => {
    const offGrid: PenShape = { ...stroke, points: [0, 0, 50.04, 50.04, 100.03, 100.03] }

    expect(pull(offGrid, 'se', { x: 0.01, y: 0.01 })).toBe(offGrid)
  })
})
