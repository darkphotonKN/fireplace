import type { Point } from '../model/geometry'

/** Where a pointer at `clientX`, `clientY` is on `canvas`, in its CSS px: screen space. */
export function screenPointOf({ clientX, clientY }: { clientX: number; clientY: number }, canvas: HTMLCanvasElement): Point {
  const rect = canvas.getBoundingClientRect()
  return { x: clientX - rect.left, y: clientY - rect.top }
}
