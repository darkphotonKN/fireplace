import { describe, expect, it } from 'vitest'
import { BIND_REACH, bindTarget, boxCentre, loosened, reaimed, seenBounds, trimmedPiece } from './bind'
import { curvePoint } from './curve'
import type { Point } from './geometry'
import type { BoxShape, Drawing, LineShape, PenShape, Shape, TextShape } from './shape'
import { DEFAULT_STYLE } from './style'

/** A 100×100 rectangle at the origin, stroke width 2: centre (50, 50), grown outline 1 px out. */
const square: BoxShape = { id: 'sq', type: 'rectangle', x: 0, y: 0, width: 100, height: 100, ...DEFAULT_STYLE, strokeWidth: 2 }
/** A 100×50 ellipse centred at (350, 50), stroke width 4: radii 50 and 25, grown to 52 and 27. */
const oval: BoxShape = { id: 'ov', type: 'ellipse', x: 300, y: 25, width: 100, height: 50, ...DEFAULT_STYLE, strokeWidth: 4 }
const note: TextShape = { id: 'tx', type: 'text', x: 0, y: 0, text: 'hi', width: 100, height: 100, fontSize: 16, stroke: '#000000' }

function line(fields: Partial<LineShape>): LineShape {
  return { id: 'ln', type: 'line', x1: 50, y1: 50, x2: 350, y2: 50, startArrow: false, endArrow: true, ...DEFAULT_STYLE, ...fields }
}

describe('bindTarget', () => {
  it('should reach 24 screen px', () => {
    expect(BIND_REACH).toBe(24)
  })

  it.each([
    { name: 'on the centre', point: { x: 50, y: 50 }, zoom: 1, want: 'sq' },
    { name: 'inside, near a corner', point: { x: 95, y: 5 }, zoom: 1, want: 'sq' },
    { name: '23 px outside the outline', point: { x: 123, y: 50 }, zoom: 1, want: 'sq' },
    { name: 'exactly 24 px outside the outline', point: { x: 50, y: 124 }, zoom: 1, want: 'sq' },
    { name: '24 px outside a corner on both axes', point: { x: -24, y: -24 }, zoom: 1, want: 'sq' },
    { name: '25 px outside the outline', point: { x: 125, y: 50 }, zoom: 1, want: null },
    { name: '30 px outside the outline', point: { x: 50, y: -30 }, zoom: 1, want: null },
    { name: '12 drawing px outside at 200%', point: { x: 112, y: 50 }, zoom: 2, want: 'sq' },
    { name: '13 drawing px outside at 200%', point: { x: 113, y: 50 }, zoom: 2, want: null },
  ])('should find a rectangle whose outline is in reach: $name', ({ point, zoom, want }) => {
    expect(bindTarget([square], point, zoom)?.id ?? null).toBe(want)
  })

  // The oval's radii 50 and 25 grown by the reach: 74 and 49 at 100%, 62 and 37 at 200%.
  it.each([
    { name: 'on the centre', point: { x: 350, y: 50 }, zoom: 1, want: 'ov' },
    { name: 'inside, near its right end', point: { x: 398, y: 50 }, zoom: 1, want: 'ov' },
    { name: 'exactly 24 px right of its outline', point: { x: 424, y: 50 }, zoom: 1, want: 'ov' },
    { name: 'exactly 24 px above its outline', point: { x: 350, y: 1 }, zoom: 1, want: 'ov' },
    { name: '25 px right of its outline', point: { x: 425, y: 50 }, zoom: 1, want: null },
    { name: '25 px above its outline', point: { x: 350, y: 0 }, zoom: 1, want: null },
    // (60/74)² + (40/49)² ≈ 1.32: inside the grown bounding box, outside the grown ellipse.
    { name: 'off its grown outline, inside its grown bounding box', point: { x: 410, y: 90 }, zoom: 1, want: null },
    { name: '12 drawing px right of its outline at 200%', point: { x: 412, y: 50 }, zoom: 2, want: 'ov' },
    { name: '13 drawing px right of its outline at 200%', point: { x: 413, y: 50 }, zoom: 2, want: null },
  ])('should find an ellipse whose outline is in reach: $name', ({ point, zoom, want }) => {
    expect(bindTarget([oval], point, zoom)?.id ?? null).toBe(want)
  })

  it('should never take a text, a line or a Pen stroke (FS-KP5R3 R195)', () => {
    const across = line({ id: 'other', x1: 0, y1: 50, x2: 100, y2: 50 })
    const scribble: PenShape = { id: 'pn', type: 'pen', points: [0, 0, 100, 100, 0, 100], stroke: '#000000', strokeWidth: 4 }
    expect(bindTarget([note, across, scribble], { x: 50, y: 50 }, 1)).toBeNull()
  })

  it('should take the nearest centre, and on a tie the topmost', () => {
    const left: BoxShape = { ...square, id: 'left' }
    const right: BoxShape = { ...square, id: 'right', x: 20 }
    expect(bindTarget([left, right], { x: 58, y: 50 }, 1)?.id).toBe('left')
    expect(bindTarget([left, right], { x: 62, y: 50 }, 1)?.id).toBe('right')
    expect(bindTarget([right, left], { x: 60, y: 50 }, 1)?.id).toBe('left')
    expect(bindTarget([left, right], { x: 60, y: 50 }, 1)?.id).toBe('right')
  })

  it('should skip the box the other end holds, passing to the next in reach', () => {
    const right: BoxShape = { ...square, id: 'right', x: 20 }
    expect(bindTarget([square, right], { x: 52, y: 50 }, 1, 'sq')?.id).toBe('right')
    expect(bindTarget([square], { x: 52, y: 50 }, 1, 'sq')).toBeNull()
  })
})

