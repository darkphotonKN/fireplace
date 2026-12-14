import type { Point } from './geometry'
import type { TextShape } from './shape'
import type { Style } from './style'

/**
 * Font sizes Small / Medium / Large / Extra large in CSS px (FS-KP5R3 R123). `fontSize` stores the
 * px number, never the name, so a stored size keeps its px whatever these become (R125). A tunable.
 */
export const TEXT_SIZES = Object.freeze({ S: 12, M: 16, L: 24, XL: 36 })

/** Line height as a multiple of the font size. A tunable. */
export const TEXT_LINE_HEIGHT = 1.25

/** The Plain face's font stack, and every face's fallback where its own can't be read. A tunable. */
export const TEXT_FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

/**
 * The faces text and Labels can be set in (FS-KP5R3 R103): Fireplace (Lora), Plain (the system
 * sans), Hand (Caveat) and Code (JetBrains Mono), in the panel's order.
 */
export const FONTS = ['fireplace', 'plain', 'hand', 'code'] as const

export type Font = (typeof FONTS)[number]

/** Whether `value` names a face; anything else in a stored `font` makes the document unreadable. */
export function isFont(value: unknown): value is Font {
  return FONTS.includes(value as Font)
}

/** The face of a shape, edit or style: no `font` is Plain, as stored (R105). */
export function fontOf({ font }: { font?: Font }): Font {
  return font ?? 'plain'
}

/** `styled` in `font`: the key set for any face but Plain, and absent for Plain, so Plain stores nothing. */
export function withFont<T extends object>(styled: T, font: Font | undefined): T {
  const next: T & { font?: Font } = { ...styled }
  if (font === undefined || font === 'plain') delete next.font
  else next.font = font
  return next
}

/** The CSS font family each face paints in, resolved from the page (`canvas/fonts.ts`). */
export type FontFamilies = Readonly<Record<Font, string>>

/** Every face in the Plain stack: what paints where no face has been resolved (no page, a test). */
export const PLAIN_FAMILIES: FontFamilies = Object.freeze({
  fireplace: TEXT_FONT_FAMILY,
  plain: TEXT_FONT_FAMILY,
  hand: TEXT_FONT_FAMILY,
  code: TEXT_FONT_FAMILY,
})

/**
 * How much larger than its stored px each face paints (FS-KP5R3 §Change: Bigger Hand, a Code face).
 * Caveat's glyphs are small for their em, so Hand paints a step up at every size; the stored
 * `fontSize` and the line height are unchanged. A tunable.
 */
export const FONT_SCALE: Readonly<Record<Font, number>> = Object.freeze({ fireplace: 1, plain: 1, hand: 1.2, code: 1 })

/** The px `font` actually paints at for a stored `fontSize`: the canvas and both overlays use it. */
export function faceSize(fontSize: number, font: Font): number {
  // Rounded to a tenth of a px, so the font string reads 43.2px, not 43.199999999999996px.
  return Math.round(fontSize * FONT_SCALE[font] * 10) / 10
}

/**
 * The stroke, size and face new text gets from the Current style: the current stroke
 * is the text colour, the current font size its size, and the current font its face.
 */
export function newTextStyle(
  current: Pick<Style, 'stroke' | 'fontSize' | 'font'>,
): Pick<TextShape, 'stroke' | 'fontSize' | 'font'> {
  return withFont({ stroke: current.stroke, fontSize: current.fontSize }, current.font)
}

/**
 * What text needs measured: the width of one line at a font size in a face, in CSS px, using
 * `textFont(fontSize, font, …)`. The real one is canvas-backed and comes from the composition root.
 */
export interface TextMeasurer {
  lineWidth(line: string, fontSize: number, font: Font): number
}

/**
 * The canvas font string for text at `fontSize` px in `font`, its family from `families`; the
 * painter and the measurer both use it (R108). Upright, weight 400 in every face.
 */
export function textFont(fontSize: number, font: Font, families: FontFamilies): string {
  return `${faceSize(fontSize, font)}px ${families[font]}`
}

/** The height of one line, in px. */
export function textLineHeight(fontSize: number): number {
  return fontSize * TEXT_LINE_HEIGHT
}

/** The lines of `text`, split on `\n`; a trailing `\n` makes an empty last line. */
export function textLines(text: string): string[] {
  return text.split('\n')
}

/**
 * Width = the widest line measured in `font` (absent is Plain, as stored); height = lines × font
 * size × line height, the same in every face.
 */
export function measureTextBox(
  text: string,
  fontSize: number,
  measurer: TextMeasurer,
  font?: Font,
): Pick<TextShape, 'width' | 'height'> {
  const face = fontOf({ font })
  const lines = textLines(text)
  // A reduce, not Math.max(...spread): a huge paste has more lines than a call takes arguments.
  const width = lines.reduce((widest, line) => Math.max(widest, measurer.lineWidth(line, fontSize, face)), 0)
  return { width, height: lines.length * textLineHeight(fontSize) }
}

/** A text shape with its top-left at `at`, the string as typed, measured at `fontSize` in `font`. */
export function buildText(
  at: Point,
  text: string,
  fontSize: number,
  stroke: string,
  id: string,
  measurer: TextMeasurer,
  font?: Font,
): TextShape {
  const box = measureTextBox(text, fontSize, measurer, font)
  return withFont({ id, type: 'text', x: at.x, y: at.y, text, fontSize, ...box, stroke }, font)
}

/** `shape` at `fontSize` px, its width/height re-measured at that size in its own face. */
export function resizeText(shape: TextShape, fontSize: number, measurer: TextMeasurer): TextShape {
  return { ...shape, fontSize, ...measureTextBox(shape.text, fontSize, measurer, shape.font) }
}

/** Empty or whitespace-only text is discarded at commit. */
export function isBlankText(text: string): boolean {
  return text.trim() === ''
}
