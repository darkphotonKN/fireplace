import type { Point } from './geometry'
import type { TextShape } from './shape'
import type { Style } from './style'

/** Font sizes S / M / L in CSS px. `fontSize` stores the px number, never the name. A tunable. */
export const TEXT_SIZES = Object.freeze({ S: 16, M: 24, L: 36 })

/** Line height as a multiple of the font size. A tunable. */
export const TEXT_LINE_HEIGHT = 1.25

/** The one font stack text uses, not user-choosable. A tunable. */
export const TEXT_FONT_FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif'

/**
 * The stroke and size new text gets from the Current style: the current stroke
 * is the text colour, and the current font size its size.
 */
export function newTextStyle(current: Pick<Style, 'stroke' | 'fontSize'>): Pick<TextShape, 'stroke' | 'fontSize'> {
  return { stroke: current.stroke, fontSize: current.fontSize }
}

/**
 * What text needs measured: the width of one line at a font size, in CSS px, using
 * `textFont(fontSize)`. The real one is canvas-backed and comes from the composition root.
 */
export interface TextMeasurer {
  lineWidth(line: string, fontSize: number): number
}

/** The CSS / canvas font string for text at `fontSize` px; painter, measurer and overlay all use it. */
export function textFont(fontSize: number): string {
  return `${fontSize}px ${TEXT_FONT_FAMILY}`
}

/** The height of one line, in px. */
export function textLineHeight(fontSize: number): number {
  return fontSize * TEXT_LINE_HEIGHT
}

/** The lines of `text`, split on `\n`; a trailing `\n` makes an empty last line. */
export function textLines(text: string): string[] {
  return text.split('\n')
}

/** Width = the widest measured line; height = lines × font size × line height. */
export function measureTextBox(
  text: string,
  fontSize: number,
  measurer: TextMeasurer,
): Pick<TextShape, 'width' | 'height'> {
  const lines = textLines(text)
  // A reduce, not Math.max(...spread): a huge paste has more lines than a call takes arguments.
  const width = lines.reduce((widest, line) => Math.max(widest, measurer.lineWidth(line, fontSize)), 0)
  return { width, height: lines.length * textLineHeight(fontSize) }
}

/** A text shape with its top-left at `at`, the string as typed, measured at `fontSize`. */
export function buildText(
  at: Point,
  text: string,
  fontSize: number,
  stroke: string,
  id: string,
  measurer: TextMeasurer,
): TextShape {
  return { id, type: 'text', x: at.x, y: at.y, text, fontSize, ...measureTextBox(text, fontSize, measurer), stroke }
}

/** `shape` at `fontSize` px, its width/height re-measured at that size. */
export function resizeText(shape: TextShape, fontSize: number, measurer: TextMeasurer): TextShape {
  return { ...shape, fontSize, ...measureTextBox(shape.text, fontSize, measurer) }
}

/** Empty or whitespace-only text is discarded at commit. */
export function isBlankText(text: string): boolean {
  return text.trim() === ''
}