describe('boxCentre', () => {
  it('should be the middle of the box', () => {
    expect(boxCentre(oval)).toEqual({ x: 350, y: 50 })
  })
})

describe('trimmedPiece', () => {
  const both = line({ startBind: 'sq', endBind: 'ov' })

  it('should stop a straight line at each box’s outline grown by half its stroke width', () => {
    const piece = trimmedPiece(both, [square, oval, both])!
    expect(piece.start.x).toBeCloseTo(101, 6)
    expect(piece.start.y).toBeCloseTo(50, 6)
    expect(piece.end.x).toBeCloseTo(298, 6)
    expect(piece.end.y).toBeCloseTo(50, 6)
  })

  it('should trim only the bound end', () => {
    const one = line({ startBind: 'sq' })
    const piece = trimmedPiece(one, [square, oval, one])!
    expect(piece.start.x).toBeCloseTo(101, 6)
    expect(piece.end).toEqual({ x: 350, y: 50 })
  })

  it('should stop a bent line where it first leaves the grown outline, along the curve', () => {
    const bent = line({ startBind: 'sq', endBind: 'ov', bend: -80 })
    const piece = trimmedPiece(bent, [square, oval, bent])!
    // The start lies on the square's grown edge (top, at y = −1, or right, at x = 101).
    const onSquare = Math.abs(piece.start.y + 1) < 1e-6 || Math.abs(piece.start.x - 101) < 1e-6
    expect(onSquare).toBe(true)
    // The end lies on the oval's grown ellipse.
    const e = piece.end
    expect(((e.x - 350) / 52) ** 2 + ((e.y - 50) / 27) ** 2).toBeCloseTo(1, 6)
    // The piece's start is on the stored curve: the trim cuts it, never reshapes it.
    const along = (p: Point) => Math.min(...Array.from({ length: 2001 }, (_, i) => {
      const q = curvePoint(bent, i / 2000)
      return Math.hypot(q.x - p.x, q.y - p.y)
    }))
    expect(along(piece.start)).toBeLessThan(0.5)
  })

  it('should trim a Rounder rectangle at its box, corners ignored', () => {
    const rounder: BoxShape = { ...square, corners: 'rounder' }
    const diagonal = line({ startBind: 'sq', x2: 300, y2: 300 })
    const piece = trimmedPiece(diagonal, [rounder, diagonal])!
    expect(piece.start.x).toBeCloseTo(101, 6)
    expect(piece.start.y).toBeCloseTo(101, 6)
  })

  it('should be null for a line with nothing to trim: free, or bound to no box', () => {
    const free = line({})
    expect(trimmedPiece(free, [square, oval, free])).toBeNull()
    const toText = line({ startBind: 'tx' })
    expect(trimmedPiece(toText, [note, toText])).toBeNull()
    const toNothing = line({ startBind: 'gone' })
    expect(trimmedPiece(toNothing, [toNothing])).toBeNull()
  })

  it('should not trim an end whose stored point is outside its box', () => {
    const outside = line({ x1: 200, y1: 200, startBind: 'sq' })
    expect(trimmedPiece(outside, [square, outside])).toBeNull()
  })

  it('should paint untrimmed when the two trims meet or cross', () => {
    // Two big overlapping boxes whose centres are inside each other.
    const a: BoxShape = { ...square, id: 'a', x: 0, y: 0, width: 200, height: 200 }
    const b: BoxShape = { ...square, id: 'b', x: 50, y: 0, width: 200, height: 200 }
    const crossing = line({ x1: 100, y1: 100, x2: 150, y2: 100, startBind: 'a', endBind: 'b' })
    expect(trimmedPiece(crossing, [a, b, crossing])).toBeNull()
  })
})

