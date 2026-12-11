import type { Tool } from '../editor/editorState'
import { cornersOf, withCorners, type Corners } from './corners'
import { isLabelled } from './label'
import type { ArrowFlags, Drawing, Shape } from './shape'
import { sameColour, type Arrowheads, type Style } from './style'
import { fontOf, resizeText, withFont, type TextMeasurer } from './text'

type StyleKey = keyof Style

/**
 * The Style properties each shape type has: a box has them all, a line
 * no fill, text only its colour, size and font, a Pen stroke only its colour and width (FS-KP5R3 R186). A box's or line's font size and font are its
 * Label's, held whether or not it has a Label, so a pick on an unlabelled one changes only what is
 * stored. Every shape with a font size has a font (FS-KP5R3 R104).
 */
const STYLE_KEYS: Readonly<Record<Shape['type'], readonly StyleKey[]>> = {
  rectangle: ['stroke', 'fill', 'strokeWidth', 'fontSize', 'font'],
  ellipse: ['stroke', 'fill', 'strokeWidth', 'fontSize', 'font'],
  line: ['stroke', 'strokeWidth', 'fontSize', 'font'],
  text: ['stroke', 'fontSize', 'font'],
  pen: ['stroke', 'strokeWidth'],
}

/** The Style properties `shape` has, so a pick or the panel never reads or writes one it lacks. */
function styleKeys(shape: Shape): readonly StyleKey[] {
  return STYLE_KEYS[shape.type]
}

/** Whether two values of one property are the same choice; colours match in either case. */
function sameValue(key: StyleKey, a: Style[StyleKey], b: Style[StyleKey]): boolean {
  return key === 'stroke' || key === 'fill' ? sameColour(a as string | null, b as string | null) : a === b
}

/** The value `shape` has for `key`, a font stored as no key being Plain; only called for a key in `styleKeys(shape)`. */
function valueOf(shape: Shape, key: StyleKey): Style[StyleKey] {
  // Every shape but a Pen stroke has a font (R104, R186); a stroke is never asked for one.
  if (key === 'font' && shape.type !== 'pen') return fontOf(shape)
  return (shape as Partial<Style>)[key] as Style[StyleKey]
}

/**
 * `shape` with `patch` set, a font through `withFont` so Plain stays no key (R105); a text whose
 * size or face changed is re-measured in the same change (R108).
 */
function applyPatch(shape: Shape, patch: Partial<Record<StyleKey, Style[StyleKey]>>, measurer: TextMeasurer): Shape {
  const { font, ...rest } = patch as Partial<Style>
  const patched = { ...shape, ...rest } as Shape
  const styled = 'font' in patch ? withFont(patched, font) : patched
  const remeasure = styled.type === 'text' && (rest.fontSize !== undefined || font !== undefined)
  return remeasure ? resizeText(styled, styled.fontSize, measurer) : styled
}

/** A group whose selected shapes hold different values: the panel marks no choice active. */
export const MIXED: unique symbol = Symbol('mixed')

/**
 * What the style panel shows: per property, the shared value, `MIXED`, or no
 * key at all when the property is absent (its group is hidden). A full Style is one of these.
 */
export type ShownStyle = { [K in StyleKey]?: Style[K] | typeof MIXED }

/**
 * The panel's values for the Selection: each property that at least one selected shape has,
 * as the value they share or `MIXED`. Null when no selected shape exists, so the panel
 * shows the Current style; selecting never changes the Current style itself.
 */
export function selectionStyle(shapes: Drawing, ids: ReadonlySet<string>): ShownStyle | null {
  const selected = shapes.filter((shape) => ids.has(shape.id))
  if (selected.length === 0) return null
  const shown: Partial<Record<StyleKey, Style[StyleKey] | typeof MIXED>> = {}
  for (const shape of selected) {
    for (const key of styleKeys(shape)) {
      const value = valueOf(shape, key)
      const seen = shown[key]
      if (!(key in shown)) shown[key] = value
      else if (seen !== MIXED && !sameValue(key, seen as Style[StyleKey], value)) shown[key] = MIXED
    }
  }
  return shown as ShownStyle
}

/** The properties of `style` a shape of `type` has. */
function typeStyle(type: Shape['type'], style: Readonly<Style>): ShownStyle {
  return Object.fromEntries(STYLE_KEYS[type].flatMap((key) => (key in style ? [[key, style[key]]] : []))) as ShownStyle
}

/** What the Style panel shows with nothing selected: its groups' values, undefined for a hidden group. */
export interface ToolPanel {
  style: ShownStyle
  arrowheads: Arrowheads | undefined
  corners: Corners | undefined
}

/**
 * The Style panel with nothing selected under `tool` (the editor's Tool): the Current style,
 * arrowheads and corners, except under Pen, which shows only what a Pen stroke has, its Stroke and
 * Width, and hides Arrowheads and Corners (FS-KP5R3 R186). A Selection's values replace these.
 */
export function toolPanel(tool: Tool, style: Readonly<Style>, arrowheads: Arrowheads, corners: Corners): ToolPanel {
  if (tool === 'pen') return { style: typeStyle('pen', style), arrowheads: undefined, corners: undefined }
  return { style, arrowheads, corners }
}

/**
 * Whether every selected shape with a font size has it as its Label's (rectangles, ellipses and
 * lines, never a text), with at least one of them, so the panel calls the size a Label size. A Pen
 * stroke has no font size (R186), so it neither counts towards one nor rules one out.
 * Stale ids are ignored, as everywhere.
 */
