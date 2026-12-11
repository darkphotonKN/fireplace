import type { Box } from './geometry'

/**
 * How round a rectangle's corners are (FS-KP5R3 R131–R136). Only a rectangle has corners; an
 * ellipse, a line and a text never carry the field.
 */
export const CORNERS = ['sharp', 'round', 'rounder'] as const

export type Corners = (typeof CORNERS)[number]

/** A rectangle with no `corners` is Round, existing drawings included (R134). */
export const DEFAULT_CORNERS: Corners = 'round'

/** Each choice's corner radius in drawing px, before the cap (R135). A tunable. */
const CORNER_RADII: Readonly<Record<Corners, number>> = Object.freeze({ sharp: 0, round: 8, rounder: 20 })

/** Whether `value` names a choice; anything else in a rectangle's stored `corners` makes the document unreadable. */
export function isCorners(value: unknown): value is Corners {
  return CORNERS.includes(value as Corners)
}

/** A rectangle's corners: none stored is Round (R134). */
export function cornersOf({ corners }: { corners?: Corners }): Corners {
  return corners ?? DEFAULT_CORNERS
}

/** `shape` with `corners`: the key set for Sharp or Rounder, and absent for Round, so Round stores nothing. */
export function withCorners<T extends object>(shape: T, corners: Corners | undefined): T {
  const next: T & { corners?: Corners } = { ...shape }
  if (corners === undefined || corners === DEFAULT_CORNERS) delete next.corners
  else next.corners = corners
  return next
}

/**
 * The radius a rectangle's box paints its corners with, in drawing px: its choice's radius,
 * capped at half the box's shorter side so opposite curves never overlap (R135). The stroke width
 * doesn't change it, and zoom scales it with the rest of the drawing.
 */
export function cornerRadius(box: Pick<Box, 'width' | 'height'> & { corners?: Corners }): number {
  return Math.min(CORNER_RADII[cornersOf(box)], Math.min(box.width, box.height) / 2)
}
