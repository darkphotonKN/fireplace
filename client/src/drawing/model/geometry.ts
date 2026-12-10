/** Pure geometry in CSS pixels relative to the canvas's top-left. */

export interface Point {
  x: number
  y: number
}

/** An axis-aligned box: `x`,`y` is the top-left; `width` and `height` are never negative. */
export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** The canvas extent, in CSS px, that a move or Marquee clamps the pointer to. */
export interface CanvasExtent {
  width: number
  height: number
}

/** Smallest width and height, in CSS px, a drawn shape may have. */
export const MIN_SHAPE_SIZE = 4

/** The box spanned by a drag from `start` to `current`, in any direction. */
export function normalizeBox(start: Point, current: Point): Box {
  return {
    x: Math.min(start.x, current.x),
    y: Math.min(start.y, current.y),
    width: Math.abs(current.x - start.x),
    height: Math.abs(current.y - start.y),
  }
}

/**
 * The square spanned by a Shift-constrained drag: side = max(|dx|, |dy|), growing from
 * `start` in the drag's direction on each axis; an axis with a 0 delta grows positive.
 */
export function constrainedBox(start: Point, current: Point): Box {
  const dx = current.x - start.x
  const dy = current.y - start.y
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  return {
    x: dx < 0 ? start.x - side : start.x,
    y: dy < 0 ? start.y - side : start.y,
    width: side,
    height: side,
  }
}

/** True iff the distance from `start` to `end` reaches MIN_SHAPE_SIZE: a line's minimum. */
export function meetsMinimumLength(start: Point, end: Point): boolean {
  return Math.hypot(end.x - start.x, end.y - start.y) >= MIN_SHAPE_SIZE
}

/** The angle between snap steps: Shift snaps a line to 45°. */
const SNAP_STEP = Math.PI / 4

/**
 * Unit vectors of the 8 snap rays, step 0 = 0° (right), counting toward +y (down the canvas).
 * Listed exactly so horizontal and vertical snaps land exactly on the axis.
 */
const SNAP_RAYS: readonly Point[] = [
  { x: 1, y: 0 },
  { x: Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: 0, y: 1 },
  { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
  { x: -1, y: 0 },
  { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
  { x: 0, y: -1 },
  { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
]

/**
 * The Shift-snapped end of a line from `start`: `end` rotated onto the nearest
 * 45° ray, keeping its distance from `start`. The step is `round(angle / 45°)`, so an exact 22.5° tie
 * goes where `Math.round` sends it; zero distance gives the start point.
 */
export function snapLineEnd(start: Point, end: Point): Point {
  const dx = end.x - start.x
  const dy = end.y - start.y
  const distance = Math.hypot(dx, dy)
  if (distance === 0) return { x: start.x, y: start.y }
  const step = Math.round(Math.atan2(dy, dx) / SNAP_STEP)
  const ray = SNAP_RAYS[((step % 8) + 8) % 8]
  return { x: start.x + distance * ray.x, y: start.y + distance * ray.y }
}

/** True iff both width and height reach MIN_SHAPE_SIZE. */
export function meetsMinimum(box: Box): boolean {
  return box.width >= MIN_SHAPE_SIZE && box.height >= MIN_SHAPE_SIZE
}

/** `point` clamped to `[0, width] × [0, height]`, as a move or Marquee pointer is. */
export function clampToCanvas(point: Point, canvas: CanvasExtent): Point {
  return { x: clamp(point.x, 0, canvas.width), y: clamp(point.y, 0, canvas.height) }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
