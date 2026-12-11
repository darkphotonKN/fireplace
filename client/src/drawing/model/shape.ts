import { withCorners, type Corners } from './corners'
import type { Box, Point } from './geometry'
import type { BoxStyle, LineStyle, Style } from './style'
import { withFont } from './text'

/** Box shape types this app can draw. An ellipse is inscribed in its box. */
export type BoxType = 'rectangle' | 'ellipse'

/**
 * A rectangle or ellipse; `x`,`y` is its bounding box's top-left. It carries its own Style,
 * including a font size, and at most one Label: absent, or a non-empty string kept
 * exactly as typed.
 */
export interface BoxShape extends BoxStyle {
  id: string
  type: BoxType
  x: number
  y: number
  width: number
  height: number
  /**
   * How round its corners are (FS-KP5R3 R134): meaningful only on a rectangle. Absent is Round, so
   * every rectangle without it, existing ones included, paints Round; see `model/corners.ts`.
   */
  corners?: Corners
  label?: string
}

/**
 * A two-point Line, straight or bent into one curve, with an optional arrowhead at each end. It has
 * no inside, so no fill. A zero-length line (both endpoints equal) is a valid line. Like a box
 * it has a font size and an optional Label.
 */
export interface LineShape extends LineStyle {
  id: string
  type: 'line'
  x1: number
  y1: number
  x2: number
  y2: number
  startArrow: boolean
  endArrow: boolean
  /**
   * How far the line bends (FS-KP5R3 R96): the signed distance in drawing px from the straight
   * midpoint to the curve's middle, along the line's normal (see `model/curve.ts`). Absent or 0 is
   * straight; new lines never carry one.
   */
  bend?: number
  /**
   * The id of the box (a rectangle or an ellipse) the start is bound to (FS-KP5R3 R170, R179): the
   * start is aimed at that box's centre and painted stopping at its outline (`model/bind.ts`). Absent
   * is a free end.
   */
  startBind?: string
  /** The id of the box the end is bound to, as `startBind`; never the start's box. Absent is free. */
  endBind?: string
  label?: string
}

/**
 * Typed, possibly multi-line Text. `x`,`y` is its box's top-left;
 * `width`/`height` are its measured box, stored rather than derived, and may be 0.
 * `fontSize` is in CSS px, and `font` its face (none is Plain). Its colour is its `stroke`; it has
 * no fill or stroke width.
 */
export interface TextShape extends Pick<Style, 'stroke' | 'fontSize' | 'font'> {
  id: string
  type: 'text'
  x: number
  y: number
  text: string
  width: number
  height: number
}

/**
 * A Pen stroke (FS-KP5R3 R190): one freehand path through `points`, a flat array of x then y for each
 * point in drawing order, at least one point (a single point is a dot). It has only a stroke colour
 * and width: no fill, font, Label or binds.
 */
export interface PenShape extends Pick<Style, 'stroke' | 'strokeWidth'> {
  id: string
  type: 'pen'
  points: number[]
}

/** One element of the Drawing; narrow on `type` before reading type-specific fields. */
export type Shape = BoxShape | LineShape | TextShape | PenShape

/**
 * The geometry of a shape still being drawn: no id and no style of its own (it paints in the style
 * the new shape will get). A box shape previews as its box, a rectangle with its corners (R133), a
 * line as its endpoints, arrowhead flags and the boxes its ends are bound to (R171), so it paints
 * trimmed as the line will, and a Pen stroke as the points sampled so far (R187).
 */
export type ShapePreview =
  | { type: BoxType; box: Box; corners?: Corners }
  | Pick<LineShape, 'type' | 'x1' | 'y1' | 'x2' | 'y2' | 'startArrow' | 'endArrow' | 'startBind' | 'endBind'>
  | { type: 'pen'; points: readonly number[] }

/** Which ends of a line carry an arrowhead: set by the tool that draws it and by an Arrowheads pick. */
export type ArrowFlags = Pick<LineShape, 'startArrow' | 'endArrow'>

/** A plain Line: no arrowheads. */
export const NO_ARROWS: Readonly<ArrowFlags> = Object.freeze({ startArrow: false, endArrow: false })

/**
 * The ordered list of shapes; list order is z-order, newest last. A Drawing is never mutated in
 * place: every edit makes a new list (and a new object for each shape it changes), so a list can be
 * kept and compared by identity. `model/bind.ts` relies on it to cache each list's shapes by id.
 */
export type Drawing = Shape[]

/**
 * Makes an unlabelled shape filling `box` in `style` (the Current style), a rectangle with
 * `corners` (Round, stored as no key, by default; R133); an ellipse never carries them.
 * Production passes `crypto.randomUUID` as `newId`.
 */
export function createShape(type: BoxType, box: Box, newId: () => string, style: Readonly<BoxStyle>, corners?: Corners): BoxShape {
  const { stroke, fill, strokeWidth, fontSize, font } = style
  const shape = withFont({ id: newId(), type, x: box.x, y: box.y, width: box.width, height: box.height, stroke, fill, strokeWidth, fontSize }, font)
  return type === 'rectangle' ? withCorners(shape, corners) : shape
}

/**
 * Makes an unlabelled line from `start` (the press) to `end` (the release), kept as drawn,
 * with the given arrowheads (none by default) and the stroke, width, font size and font of `style`.
 */
export function createLine(
  start: Point,
  end: Point,
  newId: () => string,
  style: Readonly<LineStyle>,
  arrows: Readonly<ArrowFlags> = NO_ARROWS,
): LineShape {
  const line: LineShape = {
    id: newId(),
    type: 'line',
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    startArrow: arrows.startArrow,
    endArrow: arrows.endArrow,
    stroke: style.stroke,
    strokeWidth: style.strokeWidth,
    fontSize: style.fontSize,
  }
  return withFont(line, style.font)
}

/** Makes a Pen stroke through `points` (already finished, R188) in the stroke colour and width of `style`. */
export function createPen(points: number[], newId: () => string, style: Readonly<Pick<Style, 'stroke' | 'strokeWidth'>>): PenShape {
  return { id: newId(), type: 'pen', points, stroke: style.stroke, strokeWidth: style.strokeWidth }
}
