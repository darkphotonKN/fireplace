import { shapeBounds } from './bounds'
import { clampToCanvas, normalizeBox, type Box, type CanvasExtent, type Point } from './geometry'
import type { Drawing } from './shape'

/**
 * Pure Marquee geometry: when a press on empty canvas becomes a Marquee,
 * the rectangle it spans, and which shapes lie fully inside it.
 */

/**
 * How far, in CSS px (Euclidean), the pointer must move from an empty-canvas press before the
 * gesture is a Marquee rather than a click.
 */
export const MARQUEE_THRESHOLD = 3

/** True iff `current` is more than MARQUEE_THRESHOLD from `press`; exactly the threshold is a click. */
export function passesMarqueeThreshold(press: Point, current: Point): boolean {
  return Math.hypot(current.x - press.x, current.y - press.y) > MARQUEE_THRESHOLD
}

/** The Marquee from `press` to the pointer clamped to the canvas, normalised for any drag direction. */
export function marqueeRect(press: Point, current: Point, canvas: CanvasExtent): Box {
  return normalizeBox(press, clampToCanvas(current, canvas))
}

/** True iff `box` lies entirely within `marquee`, edges inclusive; a zero-size box needs no area. */
export function containedIn(box: Box, marquee: Box): boolean {
  return (
    box.x >= marquee.x &&
    box.y >= marquee.y &&
    box.x + box.width <= marquee.x + marquee.width &&
    box.y + box.height <= marquee.y + marquee.height
  )
}

/** The ids of every shape whose bounding box is fully inside `marquee`, in list order. */
export function shapesInMarquee(shapes: Drawing, marquee: Box): string[] {
  return shapes.filter((shape) => containedIn(shapeBounds(shape), marquee)).map((shape) => shape.id)
}
