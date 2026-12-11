import type { Point } from './geometry'

/**
 * A Pen stroke's geometry (FS-KP5R3 R187, R188): its points as a flat array, x then y for each
 * point in drawing order, as `PenShape.points` stores them. Sampling while drawing, simplifying and
 * rounding at release.
 */

/** The most points one stroke holds (R187); past it the stroke stops growing. A tunable. */
export const MAX_PEN_POINTS = 5000

/** How near, in screen px, a point may be to the last kept one before it is dropped (R187). */
const SAMPLE_GAP = 1

/** How far, in screen px, simplifying may move the path (Ramer–Douglas–Peucker, R188). */
const SIMPLIFY_TOLERANCE = 0.5

/**
 * `points` with each of `next`, in order, that lies at least 1 screen px (1 / `zoom` drawing px)
 * from the last point kept, up to MAX_PEN_POINTS points. `points` itself when none is kept, so a
 * move that adds nothing is no change.
 */
export function sampleStroke(points: readonly number[], next: readonly Point[], zoom = 1): readonly number[] {
  const gap = SAMPLE_GAP / zoom
  let kept: number[] | null = null
  let lastX = points[points.length - 2]
  let lastY = points[points.length - 1]
  for (const { x, y } of next) {
    if ((kept ?? points).length >= 2 * MAX_PEN_POINTS) break
    if (Math.hypot(x - lastX, y - lastY) < gap) continue
    kept ??= [...points]
    kept.push(x, y)
    lastX = x
    lastY = y
  }
  return kept ?? points
}

/**
 * The stored points of a stroke drawn through `points` and released at `zoom` (R188): simplified
 * at 0.5 screen px, rounded to 0.1 drawing px, consecutive points equal after rounding merged. One
 * point stays one point: a dot.
 */
export function finishStroke(points: readonly number[], zoom = 1): number[] {
  const kept = simplify(points, SIMPLIFY_TOLERANCE / zoom)
  const out: number[] = []
  for (const i of kept) {
    const x = roundPenCoord(points[2 * i])
    const y = roundPenCoord(points[2 * i + 1])
    if (out.length > 0 && out[out.length - 2] === x && out[out.length - 1] === y) continue
    out.push(x, y)
  }
  return out
}

/**
 * The distance from `point` to the polyline through flat `points` (R191): the nearest of the
 * segments between consecutive points, or the point itself for a dot.
 */
export function distanceToStroke({ x, y }: Point, points: readonly number[]): number {
  if (points.length === 2) return Math.hypot(x - points[0], y - points[1])
  let nearest = Infinity
  for (let a = 0; a + 1 < points.length / 2; a++) nearest = Math.min(nearest, distanceToSegment(x, y, points, a, a + 1))
  return nearest
}

/**
 * `points` scaled about `fixed` by `kx` along x and `ky` along y, each rounded to 0.1 drawing px
 * (R193, R190): a negative scale mirrors.
 */
export function scaleStroke(points: readonly number[], fixed: Point, kx: number, ky: number): number[] {
  return points.map((n, i) => (i % 2 === 0 ? roundPenCoord(fixed.x + (n - fixed.x) * kx) : roundPenCoord(fixed.y + (n - fixed.y) * ky)))
}

/** `n` rounded to 0.1 drawing px, as every write of a stroke's points is (R190); never -0. */
export function roundPenCoord(n: number): number {
  return Math.round(n * 10) / 10 || 0
}

/**
 * The indices of the points Ramer–Douglas–Peucker keeps at `tolerance`, in order: the ends, and
 * every point further than it from the chord of the run it splits. Iterative, so a long stroke
 * never runs deep.
 */
function simplify(points: readonly number[], tolerance: number): number[] {
  const count = points.length / 2
  if (count <= 2) return Array.from({ length: count }, (_, i) => i)
  const keep = new Array<boolean>(count).fill(false)
  keep[0] = true
  keep[count - 1] = true
  const runs: [number, number][] = [[0, count - 1]]
  while (runs.length > 0) {
    const [first, last] = runs.pop()!
    let farthest = -1
    let farthestDistance = tolerance
    for (let i = first + 1; i < last; i++) {
      const d = distanceToSegment(points[2 * i], points[2 * i + 1], points, first, last)
      if (d > farthestDistance) {
        farthest = i
        farthestDistance = d
      }
    }
    if (farthest === -1) continue
    keep[farthest] = true
    runs.push([first, farthest], [farthest, last])
  }
  return keep.flatMap((k, i) => (k ? [i] : []))
}

/** The distance from (`px`, `py`) to the segment from point `a` to point `b`, indices into `points`. */
function distanceToSegment(px: number, py: number, points: readonly number[], a: number, b: number): number {
  const ax = points[2 * a]
  const ay = points[2 * a + 1]
  const dx = points[2 * b] - ax
  const dy = points[2 * b + 1] - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}
