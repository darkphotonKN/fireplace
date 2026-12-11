import { shapeBounds } from './bounds'
import { curveAsPiece, pieceBox, piecePoint, subPiece, type Curve, type CurvePiece } from './curve'
import { snapLineEnd, type Box, type Point } from './geometry'
import type { BoxShape, Drawing, LineShape, Shape } from './shape'

/**
 * Line ends bound to boxes (FS-KP5R3 §Change: Arrows stick to boxes). A bound end is stored on its
 * box's centre and names the box (`startBind`, `endBind`); it is aimed at the centre but painted
 * stopping at the box's outline. Pure: the editor finds targets here, and the painter, the hit test,
 * the handles and the selection all read the same painted piece. The edits that keep binds right
 * live here too: a box's bound ends follow it (`reaimed`), and an end whose box leaves it comes loose
 * where it is painted (`loosen`, `loosened`), and a copy's binds name its boxes' copies (`rebound`).
 */

/** How far, in screen px, outside a box's outline a line end may be and still snap to it (R182). A tunable. */
export const BIND_REACH = 24

/** A line's binds: the ids of the boxes its ends are bound to, absent for a free end. */
export type Binds = Pick<LineShape, 'startBind' | 'endBind'>

/** What the painted piece is cut from: a line's curve and its binds. */
export type BoundCurve = Curve & Binds

/** The centre of a box: where a bound end is stored. */
export function boxCentre({ x, y, width, height }: Box): Point {
  return { x: x + width / 2, y: y + height / 2 }
}

function isTarget(shape: Shape): shape is BoxShape {
  return shape.type === 'rectangle' || shape.type === 'ellipse'
}

/**
 * Whether `point` is over `box` or within `reach` (drawing px) outside its outline (R182): the
 * rectangle grown by `reach` on every side, or the ellipse with `reach` added to both radii.
 */
