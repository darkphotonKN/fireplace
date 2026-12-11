import { seenBounds } from './bind'
import { normalizeBox, type Box, type Point } from './geometry'
import type { Drawing } from './shape'

/**
 * Pure Marquee geometry: when a press on empty canvas becomes a Marquee,
 * the rectangle it spans, and which shapes lie fully inside it.
 */

/**
 * How far, in screen px (Euclidean), the pointer must move from an empty-canvas press before the
 * gesture is a Marquee rather than a click.
 */
export const MARQUEE_THRESHOLD = 3

/**
 * True iff `current` is more than MARQUEE_THRESHOLD screen px from `press`, both in drawing space
 * seen at `zoom` (FS-KP5R3 R85); exactly the threshold is a click.
 */
export function passesMarqueeThreshold(press: Point, current: Point, zoom = 1): boolean {
  return Math.hypot(current.x - press.x, current.y - press.y) > MARQUEE_THRESHOLD / zoom
}

/** The Marquee from `press` to the pointer, normalised for any drag direction, unclamped (R77). */
export function marqueeRect(press: Point, current: Point): Box {
  return normalizeBox(press, current)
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

/**
 * The ids of every shape whose bounding box is fully inside `marquee`, in list order; a line with a
 * bound end by its painted piece's box (R174).
 */
export function shapesInMarquee(shapes: Drawing, marquee: Box): string[] {
  return shapes.filter((shape) => containedIn(seenBounds(shape, shapes), marquee)).map((shape) => shape.id)
}