export function selectsOnlyLabelled(shapes: Drawing, ids: ReadonlySet<string>): boolean {
  const selected = shapes.filter((shape) => ids.has(shape.id))
  return selected.some(isLabelled) && selected.every((shape) => shape.type !== 'text')
}

/**
 * Sets the picked properties on every shape in `ids` that has them; shapes without
 * a property are left alone. A text whose font size or font changes is re-measured with `measurer`, in
 * the same change. Returns `shapes` itself when no shape changed (nothing to save), and
 * keeps every untouched shape as the same object.
 */
export function restyle(
  shapes: Drawing,
  ids: ReadonlySet<string>,
  pick: Partial<Style>,
  measurer: TextMeasurer,
): Drawing {
  let changed = false
  const next = shapes.map((shape) => {
    if (!ids.has(shape.id)) return shape
    const patch: Partial<Record<StyleKey, Style[StyleKey]>> = {}
    for (const key of styleKeys(shape)) {
      const value = pick[key]
      if (value !== undefined && !sameValue(key, valueOf(shape, key), value)) patch[key] = value
    }
    if (Object.keys(patch).length === 0) return shape
    changed = true
    return applyPatch(shape, patch, measurer)
  })
  return changed ? next : shapes
}

/** The Arrowheads `line` reads as (R92): no heads None, one at either end One end, two Both. */
function arrowheadsOf({ startArrow, endArrow }: ArrowFlags): Arrowheads {
  if (startArrow && endArrow) return 'both'
  return startArrow || endArrow ? 'one' : 'none'
}

/**
 * The flags a line with `flags` gets from picking `choice` (R93): None clears both, Both sets both,
 * One end gives a headless line an end head, takes the start head off a two-headed one, and
 * leaves a one-headed line as it is, so a pick never moves a head. From NO_ARROWS, these are
 * the heads a new arrow draws with (R94).
 */
export function withArrowheads(flags: Readonly<ArrowFlags>, choice: Arrowheads): Readonly<ArrowFlags> {
  if (choice === 'none') return { startArrow: false, endArrow: false }
  if (choice === 'both') return { startArrow: true, endArrow: true }
  return arrowheadsOf(flags) === 'one' ? flags : { startArrow: false, endArrow: true }
}

/**
 * The Arrowheads group's value for the Selection (R92), read from its lines only: their shared
 * choice, or `MIXED`. Undefined when live shapes are selected but none is a line (the group hides);
 * null when no selected shape exists, so the panel shows the Current arrowheads.
 */
export function selectionArrowheads(shapes: Drawing, ids: ReadonlySet<string>): Arrowheads | typeof MIXED | undefined | null {
  return shownBy(shapes, ids, (shape) => (shape.type === 'line' ? arrowheadsOf(shape) : undefined))
}

/**
 * A one-type group's value for the Selection: what `read` gives the selected shapes of that type
 * (undefined for any other), shared or `MIXED`; undefined when no selected shape has it, null when
 * no selected shape exists.
 */
function shownBy<T>(shapes: Drawing, ids: ReadonlySet<string>, read: (shape: Shape) => T | undefined): T | typeof MIXED | undefined | null {
  const selected = shapes.filter((shape) => ids.has(shape.id))
  if (selected.length === 0) return null
  const shown = new Set(selected.flatMap((shape) => read(shape) ?? []))
  if (shown.size === 0) return undefined
  return shown.size === 1 ? [...shown][0] : MIXED
}

/**
 * Sets the heads `choice` gives every line in `ids` (R93); boxes and text are left alone. Returns
 * `shapes` itself when no line changed (no step, no save), and keeps every untouched shape as the
 * same object.
 */
export function rearrow(shapes: Drawing, ids: ReadonlySet<string>, choice: Arrowheads): Drawing {
  let changed = false
  const next = shapes.map((shape) => {
    if (shape.type !== 'line' || !ids.has(shape.id)) return shape
    const { startArrow, endArrow } = withArrowheads(shape, choice)
    if (startArrow === shape.startArrow && endArrow === shape.endArrow) return shape
    changed = true
    return { ...shape, startArrow, endArrow }
  })
  return changed ? next : shapes
}

/**
 * The Corners group's value for the Selection (R132), read from its rectangles only: their shared
 * choice, or `MIXED`. Undefined when live shapes are selected but none is a rectangle (the group
 * hides); null when no selected shape exists, so the panel shows the Current corners.
 */
export function selectionCorners(shapes: Drawing, ids: ReadonlySet<string>): Corners | typeof MIXED | undefined | null {
  return shownBy(shapes, ids, (shape) => (shape.type === 'rectangle' ? cornersOf(shape) : undefined))
}

/**
 * Sets `corners` on every rectangle in `ids` (R133), Round as no key; ellipses, lines and text are
 * left alone. Returns `shapes` itself when no rectangle changed (no step, no save), and keeps every
 * untouched shape as the same object.
 */
export function recorner(shapes: Drawing, ids: ReadonlySet<string>, corners: Corners): Drawing {
  let changed = false
  const next = shapes.map((shape) => {
    if (shape.type !== 'rectangle' || !ids.has(shape.id) || cornersOf(shape) === corners) return shape
    changed = true
    return withCorners(shape, corners)
  })
  return changed ? next : shapes
}