describe('seenBounds', () => {
  it('should box a bound line’s painted piece, and any other shape as stored', () => {
    const bound = line({ startBind: 'sq' })
    const drawing: Drawing = [square, bound]
    const box = seenBounds(bound, drawing)
    expect(box.x).toBeCloseTo(101, 6)
    expect(box.width).toBeCloseTo(249, 6)
    expect(box.height).toBeCloseTo(0, 6)
    expect(seenBounds(square, drawing)).toEqual({ x: 0, y: 0, width: 100, height: 100 })
    expect(seenBounds(line({}), drawing)).toEqual({ x: 50, y: 50, width: 300, height: 0 })
  })
})

describe('reaimed (R176)', () => {
  const bound = line({ startBind: 'sq', endBind: 'ov', bend: 30 })
  const drawing: Drawing = [square, oval, bound]

  it('should re-aim every end bound to a moved box at its new centre, for a line left out of the move, keeping the bend', () => {
    const movedSquare = { ...square, x: 100, y: 40 }

    expect(reaimed(drawing, [movedSquare])).toEqual([movedSquare, { ...bound, x1: 150, y1: 90 }])
  })

  it('should keep a line moved with its box on the box’s centre, re-aiming one stored off it', () => {
    const offCentre = { ...bound, x1: 60, y1: 70 }
    const movedSquare = { ...square, x: 10 }
    const movedLine = { ...offCentre, x1: 70, x2: 360 }

    expect(reaimed([square, oval, offCentre], [movedSquare, movedLine])).toEqual([movedSquare, { ...movedLine, x1: 60, y1: 50 }])
  })

  it('should leave a zero-length line with its binds and bend when two boxes come to share a centre', () => {
    const onOval = { ...square, x: 300 }

    expect(reaimed(drawing, [onOval])[1]).toEqual({ ...bound, x1: 350, y1: 50 })
  })

  it('should return `moved` itself when no end is bound to a moved box', () => {
    const free = line({})
    const moved = [{ ...square, x: 5 }]

    expect(reaimed([square, free], moved)).toBe(moved)
    expect(reaimed(drawing, [note])).toEqual([note])
  })
})

describe('loosened (R177, R180)', () => {
  const bound = line({ startBind: 'sq', endBind: 'ov' })
  const drawing: Drawing = [square, oval, bound]

  /** `actual` is `want` with its ends to within float error. */
  function expectLine(actual: Shape, want: LineShape) {
    const ends = (shape: Shape) => (shape.type === 'line' ? [shape.x1, shape.y1, shape.x2, shape.y2] : [])
    expect({ ...actual, x1: 0, y1: 0, x2: 0, y2: 0 }).toEqual({ ...want, x1: 0, y1: 0, x2: 0, y2: 0 })
    ends(actual).forEach((value, i) => expect(value).toBeCloseTo(ends(want)[i], 6))
  }

  it('should free each end whose box is left out where it is painted, keeping an end whose box is among them', () => {
    expectLine(loosened(drawing, [square, bound])[1], line({ startBind: 'sq', x2: 298 }))
    expectLine(loosened(drawing, [bound])[0], line({ x1: 101, x2: 298 }))
  })


  it('should drop a bind naming no box where the end is stored', () => {
    expect(loosened([oval, bound], [bound])).toEqual([line({ x2: 298 })])
  })

  it('should return `members` itself when nothing comes loose', () => {
    const members = [square, oval, bound]
    const free = [line({})]

    expect(loosened(drawing, members)).toBe(members)
    expect(loosened(drawing, free)).toBe(free)
  })
})
