import type { Drawing, Shape } from './shape'
import { sameColour, type Style } from './style'
import { resizeText, type TextMeasurer } from './text'

type StyleKey = keyof Style

/**
 * The Style properties each shape type has: a box has all four, a line
 * no fill, text only its colour and size. A box's or line's font size is its Label's, held whether
 * or not it has a Label, so a pick on an unlabelled one changes only the stored size.
 */
const STYLE_KEYS: Readonly<Record<Shape['type'], readonly StyleKey[]>> = {
  rectangle: ['stroke', 'fill', 'strokeWidth', 'fontSize'],
  ellipse: ['stroke', 'fill', 'strokeWidth', 'fontSize'],
  line: ['stroke', 'strokeWidth', 'fontSize'],
  text: ['stroke', 'fontSize'],
}

/** The Style properties `shape` has, so a pick or the panel never reads or writes one it lacks. */
function styleKeys(shape: Shape): readonly StyleKey[] {
  return STYLE_KEYS[shape.type]
}

/** Whether two values of one property are the same choice; colours match in either case. */
function sameValue(key: StyleKey, a: Style[StyleKey], b: Style[StyleKey]): boolean {
  return key === 'stroke' || key === 'fill' ? sameColour(a as string | null, b as string | null) : a === b
}

/** The value `shape` stores for `key`; only called for a key in `styleKeys(shape)`. */
function valueOf(shape: Shape, key: StyleKey): Style[StyleKey] {
  return (shape as Partial<Style>)[key] as Style[StyleKey]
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

/**
 * Whether the Selection's shapes are all ones whose font size is their Label's (rectangles, ellipses
 * and lines), with at least one of them, so the panel calls the size a Label size.
 * Stale ids are ignored, as everywhere.
 */
export function selectsOnlyLabelled(shapes: Drawing, ids: ReadonlySet<string>): boolean {
  const selected = shapes.filter((shape) => ids.has(shape.id))
  return selected.length > 0 && selected.every((shape) => shape.type !== 'text')
}

/**
 * Sets the picked properties on every shape in `ids` that has them; shapes without
 * a property are left alone. A text whose font size changes is re-measured at it with `measurer`, in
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
    const styled = { ...shape, ...patch } as Shape
    return styled.type === 'text' && patch.fontSize !== undefined ? resizeText(styled, styled.fontSize, measurer) : styled
  })
  return changed ? next : shapes
}
