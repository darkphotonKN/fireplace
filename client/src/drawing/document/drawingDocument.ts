import { boundBox, withBinds } from '../model/bind'
import type { BoxShape, BoxType, Drawing, LineShape, PenShape, Shape, TextShape } from '../model/shape'
import { isCorners, withCorners } from '../model/corners'
import { capLabel, isLabelled } from '../model/label'
import { isFont, withFont } from '../model/text'

/**
 * The stored drawing format (FS-KP5R3 R4, ADR-0022): `{ "version": 3, "shapes": [...] }`, shapes
 * in z-order, bottom first, each with exactly its type's fields. Saves always write v3, and only
 * v3 is read: no older documents exist, so there is no migration. Pure: no storage, no DOM. The
 * servers store this string opaquely; the client alone reads it.
 */

const VERSION = 3

const BOX_TYPES: readonly BoxType[] = ['rectangle', 'ellipse']

/** What a stored string turned out to be: absent (nothing saved yet), a drawing, or unreadable. */
export type ParsedDrawing = { kind: 'missing' } | { kind: 'ok'; shapes: Drawing } | { kind: 'unreadable' }

const UNREADABLE: ParsedDrawing = { kind: 'unreadable' }

/** `fields` plus `label` only when the shape has one, so an unlabelled shape stores no `label` key. */
function withLabel<T extends object>(fields: T, label: string | undefined): T & { label?: string } {
  return label === undefined ? fields : { ...fields, label }
}

/**
 * Only a rectangle/ellipse's fields are written, in this order; Selection, Tool and any extra field
 * never are. A rectangle's `corners` comes after `fontSize`, only when Sharp or Rounder: Round is
 * written as no key, so a drawing of Round rectangles serializes as before corners; an ellipse
 * never writes one (FS-KP5R3 R134).
 */
function boxFields({ id, type, x, y, width, height, stroke, fill, strokeWidth, fontSize, corners, label }: BoxShape): BoxShape {
  const fields = { id, type, x, y, width, height, stroke, fill, strokeWidth, fontSize }
  return withLabel(type === 'rectangle' ? withCorners(fields, corners) : fields, label)
}

/**
 * A line's `bend`, right after `endArrow`, only when non-zero: a straight line stores none, so a
 * drawing without bends serializes as it always has and a 0 read in is dropped (FS-KP5R3 R97).
 */
function withBend(bend: number | undefined): { bend?: number } {
  return bend ? { bend } : {}
}

/**
 * Only a line's fields are written, in this order; another type's fields (e.g. `fill`) never are. A
 * bound end's `startBind` or `endBind` comes after `bend`, only when set, so a drawing without
 * binds serializes as before (FS-KP5R3 R179).
 */
function lineFields(line: LineShape): LineShape {
  const { id, type, x1, y1, x2, y2, startArrow, endArrow, bend, stroke, strokeWidth, fontSize, label } = line
  const ends = withBinds({ id, type, x1, y1, x2, y2, startArrow, endArrow, ...withBend(bend) }, line)
  return withLabel({ ...ends, stroke, strokeWidth, fontSize }, label)
}

/** Only a text's fields are written, in this order, including its measured box. */
function textFields({ id, type, x, y, text, fontSize, width, height, stroke }: TextShape): TextShape {
  return { id, type, x, y, text, fontSize, width, height, stroke }
}

/**
 * Only a Pen stroke's fields are written, in this order (FS-KP5R3 R190): no font, Label or bind,
 * whatever else it carries. Its points as they are; every edit that writes them rounds them.
 */
function penFields({ id, type, points, stroke, strokeWidth }: PenShape): PenShape {
  return { id, type, points, stroke, strokeWidth }
}

function typeFields(shape: Exclude<Shape, PenShape>): Shape {
  switch (shape.type) {
    case 'line':
      return lineFields(shape)
    case 'text':
      return textFields(shape)
    default:
      return boxFields(shape)
  }
}

/**
 * A shape's type fields, then its `font` last, only when it is Fireplace or Hand: Plain is written as
 * no key, so a Plain-only drawing saves the same string as before fonts (FS-KP5R3 R105). A Pen
 * stroke has no font.
 */
function elementFields(shape: Shape): Shape {
  if (shape.type === 'pen') return penFields(shape)
  return withFont(typeFields(shape), shape.font)
}

