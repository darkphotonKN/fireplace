import { textFont, type FontFamilies, type TextMeasurer } from '../model/text'
import { documentFontFamilies } from './fonts'

/** What measuring needs from a 2D context. */
export interface MeasuringContext {
  font: string
  measureText(text: string): { width: number }
}

/** Average glyph width as a fraction of the font size, used only when no 2D context exists. */
const FALLBACK_CHAR_WIDTH = 0.6

const offscreenContext = (): MeasuringContext | null => document.createElement('canvas').getContext('2d')

/**
 * The real TextMeasurer: canvas `measureText` with the painter's font string for the face, so the
 * stored box matches the painted text. The context and the faces' families (the page's, by
 * default) are read once, on first use; the editor measures with one.
 */
export function canvasTextMeasurer(
  createContext: () => MeasuringContext | null = offscreenContext,
  readFamilies: () => FontFamilies = documentFontFamilies,
): TextMeasurer {
  let ctx: MeasuringContext | null | undefined
  let families: FontFamilies | undefined
  return {
    lineWidth(line, fontSize, font) {
      if (ctx === undefined) ctx = createContext()
      if (!ctx) return line.length * fontSize * FALLBACK_CHAR_WIDTH
      families ??= readFamilies()
      ctx.font = textFont(fontSize, font, families)
      return ctx.measureText(line).width
    },
  }
}
