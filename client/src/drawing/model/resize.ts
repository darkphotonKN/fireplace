import { snappedLineEnd, trimmedPiece } from './bind'
import { isZeroLength, shapeBounds } from './bounds'
import { curveMiddle, lineNormal } from './curve'
import { MIN_SHAPE_SIZE, type Point } from './geometry'
import { selectionBox } from './selection'
import { roundPenCoord, scaleStroke } from './pen'
import type { BoxShape, Drawing, LineShape, PenShape, Shape } from './shape'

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

/** A Pen stroke's handles: the box handles' four corners (FS-KP5R3 R193). */
const CORNER_NAMES: ReadonlySet<BoxHandle> = new Set(['nw', 'ne', 'se', 'sw'])
const CORNER_HANDLES = BOX_HANDLES.filter(({ handle }) => CORNER_NAMES.has(handle))

/**
 * The handles `shape` shows when it is the lone Selection: a box's eight on its selection
 * highlight box, a Pen stroke's four corners there (R193); a line's bend handle on its curve's
 * middle, unless it has zero length (R99), then one on each endpoint (bend, start, end, so an end
 * wins where they overlap on a short line, and the end where both ends meet); a text's none. A line
 * with a bound end in `shapes` has its end handles on its painted ends, its bend handle still on the
 * stored curve's middle (R174).
 */
export function shapeHandles(shape: Shape, shapes: Drawing): HandlePoint[] {
  if (shape.type === 'text') return []
  if (shape.type === 'line') {
    const painted = paintedEnds(shape, shapes)
    const ends: HandlePoint[] = [
      { handle: 'start', ...painted.start },
      { handle: 'end', ...painted.end },
    ]
    return isZeroLength(shape) ? ends : [{ handle: 'bend', ...curveMiddle(shape) }, ...ends]
  }
  // A box's highlight is its stored box, a stroke's its points' box, whatever else the drawing holds.
  const { x, y, width, height } = selectionBox(shape, [])
  return (shape.type === 'pen' ? CORNER_HANDLES : BOX_HANDLES).map(({ handle, fx, fy }) => ({ handle, x: x + fx * width, y: y + fy * height }))
}

/** Where `line`'s ends are painted (R173): its painted piece's ends when cut, else its stored ends. */
function paintedEnds(line: LineShape, shapes: Drawing): { start: Point; end: Point } {
  return trimmedPiece(line, shapes) ?? { start: { x: line.x1, y: line.y1 }, end: { x: line.x2, y: line.y2 } }
}

/**
 * The handle of `shape` a press at `point` grabs, within HANDLE_HIT screen px at `zoom`, the
 * later-listed winning an overlap, or null. `shapes` is the drawing a bound line's ends are found in.
 */