function inReach(box: BoxShape, point: Point, reach: number): boolean {
  const { x, y } = boxCentre(box)
  const rx = Math.abs(box.width) / 2 + reach
  const ry = Math.abs(box.height) / 2 + reach
  const dx = point.x - x
  const dy = point.y - y
  if (box.type === 'rectangle') return Math.abs(dx) <= rx && Math.abs(dy) <= ry
  return (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
}

/**
 * The box an end at `point` snaps to (R169, R182): a rectangle or an ellipse the point is over, or
 * within BIND_REACH screen px at `zoom` outside its outline, edges inclusive; of those, the one whose
 * centre is nearest, and on a tie the topmost (later in the list). `skip` names the box the line's
 * other end holds, never a target for this one. Null when none is in reach.
 */
export function bindTarget(shapes: Drawing, point: Point, zoom = 1, skip?: string): BoxShape | null {
  const reach = BIND_REACH / zoom
  let best: BoxShape | null = null
  let nearest = Infinity
  for (const shape of shapes) {
    if (!isTarget(shape) || shape.id === skip) continue
    if (!inReach(shape, point, reach)) continue
    const { x, y } = boxCentre(shape)
    const distance = Math.hypot(point.x - x, point.y - y)
    if (distance <= nearest) {
      best = shape
      nearest = distance
    }
  }
  return best
}

/**
 * Each Drawing's shapes by id, built once per list and kept while the list lives, so finding a bound
 * box is O(1) however many bound lines a paint, hit test or drag frame asks about. A Drawing is never
 * mutated (every edit makes a new list), so an index never goes stale.
 */
const indexes = new WeakMap<Drawing, ReadonlyMap<string, Shape>>()

function indexOf(shapes: Drawing): ReadonlyMap<string, Shape> {
  let index = indexes.get(shapes)
  if (!index) {
    const byId = new Map<string, Shape>()
    // The first shape with an id wins, as a search from the bottom would find it.
    for (const shape of shapes) if (!byId.has(shape.id)) byId.set(shape.id, shape)
    index = byId
    indexes.set(shapes, index)
  }
  return index
}

/** The box `id` names in `shapes`, if it is a rectangle or an ellipse. */
export function boundBox(shapes: Drawing, id: string | undefined): BoxShape | null {
  if (id === undefined) return null
  const shape = indexOf(shapes).get(id)
  return shape && isTarget(shape) ? shape : null
}

/** A line end as placed (R171, R172): where it is stored, and the box it is bound to, if any. */
export interface LineEnd {
  point: Point
  bind?: string
}

/**
 * A line end aimed at `aimed`, its other end stored at `fixed` (R171, R172): Shift's 45° around
 * `fixed` first, then onto the centre of the box in `shapes` in reach at `zoom`, bound, never `skip`
 * (the box the other end holds); else free where Shift left it. Drawing and dragging an end both
 * place it here.
 */
export function snappedLineEnd(shapes: Drawing, fixed: Point, aimed: Point, shift: boolean, zoom = 1, skip?: string): LineEnd {
  const point = shift ? snapLineEnd(fixed, aimed) : aimed
  const target = bindTarget(shapes, point, zoom, skip)
  return target ? { point: boxCentre(target), bind: target.id } : { point }
}

/** `line` with the given binds, each only when set, so a free end carries no key. */
export function withBinds<T extends object>(line: T, { startBind, endBind }: Binds): T & Binds {
  return {
    ...line,
    ...(startBind === undefined ? {} : { startBind }),
    ...(endBind === undefined ? {} : { endBind }),
  }
}

/**
 * Whether `point` is inside `box`'s outline grown by half its stroke width, edges inclusive: a
 * rectangle's box at any corners (R136), an ellipse's ellipse (R173).
 */
function insideGrown(box: BoxShape, { x: px, y: py }: Point): boolean {
  const grow = box.strokeWidth / 2
  if (box.type === 'rectangle') {
    return box.x - grow <= px && px <= box.x + box.width + grow && box.y - grow <= py && py <= box.y + box.height + grow
  }
  const rx = box.width / 2 + grow
  const ry = box.height / 2 + grow
  if (rx <= 0 || ry <= 0) return false
  const { x, y } = boxCentre(box)
  return ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2 <= 1
}

/** How finely the curve is walked for its first exit, before bisecting: a step of 1/STEPS in t. */
const STEPS = 256

/** Halvings of the step the exit lies in: far below a drawing px on any curve a document can hold. */
const BISECTIONS = 50

/**
 * How far along the piece from its start (0 there, 1 at its end) it first leaves `box`'s grown
 * outline: 0 when it starts outside (nothing to trim), 1 when it never leaves.
 */
function exitAt(piece: CurvePiece, box: BoxShape): number {
  const inside = (t: number) => insideGrown(box, piecePoint(piece, t))
  if (!inside(0)) return 0
  for (let i = 1; i <= STEPS; i++) {
    if (inside(i / STEPS)) continue
    let low = (i - 1) / STEPS
    let high = i / STEPS
    for (let k = 0; k < BISECTIONS; k++) {
      const mid = (low + high) / 2
      if (inside(mid)) low = mid
      else high = mid
    }
    return (low + high) / 2
  }
  return 1
}

/** The piece run backwards: its end first. */
const reversed = ({ start, control, end }: CurvePiece): CurvePiece => ({ start: end, control, end: start })

/**
 * The part of `line` that paints (R173): its stored curve cut, at each end bound to a box in
 * `shapes`, where the curve, followed from that end, first leaves the box's outline grown by half
 * its stroke width. An end whose stored point isn't inside its box, a free end and a bind naming no
 * box are not cut. Null when nothing is cut, and when the two cuts meet or cross (overlapping
 * boxes): the line then paints between its stored ends, as it always has.
 */
export function trimmedPiece(line: BoundCurve, shapes: Drawing): CurvePiece | null {
  const startBox = boundBox(shapes, line.startBind)
  const endBox = boundBox(shapes, line.endBind)
  if (!startBox && !endBox) return null
  const whole = curveAsPiece(line)
  const from = startBox ? exitAt(whole, startBox) : 0
  const to = endBox ? 1 - exitAt(reversed(whole), endBox) : 1
  if (from >= to || (from === 0 && to === 1)) return null
  return subPiece(whole, from, to)
}

/**
 * The box a shape is seen in (R174): a line with a cut end its painted piece's box, any other shape
 * its stored box (`shapeBounds`). What the selection highlight wraps and a Marquee must contain.
 */
export function seenBounds(shape: Shape, shapes: Drawing): Box {
  const piece = shape.type === 'line' ? trimmedPiece(shape, shapes) : null
  return piece ? pieceBox(piece) : shapeBounds(shape)
}

/**
 * `moved` and every line in `shapes` with an end bound to a box in `moved`, each such end re-aimed at
 * that box's centre there (R176): a line in `moved` is taken as moved, so a line moved with its box
 * stays on the box's centre, and one left out follows it. `bend` is kept; two boxes sharing a centre
 * leave a zero-length line that keeps its binds. `moved` itself when no end needs re-aiming. One pass
 * over `shapes`, so a drag frame stays O(n).
 */
export function reaimed(shapes: Drawing, moved: readonly Shape[]): readonly Shape[] {
  if (!moved.some(isTarget)) return moved
  const byId = new Map(moved.map((shape) => [shape.id, shape]))
  const aimed = new Map<string, LineShape>()
  for (const stored of shapes) {
    const shape = byId.get(stored.id) ?? stored
    if (shape.type !== 'line') continue
    const next = reaim(shape, byId)
    if (next !== shape) aimed.set(shape.id, next)
  }
  if (aimed.size === 0) return moved
  const followers = [...aimed.values()].filter((line) => !byId.has(line.id))
  return [...moved.map((shape) => aimed.get(shape.id) ?? shape), ...followers]
}

/** `line` with each end bound to a box in `boxes` on that box's centre; `line` itself when both are. */
function reaim(line: LineShape, boxes: ReadonlyMap<string, Shape>): LineShape {
  const startBox = line.startBind === undefined ? undefined : boxes.get(line.startBind)
  const endBox = line.endBind === undefined ? undefined : boxes.get(line.endBind)
  const start = startBox && isTarget(startBox) ? boxCentre(startBox) : { x: line.x1, y: line.y1 }
  const end = endBox && isTarget(endBox) ? boxCentre(endBox) : { x: line.x2, y: line.y2 }
  if (start.x === line.x1 && start.y === line.y1 && end.x === line.x2 && end.y === line.y2) return line
  return { ...line, x1: start.x, y1: start.y, x2: end.x, y2: end.y }
}

/**
 * `line` with each bound end whose box `keeps` refuses freed where it is painted in `shapes` (R173):
 * its stored point moved there, its bind gone, its `bend` kept as stored (R177, R178, R180). A bind
 * naming no box is dropped where the end is. `line` itself when no end comes loose.
 */
export function loosen(line: LineShape, shapes: Drawing, keeps: (id: string) => boolean): LineShape {
  const freeStart = line.startBind !== undefined && !keeps(line.startBind)
  const freeEnd = line.endBind !== undefined && !keeps(line.endBind)
  if (!freeStart && !freeEnd) return line
  const painted = trimmedPiece(line, shapes)
  const next: LineShape = { ...line }
  if (freeStart) {
    delete next.startBind
    if (painted) [next.x1, next.y1] = [painted.start.x, painted.start.y]
  }
  if (freeEnd) {
    delete next.endBind
    if (painted) [next.x2, next.y2] = [painted.end.x, painted.end.y]
  }
  return next
}

/**
 * `members`, a part of `shapes`, as they leave it together (a move, a copy): every line's end bound
 * to a box among them kept, any other bound end freed where it is painted in `shapes` (R177, R180).
 * `members` itself when nothing comes loose.
 */
export function loosened(shapes: Drawing, members: readonly Shape[]): readonly Shape[] {
  const ids = new Set(members.map((shape) => shape.id))
  const keeps = (id: string) => ids.has(id)
  const next = members.map((shape) => (shape.type === 'line' ? loosen(shape, shapes, keeps) : shape))
  return next.some((shape, i) => shape !== members[i]) ? next : members
}

/**
 * `line`, a copy placed beside its originals, with each bind naming the copy of its box in `newIds`
 * (original id to copy's id), or gone, the end where it is, when its box wasn't copied (R180).
 */
export function rebound(line: LineShape, newIds: ReadonlyMap<string, string>): LineShape {
  const next = { ...line }
  for (const key of ['startBind', 'endBind'] as const) {
    const id = next[key]
    if (id === undefined) continue
    const copy = newIds.get(id)
    if (copy === undefined) delete next[key]
    else next[key] = copy
  }
  return next
}
