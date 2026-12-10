import { textFont, type TextMeasurer } from '../model/text'

/** What measuring needs from a 2D context. */
export interface MeasuringContext {
  font: string
  measureText(text: string): { width: number }
}

/** Average glyph width as a fraction of the font size, used only when no 2D context exists. */
const FALLBACK_CHAR_WIDTH = 0.6

const offscreenContext = (): MeasuringContext | null => document.createElement('canvas').getContext('2d')

/**
 * The real TextMeasurer: canvas `measureText` with the painter's font string, so the
 * stored box matches the painted text. The context is created once, on first use; the editor
 * measures with one.
 */
export function canvasTextMeasurer(createContext: () => MeasuringContext | null = offscreenContext): TextMeasurer {
  let ctx: MeasuringContext | null | undefined
  return {
    lineWidth(line, fontSize) {
      if (ctx === undefined) ctx = createContext()
      if (!ctx) return line.length * fontSize * FALLBACK_CHAR_WIDTH
      ctx.font = textFont(fontSize)
      return ctx.measureText(line).width
    },
  }
}