/** The v3 document for `shapes`, before serializing: what a save sends. */
export function drawingDocument(shapes: Drawing): { version: typeof VERSION; shapes: Shape[] } {
  return { version: VERSION, shapes: shapes.map(elementFields) }
}

export function serializeDrawing(shapes: Drawing): string {
  return JSON.stringify(drawingDocument(shapes))
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** `#` and exactly six hex digits, either case. */
function isColour(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
}

/** Any finite number > 0, not only the current choices. Also the rule for a font size in px. */
function isPositiveFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value > 0
}

function isNonNegativeFinite(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value !== ''
}

/** A box: non-empty string id, a box type, finite x/y, finite positive width/height. */
function isValidBox(fields: Record<string, unknown>): boolean {
  const { id, type, x, y, width, height } = fields
  return (
    isNonEmptyString(id) &&
    BOX_TYPES.includes(type as BoxType) &&
    isFiniteNumber(x) &&
    isFiniteNumber(y) &&
    isFiniteNumber(width) &&
    width > 0 &&
    isFiniteNumber(height) &&
    height > 0
  )
}

/** A valid box plus a colour stroke, a colour-or-null fill (missing is invalid), a valid stroke width. */
function isValidStyledBox(fields: Record<string, unknown>): boolean {
  const { stroke, fill, strokeWidth } = fields
  return isValidBox(fields) && isColour(stroke) && (fill === null || isColour(fill)) && isPositiveFinite(strokeWidth)
}

/** Finite endpoints, boolean arrowheads, a colour stroke, a valid stroke width. Zero length is valid. */
function isValidLine(fields: Record<string, unknown>): boolean {
  const { id, x1, y1, x2, y2, startArrow, endArrow, stroke, strokeWidth } = fields
  return (
    isNonEmptyString(id) &&
    isFiniteNumber(x1) &&
    isFiniteNumber(y1) &&
    isFiniteNumber(x2) &&
    isFiniteNumber(y2) &&
    typeof startArrow === 'boolean' &&
    typeof endArrow === 'boolean' &&
    isColour(stroke) &&
    isPositiveFinite(strokeWidth)
  )
}

/**
 * A non-empty string id, an array of finite numbers of even length and at least 2 (one point, a
 * dot), a colour stroke and a stroke width that is any finite number > 0 (R190).
 */
function isValidPen(fields: Record<string, unknown>): boolean {
  const { id, points, stroke, strokeWidth } = fields
  return (
    isNonEmptyString(id) &&
    Array.isArray(points) &&
    points.length >= 2 &&
    points.length % 2 === 0 &&
    points.every(isFiniteNumber) &&
    isColour(stroke) &&
    isPositiveFinite(strokeWidth)
  )
}

/** A line's `bend`, when present, is a finite number; 0 is valid and reads straight (R97). */
function hasValidBend(fields: Record<string, unknown>): boolean {
  return !('bend' in fields) || isFiniteNumber(fields.bend)
}

/** A line's `startBind` and `endBind`, when present, are non-empty strings (R179). */
function hasValidBinds(fields: Record<string, unknown>): boolean {
  return ['startBind', 'endBind'].every((key) => !(key in fields) || isNonEmptyString(fields[key]))
}

/**
 * Finite x/y; a non-empty string, no length cap, control characters allowed; a font size in px
 * that is any finite number > 0; a measured box that may be 0; a colour stroke.
 */
function isValidText(fields: Record<string, unknown>): boolean {
  const { id, x, y, text, fontSize, width, height, stroke } = fields
  return (
    isNonEmptyString(id) &&
    isFiniteNumber(x) &&
    isFiniteNumber(y) &&
    isNonEmptyString(text) &&
    isPositiveFinite(fontSize) &&
    isNonNegativeFinite(width) &&
    isNonNegativeFinite(height) &&
    isColour(stroke)
  )
}

/** The per-type geometry and style rules: dispatch on `type`; an unknown type is invalid. */
function isValidShapeFields(value: unknown): value is Shape {
  if (typeof value !== 'object' || value === null) return false
  const fields = value as Record<string, unknown>
  switch (fields.type) {
    case 'line':
      return isValidLine(fields) && hasValidBend(fields) && hasValidBinds(fields)
    case 'text':
      return isValidText(fields)
    case 'pen':
      return isValidPen(fields)
    default:
      return isValidStyledBox(fields)
  }
}