export function handleAt(shape: Shape, point: Point, zoom = 1, shapes: Drawing): Handle | null {
  const handles = shapeHandles(shape, shapes)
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
 * A handle grabbed by a press: the shape as it was, the handle and the press, and for a line's end
 * handle where that end is painted at the press (R174), which its drag starts from, so the grab
 * never jumps (R172). Taken once at the press; every drag frame reads it.
 */
export interface Grab {
  start: Shape
  handle: Handle
  press: Point
  /** Where a grabbed line end is painted at the press. Absent for a box's or a bend handle. */
  from?: Point
}

/** `handle` of `start` grabbed at `press`, its line end found painted in `shapes`. */
export function grabHandle(start: Shape, handle: Handle, press: Point, shapes: Drawing): Grab {
  if (start.type !== 'line' || (handle !== 'start' && handle !== 'end')) return { start, handle, press }
  return { start, handle, press, from: paintedEnds(start, shapes)[handle] }
}

/**
 * A reshaped shape, and the box a dragged line end snaps to there, which shows the snap outline
 * (R175): absent before any movement, out of reach, and for a box's or a bend handle.
 */
export interface Reshaped {
  shape: Shape
  snap?: string
}

/**
 * The grabbed shape reshaped by dragging its handle to `pointer`, however far (FS-KP5R3 R77): the
 * part the handle controls moves by the pointer's displacement from the press, so the grab never
 * jumps, and the rest stays. `shift` squares a box corner, keeps a Pen stroke's proportions or snaps
 * a line end to 45°; a bend ignores it. `zoom` is the view's, for the bend's snap and a line end's bind reach in screen px. `shapes` is
 * the drawing a line end binds to (R172). Only geometry and a dragged end's bind change; with nothing
 * changed the shape is the grabbed one itself.
 */
export function reshape({ start, handle, press, from }: Grab, pointer: Point, shift: boolean, zoom = 1, shapes: Drawing): Reshaped {
  const dx = pointer.x - press.x
  const dy = pointer.y - press.y
  if (start.type === 'line' && handle === 'bend') return { shape: bendBy(start, dx, dy, zoom) }
  if (start.type === 'line') return dragEnd(start, handle as 'start' | 'end', from, dx, dy, shift, zoom, shapes)
  if (start.type === 'text') return { shape: start }
  if (start.type === 'pen') return { shape: resizeStroke(start, handle as BoxHandle, dx, dy, shift) }
  return { shape: resizeBox(start, handle as BoxHandle, dx, dy, shift) }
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

/**
 * The line with its `handle` end dragged by (dx, dy) (R172) from `from`, where that end was painted
 * at the grab (its stored point if not given), placed by `snappedLineEnd`: Shift's 45° around the
 * other end's stored point, then onto the centre of a box in `shapes` in reach at `zoom`, bound, never
 * the other end's box; else free where it was dropped, its bind gone. No displacement changes nothing
 * and snaps nothing.
 */
function dragEnd(
  line: LineShape,
  handle: 'start' | 'end',
  from: Point | undefined,
  dx: number,
  dy: number,
  shift: boolean,
  zoom: number,
  shapes: Drawing,
): Reshaped {
  if (dx === 0 && dy === 0) return { shape: line }
  const isEnd = handle === 'end'
  const [x, y, bind] = isEnd ? (['x2', 'y2', 'endBind'] as const) : (['x1', 'y1', 'startBind'] as const)
  const fixed = isEnd ? { x: line.x1, y: line.y1 } : { x: line.x2, y: line.y2 }
  const grabbed = from ?? { x: line[x], y: line[y] }
  const aimed = { x: grabbed.x + dx, y: grabbed.y + dy }
  const end = snappedLineEnd(shapes, fixed, aimed, shift, zoom, isEnd ? line.startBind : line.endBind)
  if (line[x] === end.point.x && line[y] === end.point.y && line[bind] === end.bind) return { shape: line, snap: end.bind }
  const next: LineShape = { ...line, [x]: end.point.x, [y]: end.point.y }
  if (end.bind) next[bind] = end.bind
  else delete next[bind]
  return { shape: next, snap: end.bind }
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
 * One axis of a resize by a handle on `side` of a span from `start`, `extent` across, dragged by `d`:
 * the fixed edge and the signed span from it to the moving edge, flipped when it crosses and never
 * under `min` (MIN_SHAPE_SIZE unless given), stopping on the pointer's side, or the handle's own
 * when exactly on the fixed edge. `side` is not 0: the handle controls this axis.
 */
function axisDrag(start: number, extent: number, side: Side, d: number, min = MIN_SHAPE_SIZE): { fixed: number; signed: number } {
  const fixed = side > 0 ? start : start + extent
  const signed = (side > 0 ? start + extent : start) + d - fixed
  if (Math.abs(signed) >= min) return { fixed, signed }
  return { fixed, signed: (signed === 0 ? side : Math.sign(signed)) * min }
}

function resizeBox(box: BoxShape, handle: BoxHandle, dx: number, dy: number, shift: boolean): BoxShape {
  const { sx, sy } = sides(handle)
  const left = box.x
  const top = box.y
  // The fixed edge on each axis the handle controls; an axis it doesn't control keeps its box.
  let x0 = left
  let w = box.width
  if (sx !== 0) ({ fixed: x0, signed: w } = axisDrag(left, box.width, sx, dx))
  let y0 = top
  let h = box.height
  if (sy !== 0) ({ fixed: y0, signed: h } = axisDrag(top, box.height, sy, dy))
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

/**
 * The stroke with its points' box resized by a corner handle as `resizeBox` resizes a box, every
 * point mapped linearly from the old box to the new, its width kept (R193). Shift keeps its
 * proportions: the larger scale on both axes, taken only from an axis at least MIN_SHAPE_SIZE
 * across (both, when neither is), so a nearly flat stroke can't blow up from its thin axis. An axis
 * on which the points have no extent isn't scaled, so a dot never changes. No displacement, or no
 * point moved once rounded to the 0.1 px grid every write keeps (R190), gives back the stroke itself.
 */
function resizeStroke(pen: PenShape, handle: BoxHandle, dx: number, dy: number, shift: boolean): PenShape {
  if (dx === 0 && dy === 0) return pen
  const { sx, sy } = sides(handle)
  const { x, y, width, height } = shapeBounds(pen)
  const ax = strokeAxis(x, width, sx, dx)
  const ay = strokeAxis(y, height, sy, dy)
  if (shift && ax.scaled && ay.scaled) {
    const wide = [ax, ay].filter((axis) => axis.extent >= MIN_SHAPE_SIZE)
    // Neither axis wide enough to lead: the wider one does, never the thin one (R193).
    const lead = wide.length > 0 ? wide : [ax.extent >= ay.extent ? ax : ay]
    // The shared scale never takes either axis under its own floor (R193): a thin axis isn't flattened.
    const floor = Math.max(...[ax, ay].map((axis) => Math.min(MIN_SHAPE_SIZE, axis.extent) / axis.extent))
    const k = Math.max(floor, ...lead.map((axis) => Math.abs(axis.k)))
    ax.k = Math.sign(ax.k) * k
    ay.k = Math.sign(ay.k) * k
  }
  const points = scaleStroke(pen.points, { x: ax.fixed, y: ay.fixed }, ax.k, ay.k)
  return points.every((n, i) => n === roundPenCoord(pen.points[i])) ? pen : { ...pen, points }
}

/**
 * One axis of a stroke's resize: the fixed edge, the points' extent and the scale from the old span
 * to the new one, as `axisDrag` sizes it, never under the smaller of MIN_SHAPE_SIZE and that extent,
 * so a nearly flat stroke doesn't jump taller at the first drag (R193). Unscaled, 1, when the handle
 * doesn't control the axis or the points have no extent on it.
 */
function strokeAxis(start: number, extent: number, side: Side, d: number): { fixed: number; extent: number; k: number; scaled: boolean } {
  if (side === 0 || extent === 0) return { fixed: start, extent, k: 1, scaled: false }
  const { fixed, signed } = axisDrag(start, extent, side, d, Math.min(MIN_SHAPE_SIZE, extent))
  return { fixed, extent, k: signed / (side * extent), scaled: true }
}
