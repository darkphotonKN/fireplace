import { isZeroLength } from './bounds'
import { curveMiddle, lineNormal } from './curve'
import { MIN_SHAPE_SIZE, snapLineEnd, type Point } from './geometry'
import { selectionBox } from './selection'
import type { BoxShape, LineShape, Shape } from './shape'

/**
 * Resizing a box, dragging a line's ends and bending a line by their handles. Pure: the editor holds
 * the gesture, the painter paints `shapeHandles`, and both read the same handle places.
 */

/** A box's handles: its corners and side midpoints, by compass point. */
export type BoxHandle = 'n' | 'e' | 's' | 'w' | 'nw' | 'ne' | 'se' | 'sw'

/** A line's handles: one on each endpoint, and the bend handle at its curve's middle. */
export type LineHandle = 'start' | 'end' | 'bend'

export type Handle = BoxHandle | LineHandle

/** A handle and the point it is centred on. */
export interface HandlePoint {
  handle: Handle
  x: number
  y: number
}

/** A handle's painted side, in screen px at every zoom (FS-KP5R3 R85). A tunable. */
export const HANDLE_SIZE = 8

/** How far from a handle's centre, on each axis, a press still grabs it, in screen px. A tunable. */
export const HANDLE_HIT = 6

/**
 * How near straight, in screen px, a bend drag snaps straight and drops the bend (FS-KP5R3 R100).
 * A tunable.
 */
export const BEND_SNAP = 6

/**
 * Where each box handle sits, as a fraction of the highlight box (0 = left/top, 1 = right/bottom),
 * sides before corners: on a tiny box, where they overlap, the corner (listed later) wins.
 */
const BOX_HANDLES: readonly { handle: BoxHandle; fx: number; fy: number }[] = [
  { handle: 'n', fx: 0.5, fy: 0 },
  { handle: 'e', fx: 1, fy: 0.5 },
  { handle: 's', fx: 0.5, fy: 1 },
  { handle: 'w', fx: 0, fy: 0.5 },
  { handle: 'nw', fx: 0, fy: 0 },
  { handle: 'ne', fx: 1, fy: 0 },
  { handle: 'se', fx: 1, fy: 1 },
  { handle: 'sw', fx: 0, fy: 1 },
]

/**
 * The handles `shape` shows when it is the lone Selection: a box's eight on its selection
 * highlight box; a line's bend handle on its curve's middle, unless it has zero length (R99), then
 * one on each endpoint (bend, start, end, so an end wins where they overlap on a short line, and
 * the end where both ends meet); a text's none.
 */
export function shapeHandles(shape: Shape): HandlePoint[] {
  if (shape.type === 'text') return []
  if (shape.type === 'line') {
    const ends: HandlePoint[] = [
      { handle: 'start', x: shape.x1, y: shape.y1 },
      { handle: 'end', x: shape.x2, y: shape.y2 },
    ]
    return isZeroLength(shape) ? ends : [{ handle: 'bend', ...curveMiddle(shape) }, ...ends]
  }
  const { x, y, width, height } = selectionBox(shape)
  return BOX_HANDLES.map(({ handle, fx, fy }) => ({ handle, x: x + fx * width, y: y + fy * height }))
}

/**
 * The handle of `shape` a press at `point` grabs, within HANDLE_HIT screen px at `zoom`, the
 * later-listed winning an overlap, or null.
 */
export function handleAt(shape: Shape, point: Point, zoom = 1): Handle | null {
  const handles = shapeHandles(shape)
  const reach = HANDLE_HIT / zoom
  for (let i = handles.length - 1; i >= 0; i--) {
    const { handle, x, y } = handles[i]
    if (Math.abs(point.x - x) <= reach && Math.abs(point.y - y) <= reach) return handle
  }
  return null
}

/** The cursor the pointer shows over `handle`. */
export function handleCursor(handle: Handle): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize'
    case 'ne':
    case 'sw':
      return 'nesw-resize'
    case 'n':
    case 's':
      return 'ns-resize'
    case 'e':
    case 'w':
      return 'ew-resize'
    default:
      return 'move'
  }
}

/**
 * `start` reshaped by dragging `handle`, grabbed at `press`, to `pointer`, however far (FS-KP5R3
 * R77): the part the handle controls moves by the pointer's displacement, so the grab never jumps,
 * and the rest stays. `shift` squares a box corner or snaps a line end to 45°; a bend ignores it.
 * `zoom` is the view's, for the bend's snap in screen px. Only geometry changes; with nothing
 * changed the result is `start` itself.
 */