/**
 * A box's or line's font size is required and any finite number > 0; a `label`, when present, is a
 * non-empty string of any characters. One over MAX_LABEL_LENGTH is valid and cut on read.
 */
function hasValidSizeAndLabel(fields: Record<string, unknown>): boolean {
  const { fontSize, label } = fields
  return isPositiveFinite(fontSize) && (!('label' in fields) || isNonEmptyString(label))
}

/**
 * A `font`, on any shape, is optional; when present it is `fireplace`, `plain`, `hand` or `code`, and
 * anything else makes the whole document unreadable (R105, R4). `plain` reads as Plain.
 */
function hasValidFont(fields: Record<string, unknown>): boolean {
  return !('font' in fields) || isFont(fields.font)
}

/**
 * A rectangle's `corners` is optional; when present it is `sharp`, `round` or `rounder`, and anything
 * else makes the whole document unreadable (R134, R4). On any other type it is ignored, and dropped.
 */
function hasValidCorners(fields: Record<string, unknown>): boolean {
  return fields.type !== 'rectangle' || !('corners' in fields) || isCorners(fields.corners)
}

/**
 * The v3 rules: the per-type rules, plus font size and label on every rectangle, ellipse and line, a
 * valid font and valid corners. A Pen stroke has only its own rules: any other key on it is ignored,
 * not validated (R190).
 */
function isValidElement(value: unknown): value is Shape {
  if (!isValidShapeFields(value)) return false
  if (value.type === 'pen') return true
  const fields = value as unknown as Record<string, unknown>
  return (value.type === 'text' || hasValidSizeAndLabel(fields)) && hasValidFont(fields) && hasValidCorners(fields)
}

function hasUniqueIds(shapes: readonly { id: unknown }[]): boolean {
  return new Set(shapes.map((shape) => shape.id)).size === shapes.length
}

/**
 * All shapes valid and no id shared: one bad shape makes the whole document unreadable. A Label
 * over the cap, saved around the editor, is cut to it rather than refused, so the drawing still
 * opens and its next save is accepted.
 */
function readShapes(shapes: unknown[]): Drawing | null {
  if (!shapes.every(isValidElement) || !hasUniqueIds(shapes)) return null
  const drawing = shapes.map((shape) => elementFields(isLabelled(shape) && shape.label !== undefined ? { ...shape, label: capLabel(shape.label) } : shape))
  return drawing.map((shape) => (shape.type === 'line' ? withLiveBinds(shape, drawing) : shape))
}

/**
 * `line` with only the binds that name a box in `drawing` (R179): a bind to no shape, a text or a
 * line (itself included) is dropped, as is an `endBind` naming the `startBind`'s box, leaving that
 * end free at its stored point. Nothing is re-aimed. The line itself when every bind holds.
 */
function withLiveBinds(line: LineShape, drawing: Drawing): LineShape {
  const startBind = boundBox(drawing, line.startBind)?.id
  const endBind = line.endBind === startBind ? undefined : boundBox(drawing, line.endBind)?.id
  if (startBind === line.startBind && endBind === line.endBind) return line
  const free = { ...line }
  delete free.startBind
  delete free.endBind
  // Written back through the field order, so the next save puts every key where it always goes.
  return elementFields(withBinds(free, { startBind, endBind })) as LineShape
}

/**
 * Reads a stored string back into a drawing (FS-KP5R3 R4). An absent or empty string is missing.
 * Anything else that is not a valid v3 document is unreadable as a whole, even if some shapes are
 * valid. Never throws.
 */
export function parseDrawing(raw: string | null | undefined): ParsedDrawing {
  if (raw === null || raw === undefined || raw === '') return { kind: 'missing' }
  let doc: unknown
  try {
    doc = JSON.parse(raw)
  } catch {
    return UNREADABLE
  }
  if (typeof doc !== 'object' || doc === null) return UNREADABLE
  const { version, shapes } = doc as { version?: unknown; shapes?: unknown }
  if (version !== VERSION || !Array.isArray(shapes)) return UNREADABLE
  const drawing = readShapes(shapes)
  return drawing ? { kind: 'ok', shapes: drawing } : UNREADABLE
}
