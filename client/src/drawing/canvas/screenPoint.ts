import type { Point } from '../model/geometry'

type ClientPoint = { clientX: number; clientY: number }

/** Where a pointer at `clientX`, `clientY` is on `canvas`, in its CSS px: screen space. */
export function screenPointOf(at: ClientPoint, canvas: HTMLCanvasElement): Point {
  return screenPointIn(at, canvas.getBoundingClientRect())
}

/**
 * Where a pointer at `clientX`, `clientY` is in a canvas whose box is `rect`, read once for many
 * pointers (a move's coalesced positions), in its CSS px: screen space.
 */
export function screenPointIn({ clientX, clientY }: ClientPoint, rect: DOMRect): Point {
  return { x: clientX - rect.left, y: clientY - rect.top }
}