export function reshape(start: Shape, handle: Handle, press: Point, pointer: Point, shift: boolean, zoom = 1): Shape {
  const dx = pointer.x - press.x
  const dy = pointer.y - press.y
  if (start.type === 'line' && handle === 'bend') return bendBy(start, dx, dy, zoom)
  if (start.type === 'line') return dragEnd(start, handle as 'start' | 'end', dx, dy, shift)
  if (start.type === 'text') return start
  return resizeBox(start, handle as BoxHandle, dx, dy, shift)
}

/**
 * The line bent by the pointer's displacement across it (R100): one number holds only the part
 * along the normal, so movement along the line is ignored. Within BEND_SNAP screen px of straight
 * it is straight and stores no bend. A zero-length line has no normal and stays as it is.
 */
function bendBy(line: LineShape, dx: number, dy: number, zoom: number): LineShape {
  const n = lineNormal(line)
  if (!n || (dx === 0 && dy === 0)) return line
  const raw = (line.bend ?? 0) + dx * n.x + dy * n.y
  const bend = Math.abs(raw) * zoom <= BEND_SNAP ? 0 : raw
  if (bend === (line.bend ?? 0)) return line
  if (bend !== 0) return { ...line, bend }
  const straight = { ...line }
  delete straight.bend
  return straight
}

function dragEnd(line: LineShape, handle: 'start' | 'end', dx: number, dy: number, shift: boolean): LineShape {
  const fixed = handle === 'end' ? { x: line.x1, y: line.y1 } : { x: line.x2, y: line.y2 }
  const moved = handle === 'end' ? { x: line.x2 + dx, y: line.y2 + dy } : { x: line.x1 + dx, y: line.y1 + dy }
  const end = shift ? snapLineEnd(fixed, moved) : moved
  const [x, y] = handle === 'end' ? ['x2', 'y2'] as const : ['x1', 'y1'] as const
  if (line[x] === end.x && line[y] === end.y) return line
  return { ...line, [x]: end.x, [y]: end.y }
}

/** -1, 0 or +1: which way, on one axis, a handle sits from the box's centre. */
type Side = -1 | 0 | 1

function sides(handle: BoxHandle): { sx: Side; sy: Side } {
  return {
    sx: handle.includes('w') ? -1 : handle.includes('e') ? 1 : 0,
    sy: handle.includes('n') ? -1 : handle.includes('s') ? 1 : 0,
  }
}

/**
 * One axis of a resize: from the fixed edge `fixed` to the moving one `moving`, the span flipped
 * when it crosses and never under MIN_SHAPE_SIZE, stopping on the pointer's side, or the
 * handle's own (`side`) when exactly on the fixed edge. Returns the signed span.
 */
function span(fixed: number, moving: number, side: Side): number {
  const signed = moving - fixed
  if (Math.abs(signed) >= MIN_SHAPE_SIZE) return signed
  return (signed === 0 ? side : Math.sign(signed)) * MIN_SHAPE_SIZE
}

function resizeBox(box: BoxShape, handle: BoxHandle, dx: number, dy: number, shift: boolean): BoxShape {
  const { sx, sy } = sides(handle)
  const left = box.x
  const top = box.y
  const right = box.x + box.width
  const bottom = box.y + box.height
  // The fixed edge on each axis the handle controls; an axis it doesn't control keeps its box.
  let x0 = left
  let w = box.width
  if (sx !== 0) {
    const fixed = sx > 0 ? left : right
    const moving = (sx > 0 ? right : left) + dx
    x0 = fixed
    w = span(fixed, moving, sx)
  }
  let y0 = top
  let h = box.height
  if (sy !== 0) {
    const fixed = sy > 0 ? top : bottom
    const moving = (sy > 0 ? bottom : top) + dy
    y0 = fixed
    h = span(fixed, moving, sy)
  }
  // Shift on a corner: a square of the larger span, grown from the fixed corner towards the pointer.
  if (shift && sx !== 0 && sy !== 0) {
    const side = Math.max(Math.abs(w), Math.abs(h))
    w = Math.sign(w) * side
    h = Math.sign(h) * side
  }
  const next = {
    x: sx === 0 ? left : Math.min(x0, x0 + w),
    y: sy === 0 ? top : Math.min(y0, y0 + h),
    width: Math.abs(w),
    height: Math.abs(h),
  }
  if (next.x === box.x && next.y === box.y && next.width === box.width && next.height === box.height) return box
  return { ...box, ...next }
}
